import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { ApiError, asyncHandler } from "../util/errors.js";
import { parse, sanitizeName } from "../util/validate.js";
import { generateDocument } from "../services/docgen.js";
import { storeBuffer } from "../services/storage.js";
import { audit } from "../services/audit.js";

const router = Router();
router.use(requireAuth);

const FORMATS = ["pdf", "docx", "xlsx", "pptx", "csv", "txt", "md"];

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        format: z.enum(FORMATS),
        title: z.string().trim().min(1).max(160),
        content: z.string().max(400000).optional(),
        blocks: z.array(z.record(z.string(), z.any())).max(2000).optional(),
        filename: z.string().trim().max(120).optional(),
        folderId: z.string().uuid().nullable().optional(),
      }),
      req.body || {},
    );

    if (!body.content?.trim() && !body.blocks?.length) {
      throw new ApiError(400, "There is no content to put in the file yet.", "empty_content");
    }

    if (body.folderId) {
      const { rows } = await query(`select id from folders where id = $1 and user_id = $2`, [body.folderId, req.user.id]);
      if (!rows[0]) throw new ApiError(404, "Folder not found", "not_found");
    }

    const { buffer, extension, mime } = await generateDocument({
      format: body.format,
      title: body.title,
      content: body.content,
      blocks: body.blocks,
    });

    const base = sanitizeName(body.filename || body.title, "AND AI document").replace(/\.(pdf|docx|xlsx|pptx|csv|txt|md)$/i, "");
    const name = `${base}${extension}`;
    const stored = storeBuffer(req.user.id, buffer, name);

    const { rows } = await query(
      `insert into files (user_id, folder_id, name, kind, mime, size, storage_path, meta)
       values ($1, $2, $3, 'generated', $4, $5, $6, $7) returning *`,
      [
        req.user.id,
        body.folderId || null,
        name,
        mime,
        stored.size,
        stored.storagePath,
        JSON.stringify({ format: body.format, title: body.title }),
      ],
    );
    await audit(req, "file.generate", rows[0].id, { format: body.format, name });

    res.status(201).json({
      file: {
        id: rows[0].id,
        name: rows[0].name,
        kind: rows[0].kind,
        mime: rows[0].mime,
        size: Number(rows[0].size),
        folderId: rows[0].folder_id,
        createdAt: rows[0].created_at,
        downloadUrl: `/api/files/${rows[0].id}/download`,
      },
    });
  }),
);

export default router;
