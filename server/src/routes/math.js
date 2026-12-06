import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../util/errors.js";
import { parse } from "../util/validate.js";
import { mathEvaluate, mathSolve, mathVerify } from "../services/mathEngine.js";

const router = Router();

router.post(
  "/solve",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        expression: z.string().trim().min(1).max(2000),
        operation: z
          .enum(["simplify", "solve", "derivative", "integral", "factor", "expand", "evaluate", "matrix"])
          .default("simplify"),
        variable: z.string().trim().max(4).optional(),
      }),
      req.body,
    );
    const result = await mathSolve(body);
    res.json(result);
  }),
);

router.post(
  "/verify",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parse(z.object({ lhs: z.string().min(1).max(1000), rhs: z.string().min(1).max(1000) }), req.body);
    res.json(await mathVerify(body.lhs, body.rhs));
  }),
);

router.post(
  "/evaluate",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parse(z.object({ expression: z.string().min(1).max(1000) }), req.body);
    res.json(await mathEvaluate(body.expression));
  }),
);

export default router;
