import { ApiError } from "./errors.js";

export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ApiError(400, "Invalid input", "validation_error", result.error.issues);
  }
  return result.data;
}

export function sanitizeName(name, fallback = "Untitled") {
  const cleaned = String(name || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]/g, "-")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}
