import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";

export function ensureStorage() {
  fs.mkdirSync(config.storageDir, { recursive: true });
}

export function userDir(userId) {
  const dir = path.join(config.storageDir, userId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const SAFE_EXT = /^\.[a-z0-9]{1,8}$/i;

export function storeBuffer(userId, buffer, originalName) {
  const ext = path.extname(originalName || "");
  const safeExt = SAFE_EXT.test(ext) ? ext.toLowerCase() : "";
  const storagePath = path.join(userDir(userId), `${randomUUID()}${safeExt}`);
  fs.writeFileSync(storagePath, buffer);
  return { storagePath, size: buffer.length };
}

export function readStored(storagePath) {
  return fs.readFileSync(storagePath);
}

export function removeStored(storagePath) {
  if (!storagePath) return;
  const resolved = path.resolve(storagePath);
  if (!resolved.startsWith(path.resolve(config.storageDir) + path.sep)) return;
  fs.rm(resolved, { force: true }, () => {});
}
