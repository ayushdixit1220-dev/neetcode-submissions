import { query } from "../db.js";

export async function audit(req, action, target, meta = {}) {
  try {
    await query(
      `insert into audit_logs (user_id, action, target, meta, ip) values ($1, $2, $3, $4, $5)`,
      [req.user?.id || null, action, target || null, meta, req.ip || null],
    );
  } catch (error) {
    console.error("[audit] failed to write entry", error.message);
  }
}
