import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { config, googleConfigured, llmConfigured } from "./config.js";
import { migrate, waitForDatabase } from "./db.js";
import { errorHandler } from "./util/errors.js";
import { ensureStorage } from "./services/storage.js";
import { MODES } from "./services/agents.js";
import authRoutes from "./routes/auth.js";
import conversationRoutes from "./routes/conversations.js";
import chatRoutes from "./routes/chat.js";
import fileRoutes from "./routes/files.js";
import generateRoutes from "./routes/generate.js";
import lessonRoutes from "./routes/lessons.js";
import mathRoutes from "./routes/math.js";
import feedbackRoutes from "./routes/feedback.js";
import ownerRoutes from "./routes/owner.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);

const allowedOrigin = (origin) => {
  if (!origin) return true;
  if (config.webOrigins.includes(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  if (/^https:\/\/3000-[a-z0-9-]+\..+$/i.test(origin)) return true;
  return false;
};

app.use(
  cors({
    origin: (origin, callback) => callback(null, allowedOrigin(origin)),
    credentials: true,
  }),
);

app.use(express.json({ limit: "3mb" }));
app.use(express.urlencoded({ extended: true, limit: "3mb" }));
app.use(cookieParser());

app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 1200,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: { message: "Too many requests. Please slow down.", code: "rate_limited" } },
  }),
);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "and-ai-api", llmConfigured: llmConfigured(), googleConfigured: googleConfigured() });
});

app.get("/api/config", (_req, res) => {
  res.json({
    llmConfigured: llmConfigured(),
    googleConfigured: googleConfigured(),
    maxUploadMb: config.maxUploadMb,
    modes: MODES,
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/conversations", conversationRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api", fileRoutes);
app.use("/api/generate", generateRoutes);
app.use("/api/lessons", lessonRoutes);
app.use("/api/math", mathRoutes);
app.use("/api/feedback", feedbackRoutes);
app.use("/api/owner", ownerRoutes);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: { message: "API route not found", code: "not_found" } });
});

app.use(errorHandler);

async function start() {
  await waitForDatabase();
  await migrate();
  ensureStorage();
  app.listen(config.port, "0.0.0.0", () => {
    console.log(`[and-ai] API listening on 0.0.0.0:${config.port}`);
    console.log(`[and-ai] AI provider: ${llmConfigured() ? config.llm.model : "not configured"}`);
  });
}

start().catch((error) => {
  console.error("[and-ai] failed to start:", error);
  process.exit(1);
});
