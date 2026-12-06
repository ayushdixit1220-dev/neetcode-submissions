import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { ApiError, asyncHandler } from "../util/errors.js";
import { parse } from "../util/validate.js";
import { llmConfigured } from "../config.js";
import { chatStream, sseChunks, LLM_NOT_CONFIGURED } from "../services/llm.js";
import { MODES, buildSystemPrompt, selectAgent } from "../services/agents.js";

const router = Router();
router.use(requireAuth);

const MODE_IDS = MODES.map((mode) => mode.id);
const MAX_ATTACHMENT_CHARS = 14000;

function sseWriter(res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();
  return (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
}

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        conversationId: z.string().uuid().optional(),
        message: z.string().max(20000).default(""),
        mode: z.enum(MODE_IDS).default("step_by_step"),
        fileIds: z.array(z.string().uuid()).max(5).default([]),
        regenerate: z.boolean().default(false),
      }),
      req.body || {},
    );

    const text = body.message.trim();
    if (!text && !body.fileIds.length && !body.regenerate) {
      throw new ApiError(400, "Write a message or attach a file first.", "empty_message");
    }
    if (!llmConfigured()) {
      throw new ApiError(503, LLM_NOT_CONFIGURED, "llm_not_configured");
    }

    let conversation;
    if (body.conversationId) {
      const { rows } = await query(`select * from conversations where id = $1 and user_id = $2`, [
        body.conversationId,
        req.user.id,
      ]);
      conversation = rows[0];
      if (!conversation) throw new ApiError(404, "Conversation not found", "not_found");
    } else {
      const title = text ? text.slice(0, 60) : "New chat";
      const { rows } = await query(
        `insert into conversations (user_id, title, mode) values ($1, $2, $3) returning *`,
        [req.user.id, title, body.mode],
      );
      conversation = rows[0];
    }

    if (body.regenerate) {
      await query(
        `delete from messages where id = (
           select id from messages where conversation_id = $1 and role = 'assistant' order by id desc limit 1
         )`,
        [conversation.id],
      );
    }

    const attachments = [];
    for (const fileId of body.fileIds) {
      const { rows } = await query(
        `select id, name, mime, size, text_content from files where id = $1 and user_id = $2`,
        [fileId, req.user.id],
      );
      if (rows[0]) attachments.push(rows[0]);
    }

    let userMessageId = null;
    if (text || attachments.length) {
      const { rows } = await query(
        `insert into messages (conversation_id, user_id, role, content, attachments)
         values ($1, $2, 'user', $3, $4) returning id`,
        [
          conversation.id,
          req.user.id,
          text || "(attached files)",
          JSON.stringify(attachments.map((file) => ({ id: file.id, name: file.name, mime: file.mime }))),
        ],
      );
      userMessageId = rows[0].id;
      await query(`update conversations set updated_at = now(), mode = $2 where id = $1`, [conversation.id, body.mode]);
    }

    const { rows: history } = await query(
      `select role, content from messages where conversation_id = $1 order by id asc limit 40`,
      [conversation.id],
    );

    const attachmentContext = attachments
      .map(
        (file) =>
          `Attached file: ${file.name}\n---\n${(file.text_content || "(no extractable text — ask the student to paste the content)").slice(0, MAX_ATTACHMENT_CHARS)}\n---`,
      )
      .join("\n\n");

    const messages = [
      {
        role: "system",
        content: buildSystemPrompt({
          mode: body.mode,
          agentId: selectAgent(`${text} ${attachments.map((f) => f.name).join(" ")}`),
          userName: req.user.name,
          prefs: req.user.prefs || {},
        }),
      },
      ...history.map((row) => ({ role: row.role, content: row.content })),
    ];
    if (attachmentContext) {
      messages.push({ role: "user", content: `Use this uploaded material:\n\n${attachmentContext}` });
    }

    const send = sseWriter(res);
    send("meta", { conversationId: conversation.id, mode: body.mode, userMessageId });

    const controller = new AbortController();
    req.on("close", () => controller.abort());

    let full = "";
    try {
      const stream = await chatStream({ messages, signal: controller.signal });
      for await (const chunk of sseChunks(stream)) {
        const delta = chunk.choices?.[0]?.delta?.content || "";
        if (delta) {
          full += delta;
          send("delta", { text: delta });
        }
      }
    } catch (error) {
      if (controller.signal.aborted && full) {
        // keep whatever the student already saw
      } else {
        send("error", { message: error.message || "The AI request failed." });
        res.end();
        return;
      }
    }

    if (full.trim()) {
      const { rows } = await query(
        `insert into messages (conversation_id, user_id, role, content, meta)
         values ($1, $2, 'assistant', $3, $4) returning id, created_at`,
        [conversation.id, req.user.id, full, JSON.stringify({ mode: body.mode })],
      );
      await query(`update conversations set updated_at = now() where id = $1`, [conversation.id]);
      send("done", { messageId: rows[0].id, createdAt: rows[0].created_at });
    } else {
      send("error", { message: "The AI returned an empty response. Please try again." });
    }
    res.end();
  }),
);

export default router;
