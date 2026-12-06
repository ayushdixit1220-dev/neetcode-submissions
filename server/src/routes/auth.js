import { Router } from "express";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { config, googleConfigured } from "../config.js";
import { query } from "../db.js";
import { clearSession, issueSession, requireAuth } from "../middleware/auth.js";
import { ApiError, asyncHandler } from "../util/errors.js";
import { parse } from "../util/validate.js";
import { sendResetEmail, sendVerificationEmail } from "../services/email.js";
import { audit } from "../services/audit.js";
import { removeStored } from "../services/storage.js";
import fs from "node:fs";
import path from "node:path";

const router = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { message: "Too many attempts. Please try again in a few minutes.", code: "rate_limited" } },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: { message: "Too many sign-in attempts. Please wait a few minutes.", code: "rate_limited" } },
});

const emailSchema = z.string().trim().toLowerCase().email().max(200);
const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(200)
  .refine((v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v), "Password must include letters and numbers");

const publicUser = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  emailVerified: row.email_verified,
  avatarUrl: row.avatar_url,
  role: row.role,
  prefs: row.prefs,
  createdAt: row.created_at,
});

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

async function createToken(userId, type, ttlMs) {
  const token = randomBytes(32).toString("hex");
  await query(
    `insert into auth_tokens (user_id, type, token_hash, expires_at) values ($1, $2, $3, $4)`,
    [userId, type, hashToken(token), new Date(Date.now() + ttlMs)],
  );
  return token;
}

async function findUserByEmail(email) {
  const { rows } = await query(`select * from users where lower(email) = lower($1)`, [email]);
  return rows[0] || null;
}

router.post(
  "/signup",
  limiter,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        name: z.string().trim().min(2, "Please enter your name").max(80),
        email: emailSchema,
        password: passwordSchema,
      }),
      req.body,
    );

    if (await findUserByEmail(body.email)) {
      throw new ApiError(409, "An account with this email already exists. Try signing in instead.", "email_taken");
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    // The first account on a fresh installation owns the private business
    // settings; every later account is a student.
    const { rows: existing } = await query(`select count(*)::int as count from users`);
    const role = existing[0].count === 0 ? "owner" : "student";
    const { rows } = await query(
      `insert into users (name, email, password_hash, role) values ($1, $2, $3, $4)
       returning id, name, email, email_verified, avatar_url, role, prefs, created_at`,
      [body.name, body.email, passwordHash, role],
    );
    const user = rows[0];

    const token = await createToken(user.id, "verify", 24 * 60 * 60 * 1000);
    await sendVerificationEmail(user.email, user.name, token).catch((error) =>
      console.error("[auth] verification email failed:", error.message),
    );

    issueSession(res, user.id);
    await audit(req, "auth.signup", user.id);
    res.status(201).json({ user: publicUser(user) });
  }),
);

router.post(
  "/login",
  loginLimiter,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({ email: emailSchema, password: z.string().min(1).max(200) }),
      req.body,
    );
    const user = await findUserByEmail(body.email);
    const valid = user?.password_hash ? await bcrypt.compare(body.password, user.password_hash) : false;
    if (!user || !valid) {
      throw new ApiError(401, "Email or password is incorrect", "invalid_credentials");
    }
    issueSession(res, user.id);
    await audit(req, "auth.login", user.id);
    res.json({ user: publicUser(user) });
  }),
);

router.post(
  "/logout",
  asyncHandler(async (req, res) => {
    clearSession(res);
    res.json({ ok: true });
  }),
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: publicUser(req.user) });
  }),
);

router.patch(
  "/profile",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        name: z.string().trim().min(2).max(80).optional(),
        prefs: z
          .object({
            memoryEnabled: z.boolean().optional(),
            language: z.string().max(40).optional(),
            studyLevel: z.string().max(60).optional(),
          })
          .partial()
          .optional(),
      }),
      req.body,
    );

    const { rows } = await query(
      `update users set
         name = coalesce($2, name),
         prefs = coalesce($3, prefs)
       where id = $1
       returning id, name, email, email_verified, avatar_url, role, prefs, created_at`,
      [req.user.id, body.name ?? null, body.prefs ? JSON.stringify({ ...req.user.prefs, ...body.prefs }) : null],
    );
    res.json({ user: publicUser(rows[0]) });
  }),
);

