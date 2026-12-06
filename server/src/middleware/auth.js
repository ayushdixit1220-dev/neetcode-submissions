import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { query } from "../db.js";
import { ApiError } from "../util/errors.js";

export const SESSION_COOKIE = "and_session";

export function issueSession(res, userId) {
  const token = jwt.sign({ sub: userId }, config.jwtSecret, {
    expiresIn: `${config.jwtTtlDays}d`,
  });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    maxAge: config.jwtTtlDays * 24 * 60 * 60 * 1000,
    path: "/",
  });
  return token;
}

export function clearSession(res) {
  res.clearCookie(SESSION_COOKIE, { path: "/", httpOnly: true, sameSite: "lax", secure: config.cookieSecure });
}

const USER_COLUMNS = `id, name, email, email_verified, avatar_url, role, prefs, created_at`;

export async function loadUser(userId) {
  const { rows } = await query(`select ${USER_COLUMNS} from users where id = $1`, [userId]);
  return rows[0] || null;
}

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) throw new ApiError(401, "Please sign in to continue", "unauthenticated");
    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch {
      throw new ApiError(401, "Your session has expired. Please sign in again.", "session_expired");
    }
    const user = await loadUser(payload.sub);
    if (!user) throw new ApiError(401, "Your session is no longer valid", "unauthenticated");
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

export async function optionalAuth(req, _res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return next();
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    req.user = await loadUser(payload.sub);
  } catch {
    req.user = null;
  }
  return next();
}

export async function requireOwner(req, _res, next) {
  if (req.user?.role !== "owner") {
    return next(new ApiError(403, "This area is restricted to the salon owner", "forbidden"));
  }
  return next();
}
