export class ApiError extends Error {
  constructor(status, message, code = "error", details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export function errorHandler(error, req, res, _next) {
  if (res.headersSent) return;
  if (error instanceof ApiError) {
    return res.status(error.status).json({
      error: { message: error.message, code: error.code, details: error.details },
    });
  }
  if (error?.type === "entity.too.large") {
    return res.status(413).json({ error: { message: "Request body is too large", code: "payload_too_large" } });
  }
  if (error?.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: { message: "File is too large", code: "file_too_large" } });
  }
  if (error?.name === "ZodError") {
    return res.status(400).json({
      error: { message: "Invalid input", code: "validation_error", details: error.issues },
    });
  }
  console.error("[api] unhandled error:", error);
  return res.status(500).json({ error: { message: "Something went wrong on our side", code: "internal_error" } });
}
