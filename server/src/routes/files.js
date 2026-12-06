import { Router } from "express";
import multer from "multer";
import archiver from "archiver";
import path from "node:path";
import { z } from "zod";
import { query } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { ApiError, asyncHandler } from "../util/errors.js";
import { parse, sanitizeName } from "../util/validate.js";
import { config } from "../config.js";
import { extractText, SUPPORTED_UPLOAD_EXTENSIONS } from "../services/extract.js";
import { readStored, removeStored, storeBuffer } from "../services/storage.js";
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

async function ownedFolder(userId, folderId) {
  if (!folderId) return null;
  const { rows } = await query(`select * from folders where id = $1 and user_id = $2`, [folderId, userId]);
  if (!rows[0]) throw new ApiError(404, "Folder not found", "not_found");
  return rows[0];
}

async function ownedFile(userId, fileId) {
  const { rows } = await query(`select * from files where id = $1 and user_id = $2`, [fileId, userId]);
  if (!rows[0]) throw new ApiError(404, "File not found", "not_found");
  return rows[0];
}

const fileSummary = (row) => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  mime: row.mime,
  size: Number(row.size),
  folderId: row.folder_id,
  meta: row.meta,
  createdAt: row.created_at,
});

/* ------------------------------- folders ------------------------------- */

router.get(
  "/folders",
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `select f.id, f.name, f.parent_id, f.created_at,
              (select count(*) from files x where x.folder_id = f.id)::int as file_count,
              (select count(*) from folders c where c.parent_id = f.id)::int as folder_count
       from folders f where f.user_id = $1 order by lower(f.name)`,
      [req.user.id],
    );
    res.json({ folders: rows });
  }),
);

router.post(
  "/folders",
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({ name: z.string().trim().min(1).max(120), parentId: z.string().uuid().nullable().optional() }),
      req.body || {},
    );
    const parent = await ownedFolder(req.user.id, body.parentId);
    const name = sanitizeName(body.name, "New folder");

    const { rows: existing } = await query(
      `select id from folders where user_id = $1 and lower(name) = lower($2) and parent_id is not distinct from $3`,
      [req.user.id, name, parent?.id || null],
    );
    if (existing[0]) throw new ApiError(409, "A folder with that name already exists here", "duplicate_folder");

    const { rows } = await query(
      `insert into folders (user_id, name, parent_id) values ($1, $2, $3) returning *`,
      [req.user.id, name, parent?.id || null],
    );
    await audit(req, "folder.create", rows[0].id, { name });
    res.status(201).json({ folder: rows[0] });
  }),
);

router.patch(
  "/folders/:id",
  asyncHandler(async (req, res) => {
    const folder = await ownedFolder(req.user.id, req.params.id);
    const body = parse(
      z.object({
        name: z.string().trim().min(1).max(120).optional(),
        parentId: z.string().uuid().nullable().optional(),
      }),
      req.body || {},
    );

    let parentId = folder.parent_id;
    if (body.parentId !== undefined) {
      if (body.parentId === folder.id) throw new ApiError(400, "A folder cannot contain itself", "invalid_move");
      const parent = await ownedFolder(req.user.id, body.parentId);
      // walk up from the target parent to make sure the folder is not an ancestor
      let cursor = parent;
      const seen = new Set();
      while (cursor && !seen.has(cursor.id)) {
        if (cursor.id === folder.id) throw new ApiError(400, "A folder cannot be moved inside itself", "invalid_move");
        seen.add(cursor.id);
        cursor = cursor.parent_id ? await ownedFolder(req.user.id, cursor.parent_id) : null;
      }
      parentId = parent?.id || null;
    }

    const { rows } = await query(
      `update folders set name = coalesce($3, name), parent_id = $4 where id = $1 and user_id = $2 returning *`,
      [folder.id, req.user.id, body.name ? sanitizeName(body.name) : null, parentId],
    );
    res.json({ folder: rows[0] });
  }),
);

