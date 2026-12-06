import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { ApiError, asyncHandler } from "../util/errors.js";
import { parse } from "../util/validate.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `select c.id, c.rating, c.comment, c.created_at from message_feedback c where c.user_id = $1 order by c.created_at desc limit 200`,
      [req.user.id],
    );
    res.json({ feedback: rows });
  }),
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        messageId: z.coerce.number().int().positive(),
        rating: z.enum(["up", "down"]),
        comment: z.string().max(1000).optional(),
      }),
      req.body || {},
    );
    const { rows: owned } = await query(`select id from messages where id = $1 and user_id = $2`, [
      body.messageId,
      req.user.id,
    ]);
    if (!owned[0]) throw new ApiError(404, "Message not found", "not_found");

    const { rows } = await query(
      `insert into message_feedback (user_id, message_id, rating, comment)
       values ($1, $2, $3, $4)
       on conflict (user_id, message_id) do update set rating = excluded.rating, comment = excluded.comment
       returning *`,
      [req.user.id, body.messageId, body.rating, body.comment || null],
    );
    res.status(201).json({ feedback: rows[0] });
  }),
);

export default router;
