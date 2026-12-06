import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { ApiError, asyncHandler } from "../util/errors.js";
import { parse } from "../util/validate.js";
import { MODES } from "../services/agents.js";

const router = Router();
router.use(requireAuth);

const MODE_IDS = MODES.map((mode) => mode.id);

async function ownedConversation(userId, id) {
  const { rows } = await query(`select * from conversations where id = $1 and user_id = $2`, [id, userId]);
  if (!rows[0]) throw new ApiError(404, "Conversation not found", "not_found");
  return rows[0];
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || "").trim();
    const { rows } = await query(
      `select c.id, c.title, c.mode, c.pinned, c.created_at, c.updated_at,
              (select count(*) from messages m where m.conversation_id = c.id)::int as message_count,
              (select m.content from messages m where m.conversation_id = c.id order by m.id desc limit 1) as preview
       from conversations c
       where c.user_id = $1 and ($2 = '' or c.title ilike '%' || $2 || '%')
       order by c.pinned desc, c.updated_at desc
       limit 100`,
      [req.user.id, q],
    );
    res.json({ conversations: rows });
  }),
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        title: z.string().trim().max(120).optional(),
        mode: z.enum(MODE_IDS).default("step_by_step"),
      }),
      req.body || {},
    );
    const { rows } = await query(
      `insert into conversations (user_id, title, mode) values ($1, $2, $3) returning *`,
      [req.user.id, body.title || "New chat", body.mode],
    );
    res.status(201).json({ conversation: rows[0] });
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const conversation = await ownedConversation(req.user.id, req.params.id);
    const { rows: messages } = await query(
      `select id, role, content, attachments, meta, created_at from messages
       where conversation_id = $1 order by id asc limit 500`,
      [conversation.id],
    );
    res.json({ conversation, messages });
  }),
);

router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const conversation = await ownedConversation(req.user.id, req.params.id);
    const body = parse(
      z.object({
        title: z.string().trim().min(1).max(120).optional(),
        pinned: z.boolean().optional(),
        mode: z.enum(MODE_IDS).optional(),
      }),
      req.body || {},
    );
    const { rows } = await query(
      `update conversations set
         title = coalesce($3, title),
         pinned = coalesce($4, pinned),
         mode = coalesce($5, mode),
         updated_at = now()
       where id = $1 and user_id = $2 returning *`,
      [conversation.id, req.user.id, body.title ?? null, body.pinned ?? null, body.mode ?? null],
    );
    res.json({ conversation: rows[0] });
  }),
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const conversation = await ownedConversation(req.user.id, req.params.id);
    await query(`delete from conversations where id = $1 and user_id = $2`, [conversation.id, req.user.id]);
    res.json({ ok: true });
  }),
);

export default router;