router.delete(
  "/folders/:id",
  asyncHandler(async (req, res) => {
    const folder = await ownedFolder(req.user.id, req.params.id);
    const recursive = req.query.recursive === "1";

    const { rows: contents } = await query(
      `select
         (select count(*) from files where folder_id = $1)::int as files,
         (select count(*) from folders where parent_id = $1)::int as folders`,
      [folder.id],
    );
    const counts = contents[0];
    if (!recursive && (counts.files > 0 || counts.folders > 0)) {
      throw new ApiError(409, "This folder is not empty. Move or delete its contents first.", "folder_not_empty", counts);
    }

    const { rows: descendants } = await query(
      `with recursive tree as (
         select id from folders where id = $1
         union all
         select f.id from folders f join tree t on f.parent_id = t.id
       ) select id from tree`,
      [folder.id],
    );
    const ids = descendants.map((row) => row.id);
    const { rowCount } = await query(`update files set folder_id = null where user_id = $1 and folder_id = any($2::uuid[])`, [
      req.user.id,
      ids,
    ]);
    await query(`delete from folders where id = $1 and user_id = $2`, [folder.id, req.user.id]);
    await audit(req, "folder.delete", folder.id, { movedFiles: rowCount });
    res.json({ ok: true, movedFilesToRoot: rowCount });
  }),
);

/* -------------------------------- files -------------------------------- */

router.get(
  "/files",
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || "").trim();
    const folderId = String(req.query.folderId || "").trim();
    const params = [req.user.id];
    let where = "user_id = $1";

    if (folderId === "root") {
      where += " and folder_id is null";
    } else if (folderId && folderId !== "all") {
      await ownedFolder(req.user.id, folderId);
      params.push(folderId);
      where += ` and folder_id = $${params.length}`;
    }
    if (q) {
      params.push(`%${q}%`);
      where += ` and name ilike $${params.length}`;
    }

    const { rows } = await query(
      `select id, name, kind, mime, size, folder_id, meta, created_at from files
       where ${where} order by created_at desc limit 300`,
      params,
    );
    res.json({ files: rows.map(fileSummary) });
  }),
);

router.get(
  "/files/search",
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (!q) return res.json({ files: [] });
    const { rows } = await query(
      `select id, name, kind, mime, size, folder_id, meta, created_at from files
       where user_id = $1 and name ilike '%' || $2 || '%' order by created_at desc limit 100`,
      [req.user.id, q],
    );
    return res.json({ files: rows.map(fileSummary) });
  }),
);

router.get(
  "/files/:id",
  asyncHandler(async (req, res) => {
    const file = await ownedFile(req.user.id, req.params.id);
    res.json({
      file: { ...fileSummary(file), text: (file.text_content || "").slice(0, 40000) },
    });
  }),
);

router.post(
  "/files/upload",
  upload.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, "Choose a file to upload", "no_file");
    const folder = await ownedFolder(req.user.id, req.body.folderId);
    const name = sanitizeName(req.file.originalname, "Upload");

    let text = null;
    let warnings = [];
    let pages = 0;
    try {
      const extracted = await extractText(req.file.buffer, req.file.originalname);
      text = extracted.text || null;
      warnings = extracted.warnings || [];
      pages = extracted.pages || 0;
    } catch (error) {
      warnings = [error.message || "Text could not be extracted from this file."];
    }

    const stored = storeBuffer(req.user.id, req.file.buffer, name);
    const { rows } = await query(
      `insert into files (user_id, folder_id, name, kind, mime, size, storage_path, text_content, meta)
       values ($1, $2, $3, 'upload', $4, $5, $6, $7, $8) returning *`,
      [
        req.user.id,
        folder?.id || null,
        name,
        req.file.mimetype || "application/octet-stream",
        stored.size,
        stored.storagePath,
        text,
        JSON.stringify({ pages, warnings }),
      ],
    );
    await audit(req, "file.upload", rows[0].id, { name, size: stored.size });
    res.status(201).json({ file: fileSummary(rows[0]), warnings });
  }),
);

router.get(
  "/files/:id/download",
  asyncHandler(async (req, res) => {
    const file = await ownedFile(req.user.id, req.params.id);
    await audit(req, "file.download", file.id, { name: file.name });
    res.download(file.storage_path, file.name);
  }),
);

router.get(
  "/files/:id/preview",
  asyncHandler(async (req, res) => {
    const file = await ownedFile(req.user.id, req.params.id);
    const inline = /^(application\/pdf|image\/)/.test(file.mime || "");
    if (inline) {
      res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(file.name)}"`);
      return res.sendFile(path.resolve(file.storage_path));
    }
    return res.json({ text: (file.text_content || "").slice(0, 40000), mime: file.mime, name: file.name });
  }),
);

