import { Router } from "express";
import multer from "multer";
import path from "node:path";
import { z } from "zod";
import { query } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { ApiError, asyncHandler } from "../util/errors.js";
import { parse, sanitizeName } from "../util/validate.js";
import { config, llmConfigured } from "../config.js";
import { extractText, SUPPORTED_UPLOAD_EXTENSIONS } from "../services/extract.js";
import { storeBuffer, removeStored } from "../services/storage.js";
import { runLessonPipeline } from "../services/lessonPipeline.js";
import { LLM_NOT_CONFIGURED } from "../services/llm.js";
import { audit } from "../services/audit.js";

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!SUPPORTED_UPLOAD_EXTENSIONS.includes(ext)) {
      return cb(new ApiError(415, `Unsupported file type "${ext || "unknown"}".`, "unsupported_file"));
    }
    return cb(null, true);
  },
});

const summary = (row) => ({
  id: row.id,
  title: row.title,
  status: row.status,
  stage: row.stage,
  pages: row.pages,
  questionsFound: row.questions_found,
  questionsSolved: row.questions_solved,
  error: row.error,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

async function ownedLesson(userId, id) {
  const { rows } = await query(`select * from lessons where id = $1 and user_id = $2`, [id, userId]);
  if (!rows[0]) throw new ApiError(404, "Lesson not found", "not_found");
  return rows[0];
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `select id, title, status, stage, pages, questions_found, questions_solved, error, created_at, updated_at
       from lessons where user_id = $1 order by created_at desc limit 50`,
      [req.user.id],
    );
    res.json({ lessons: rows.map(summary) });
  }),
);

router.post(
  "/",
  upload.single("file"),
  asyncHandler(async (req, res) => {
    let title = String(req.body.title || "").trim();
    let content = "";
    let pages = 0;
    let warnings = [];
    let sourceFileId = null;

    if (req.file) {
      const extracted = await extractText(req.file.buffer, req.file.originalname);
      content = extracted.text || "";
      pages = extracted.pages || 0;
      warnings = extracted.warnings || [];
      title = title || path.basename(req.file.originalname, path.extname(req.file.originalname));
      if (!content.trim()) {
        throw new ApiError(
          422,
          "No readable text was found in this file. If it is a scan, upload clear page images (PNG/JPG) so OCR can read them.",
          "empty_extract",
          { warnings },
        );
      }

      const name = sanitizeName(req.file.originalname, "Lesson material");
      const stored = storeBuffer(req.user.id, req.file.buffer, name);
      const { rows: fileRows } = await query(
        `insert into files (user_id, name, kind, mime, size, storage_path, text_content, meta)
         values ($1, $2, 'lesson-source', $3, $4, $5, $6, $7) returning id`,
        [
          req.user.id,
          name,
          req.file.mimetype || "application/octet-stream",
          stored.size,
          stored.storagePath,
          content,
          JSON.stringify({ pages, warnings }),
        ],
      );
      sourceFileId = fileRows[0].id;
    } else {
      content = String(req.body.text || "");
      title = title || "Pasted lesson";
    }

    if (content.trim().length < 20) {
      throw new ApiError(422, "Paste at least a paragraph of lesson text, or upload a document.", "too_short");
    }

    const { rows } = await query(
      `insert into lessons (user_id, title, status, stage, pages, content, source_file_id)
       values ($1, $2, 'ready', 'extracted', $3, $4, $5) returning *`,
      [req.user.id, title.slice(0, 160), pages, content, sourceFileId],
    );
    await audit(req, "lesson.create", rows[0].id, { pages, chars: content.length });
    res.status(201).json({
      lesson: {
        ...summary(rows[0]),
        contentPreview: content.slice(0, 3000),
        characters: content.length,
        warnings,
      },
    });
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const lesson = await ownedLesson(req.user.id, req.params.id);
    res.json({
      lesson: {
        ...summary(lesson),
        result: lesson.result,
        characters: (lesson.content || "").length,
        contentPreview: (lesson.content || "").slice(0, 3000),
      },
    });
  }),
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const lesson = await ownedLesson(req.user.id, req.params.id);
    await query(`delete from lessons where id = $1 and user_id = $2`, [lesson.id, req.user.id]);
    res.json({ ok: true });
  }),
);

router.post(
  "/:id/solve",
  asyncHandler(async (req, res) => {
    const lesson = await ownedLesson(req.user.id, req.params.id);
    if (!llmConfigured()) throw new ApiError(503, LLM_NOT_CONFIGURED, "llm_not_configured");
    if (!lesson.content?.trim()) throw new ApiError(422, "This lesson has no readable text.", "empty_lesson");

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders?.();
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    await query(`update lessons set status = 'processing', stage = 'reading', error = null, updated_at = now() where id = $1`, [
      lesson.id,
    ]);
    send("progress", { stage: "reading", message: "Reading the uploaded lesson" });

    const onProgress = (progress) => {
      send("progress", progress);
      query(
        `update lessons set stage = $2, status = 'processing',
           questions_found = coalesce($3, questions_found),
           questions_solved = coalesce($4, questions_solved),
           updated_at = now()
         where id = $1`,
        [lesson.id, progress.stage, progress.questionsFound ?? null, progress.questionsSolved ?? null],
      ).catch(() => {});
    };

    try {
      const result = await runLessonPipeline({ lesson, user: req.user, onProgress });
      const { rows } = await query(
        `update lessons set status = 'completed', stage = 'completed', result = $2,
           questions_found = $3, questions_solved = $4, updated_at = now()
         where id = $1 returning *`,
        [lesson.id, JSON.stringify(result), result.questions.length, result.questions.length],
      );
      send("done", { lesson: { ...summary(rows[0]), result } });
    } catch (error) {
      await query(
        `update lessons set status = 'failed', stage = 'failed', error = $2, updated_at = now() where id = $1`,
        [lesson.id, error.message || "The lesson could not be solved."],
      ).catch(() => {});
      send("error", { message: error.message || "The lesson could not be solved." });
    }
    res.end();
  }),
);

export default router;