router.post(
  "/verify-email",
  limiter,
  asyncHandler(async (req, res) => {
    const { token } = parse(z.object({ token: z.string().min(20).max(200) }), req.body);
    const { rows } = await query(
      `select id, user_id from auth_tokens
       where token_hash = $1 and type = 'verify' and used_at is null and expires_at > now()`,
      [hashToken(token)],
    );
    const record = rows[0];
    if (!record) throw new ApiError(400, "This verification link is invalid or has expired.", "invalid_token");

    await query(`update auth_tokens set used_at = now() where id = $1`, [record.id]);
    await query(`update users set email_verified = true where id = $1`, [record.user_id]);
    res.json({ ok: true });
  }),
);

router.post(
  "/resend-verification",
  requireAuth,
  limiter,
  asyncHandler(async (req, res) => {
    if (req.user.email_verified) return res.json({ ok: true, alreadyVerified: true });
    const token = await createToken(req.user.id, "verify", 24 * 60 * 60 * 1000);
    await sendVerificationEmail(req.user.email, req.user.name, token);
    res.json({ ok: true });
  }),
);

router.post(
  "/forgot-password",
  limiter,
  asyncHandler(async (req, res) => {
    const { email } = parse(z.object({ email: emailSchema }), req.body);
    const user = await findUserByEmail(email);
    if (user) {
      const token = await createToken(user.id, "reset", 60 * 60 * 1000);
      await sendResetEmail(user.email, user.name, token).catch((error) =>
        console.error("[auth] reset email failed:", error.message),
      );
    }
    res.json({ ok: true, message: "If that email has an account, a reset link is on its way." });
  }),
);

router.post(
  "/reset-password",
  limiter,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({ token: z.string().min(20).max(200), password: passwordSchema }),
      req.body,
    );
    const { rows } = await query(
      `select id, user_id from auth_tokens
       where token_hash = $1 and type = 'reset' and used_at is null and expires_at > now()`,
      [hashToken(body.token)],
    );
    const record = rows[0];
    if (!record) throw new ApiError(400, "This reset link is invalid or has expired.", "invalid_token");

    const passwordHash = await bcrypt.hash(body.password, 10);
    await query(`update users set password_hash = $2 where id = $1`, [record.user_id, passwordHash]);
    await query(`update auth_tokens set used_at = now() where id = $1`, [record.id]);
    await query(`update auth_tokens set used_at = now() where user_id = $1 and used_at is null`, [record.user_id]);
    issueSession(res, record.user_id);
    res.json({ ok: true });
  }),
);

router.post(
  "/change-password",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({ currentPassword: z.string().min(1).max(200), newPassword: passwordSchema }),
      req.body,
    );
    const { rows } = await query(`select password_hash from users where id = $1`, [req.user.id]);
    const valid = rows[0]?.password_hash ? await bcrypt.compare(body.currentPassword, rows[0].password_hash) : false;
    if (!valid) throw new ApiError(400, "Your current password is incorrect", "invalid_credentials");

    const passwordHash = await bcrypt.hash(body.newPassword, 10);
    await query(`update users set password_hash = $2 where id = $1`, [req.user.id, passwordHash]);
    await audit(req, "auth.change_password", req.user.id);
    res.json({ ok: true });
  }),
);

router.delete(
  "/account",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { password } = parse(z.object({ password: z.string().max(200).optional() }), req.body || {});
    const { rows } = await query(`select password_hash from users where id = $1`, [req.user.id]);
    if (rows[0]?.password_hash) {
      const valid = password ? await bcrypt.compare(password, rows[0].password_hash) : false;
      if (!valid) throw new ApiError(400, "Enter your password to delete the account", "invalid_credentials");
    }
    await query(`delete from users where id = $1`, [req.user.id]);
    fs.rm(path.join(config.storageDir, req.user.id), { recursive: true, force: true }, () => {});
    clearSession(res);
    res.json({ ok: true });
  }),
);

