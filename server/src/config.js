const env = process.env;

function list(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export const config = {
  port: Number(env.PORT || 8080),
  nodeEnv: env.NODE_ENV || "development",
  databaseUrl: env.DATABASE_URL || "postgres://andai:andai@db:5432/andai",
  jwtSecret: env.JWT_SECRET || "development-only-secret-change-me",
  jwtTtlDays: Number(env.JWT_TTL_DAYS || 7),
  webOrigins: list(env.WEB_ORIGINS || "http://localhost:3000"),
  appUrl: (env.APP_URL || "http://localhost:3000").replace(/\/$/, ""),
  storageDir: env.STORAGE_DIR || "/data/files",
  maxUploadMb: Number(env.MAX_UPLOAD_MB || 30),
  cookieSecure: env.COOKIE_SECURE === "1",
  previewMode: env.BASE44_PREVIEW_MODE === "1",
  mathUrl: (env.MATH_ENGINE_URL || "http://math:8100").replace(/\/$/, ""),
  llm: {
    apiKey: env.LLM_API_KEY || env.OPENAI_API_KEY || "",
    baseUrl: (env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, ""),
    model: env.LLM_MODEL || "gpt-4o-mini",
  },
  google: {
    clientId: (env.GOOGLE_CLIENT_ID || "").trim(),
    clientSecret: (env.GOOGLE_CLIENT_SECRET || "").trim(),
    redirectUri:
      env.GOOGLE_REDIRECT_URI || `${(env.APP_URL || "http://localhost:3000").replace(/\/$/, "")}/api/auth/google/callback`,
  },
  smtp: {
    host: env.SMTP_HOST || "",
    port: Number(env.SMTP_PORT || 587),
    user: env.SMTP_USER || "",
    pass: env.SMTP_PASS || "",
    from: env.SMTP_FROM || "AND AI <no-reply@and-ai.app>",
  },
};

export const llmConfigured = () => Boolean(config.llm.apiKey);
// Real Google client IDs look like 123456789012-abc123.apps.googleusercontent.com.
// Anything else (a placeholder, say) would only send users to Google's
// "Access blocked" page, so treat it as not configured.
const googleClientIdPattern = /^\d{6,}-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;

export const googleConfigured = () =>
  googleClientIdPattern.test(config.google.clientId) && config.google.clientSecret.length > 10;
