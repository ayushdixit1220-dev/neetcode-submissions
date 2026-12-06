import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { requireAuth, requireOwner } from "../middleware/auth.js";
import { asyncHandler } from "../util/errors.js";
import { parse } from "../util/validate.js";
import { audit } from "../services/audit.js";

const router = Router();
router.use(requireAuth, requireOwner);

const DEFAULTS = { salonAddress: "", policies: "" };

async function readSettings() {
  const { rows } = await query(`select key, value from settings where key = any($1)`, [["salonAddress", "policies"]]);
  const settings = { ...DEFAULTS };
  for (const row of rows) settings[row.key] = row.value?.text ?? "";
  return settings;
}

router.get(
  "/settings",
  asyncHandler(async (req, res) => {
    res.json({ settings: await readSettings() });
  }),
);

router.put(
  "/settings",
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        salonAddress: z.string().max(500).optional(),
        policies: z.string().max(5000).optional(),
      }),
      req.body || {},
    );
    for (const [key, value] of Object.entries(body)) {
      if (value === undefined) continue;
      await query(
        `insert into settings (key, value, updated_at) values ($1, $2, now())
         on conflict (key) do update set value = excluded.value, updated_at = now()`,
        [key, JSON.stringify({ text: value })],
      );
    }
    await audit(req, "owner.settings_update", "settings", { keys: Object.keys(body) });
    res.json({ settings: await readSettings() });
  }),
);

router.get(
  "/audit",
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `select id, user_id, action, target, meta, ip, created_at from audit_logs order by id desc limit 100`,
    );
    res.json({ entries: rows });
  }),
);

export default router;