router.patch(
  "/files/:id",
  asyncHandler(async (req, res) => {
    const file = await ownedFile(req.user.id, req.params.id);
    const body = parse(
      z.object({
        name: z.string().trim().min(1).max(120).optional(),
        folderId: z.string().uuid().nullable().optional(),
      }),
      req.body || {},
    );
    let folderId = file.folder_id;
    if (body.folderId !== undefined) {
      const folder = await ownedFolder(req.user.id, body.folderId);
      folderId = folder?.id || null;
    }
    const { rows } = await query(
      `update files set name = coalesce($3, name), folder_id = $4 where id = $1 and user_id = $2 returning *`,
      [file.id, req.user.id, body.name ? sanitizeName(body.name) : null, folderId],
    );
    await audit(req, "file.update", file.id, { name: rows[0].name, folderId });
    res.json({ file: fileSummary(rows[0]) });
  }),
);

router.post(
  "/files/:id/copy",
  asyncHandler(async (req, res) => {
    const file = await ownedFile(req.user.id, req.params.id);
    const body = parse(z.object({ folderId: z.string().uuid().nullable().optional() }), req.body || {});
    const folder = body.folderId !== undefined ? await ownedFolder(req.user.id, body.folderId) : { id: file.folder_id };

    const buffer = readStored(file.storage_path);
    const stored = storeBuffer(req.user.id, buffer, file.name);
    const copyName = sanitizeName(`Copy of ${file.name}`);
    const { rows } = await query(
      `insert into files (user_id, folder_id, name, kind, mime, size, storage_path, text_content, meta)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning *`,
      [
        req.user.id,
        folder?.id || null,
        copyName,
        file.kind,
        file.mime,
        stored.size,
        stored.storagePath,
        file.text_content,
        file.meta,
      ],
    );
    await audit(req, "file.copy", file.id, { copyId: rows[0].id });
    res.status(201).json({ file: fileSummary(rows[0]) });
  }),
);

router.delete(
  "/files/:id",
  asyncHandler(async (req, res) => {
    const file = await ownedFile(req.user.id, req.params.id);
    await query(`delete from files where id = $1 and user_id = $2`, [file.id, req.user.id]);
    removeStored(file.storage_path);
    await audit(req, "file.delete", file.id, { name: file.name });
    res.json({ ok: true });
  }),
);

function zipBuffer(entries) {
  return new Promise((resolve, reject) => {
    const archive = archiver("zip", { zlib: { level: 9 } });
    const chunks = [];
    archive.on("data", (chunk) => chunks.push(chunk));
    archive.on("end", () => resolve(Buffer.concat(chunks)));
    archive.on("error", reject);
    for (const entry of entries) archive.append(entry.buffer, { name: entry.name });
    archive.finalize();
  });
}

router.post(
  "/files/zip",
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        folderId: z.string().uuid().optional(),
        fileIds: z.array(z.string().uuid()).max(200).optional(),
        name: z.string().trim().max(80).optional(),
      }),
      req.body || {},
    );

    let rows = [];
    if (body.folderId) {
      const folder = await ownedFolder(req.user.id, body.folderId);
      const { rows: descendants } = await query(
        `with recursive tree as (
           select id from folders where id = $1
           union all
           select f.id from folders f join tree t on f.parent_id = t.id
         ) select id from tree`,
        [folder.id],
      );
      const ids = descendants.map((row) => row.id);
      const { rows: files } = await query(
        `select * from files where user_id = $1 and folder_id = any($2::uuid[]) order by lower(name)`,
        [req.user.id, ids],
      );
      rows = files;
    } else if (body.fileIds?.length) {
      const { rows: files } = await query(`select * from files where user_id = $1 and id = any($2::uuid[])`, [
        req.user.id,
        body.fileIds,
      ]);
      rows = files;
    }

    if (!rows.length) throw new ApiError(400, "There are no files to put in the archive.", "empty_archive");

    const entries = rows.map((file) => ({ name: file.name, buffer: readStored(file.storage_path) }));
    const buffer = await zipBuffer(entries);
    const name = sanitizeName(body.name || "AND-AI-archive", "AND-AI-archive");
    const stored = storeBuffer(req.user.id, buffer, `${name}.zip`);
    const { rows: inserted } = await query(
      `insert into files (user_id, folder_id, name, kind, mime, size, storage_path, meta)
       values ($1, $2, $3, 'archive', 'application/zip', $4, $5, $6) returning *`,
      [
        req.user.id,
        body.folderId || null,
        `${name}.zip`,
        stored.size,
        stored.storagePath,
        JSON.stringify({ entryCount: entries.length }),
      ],
    );
    await audit(req, "file.zip", inserted[0].id, { entryCount: entries.length });
    res.status(201).json({ file: fileSummary(inserted[0]) });
  }),
);

export default router;
