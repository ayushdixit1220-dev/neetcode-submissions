import { config } from "../config.js";
import { ApiError } from "../util/errors.js";

async function call(path, payload) {
  let res;
  try {
    res = await fetch(`${config.mathUrl}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25000),
    });
  } catch (error) {
    throw new ApiError(503, "The mathematics engine is unavailable right now. Please try again.", "math_engine_down");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(400, data?.detail || data?.error || "The mathematics engine could not process that input", "math_error");
  }
  return data;
}

export const mathSolve = (payload) => call("/solve", payload);
export const mathVerify = (lhs, rhs) => call("/verify", { lhs, rhs });
export const mathEvaluate = (expression) => call("/evaluate", { expression });