// Google refuses to render its consent screen inside an iframe, and the app is
// embedded in the Base44 preview iframe. The browser therefore opens the flow in
// a popup window; the callback then closes it instead of navigating the whole app.
const OAUTH_POPUP_COOKIE = "and_oauth_popup";

function googleResponse(res, { popup, ok, reason }) {
  const target = `${config.appUrl}${ok ? "/app" : `/login?error=${encodeURIComponent(reason || "google_failed")}`}`;
  if (!popup) return res.redirect(target);
  const message = ok
    ? "Signed in with Google. You can close this window."
    : "Google sign-in could not be completed. You can close this window.";
  const payload = JSON.stringify({ type: "and-ai:google-auth", ok });
  // Keep window.opener alive so the popup can hand the result straight back.
  return res
    .set("Cross-Origin-Opener-Policy", "unsafe-none")
    .status(ok ? 200 : 400)
    .type("html")
    .send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${ok ? "Signed in" : "Sign-in failed"}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
        background: #0b0f1a; color: #e2e8f0; font: 14px/1.5 system-ui, sans-serif; text-align: center; padding: 24px; }
    </style>
  </head>
  <body>
    <p>${message}</p>
    <script>
      (function () {
        try { if (window.opener) window.opener.postMessage(${payload}, window.location.origin); } catch (error) {}
        setTimeout(function () { window.close(); }, 400);
      })();
    </script>
  </body>
  </html>`);
};

router.get("/google/start", (req, res) => {
  if (!googleConfigured()) {
    return res.status(503).json({
      error: {
        message: "Google sign-in is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable it.",
        code: "google_not_configured",
      },
    });
  }
  const state = randomBytes(16).toString("hex");
  res.cookie("and_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    maxAge: 10 * 60 * 1000,
    path: "/",
  });
  res.cookie(OAUTH_POPUP_COOKIE, req.query.popup === "1" ? "1" : "0", {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    maxAge: 10 * 60 * 1000,
    path: "/",
  });
  const params = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: config.google.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

router.get(
  "/google/callback",
  asyncHandler(async (req, res) => {
    const popup = req.cookies?.[OAUTH_POPUP_COOKIE] === "1";
    res.clearCookie(OAUTH_POPUP_COOKIE, { path: "/" });
    const fail = (reason) => googleResponse(res, { popup, ok: false, reason });
    if (!googleConfigured()) return fail("google_not_configured");
    const { code, state } = req.query;
    if (!code || !state || state !== req.cookies?.and_oauth_state) return fail("google_state_mismatch");
    res.clearCookie("and_oauth_state", { path: "/" });

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: String(code),
        client_id: config.google.clientId,
        client_secret: config.google.clientSecret,
        redirect_uri: config.google.redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return fail("google_token_failed");
    const tokens = await tokenRes.json();

    const infoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    if (!infoRes.ok) return fail("google_profile_failed");
    const info = await infoRes.json();
    if (!info.email) return fail("google_no_email");

    let user = await findUserByEmail(info.email);
    if (!user) {
      const { rows } = await query(
        `insert into users (name, email, google_id, email_verified, avatar_url)
         values ($1, $2, $3, true, $4)
         returning id, name, email, email_verified, avatar_url, role, prefs, created_at`,
        [info.name || info.email.split("@")[0], info.email, info.sub, info.picture || null],
      );
      user = rows[0];
    } else if (!user.google_id) {
      await query(`update users set google_id = $2, email_verified = true, avatar_url = coalesce(avatar_url, $3) where id = $1`, [
        user.id,
        info.sub,
        info.picture || null,
      ]);
    }

    issueSession(res, user.id);
    await audit(req, "auth.google_login", user.id);
    return googleResponse(res, { popup, ok: true });
  }),
);

export default router;
