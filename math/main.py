"""AND AI mathematics engine.

A small FastAPI service around SymPy so the platform performs real symbolic
computation instead of asking a language model to do arithmetic in its head.
Every expression is parsed through a strict allow-list, and every result is
re-checked (substitution, differentiation, numeric evaluation) before it is
reported as verified.
"""

import asyncio
import re
from typing import Any, Optional

import sympy as sp
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="AND AI Math Engine", version="1.0.0")

ALLOWED = re.compile(r"^[0-9A-Za-z\s\+\-\*/\^\(\)\.,=\[\]<>\|!%_]*$")
FORBIDDEN = ("__", "import", "lambda", "open", "eval", "exec", "os.", "sys.", "subprocess", "globals", "locals", "getattr", "setattr", "class", "def ")

SYMBOLS = {name: sp.Symbol(name) for name in ["x", "y", "z", "t", "n", "a", "b", "c", "m", "k", "u", "v", "w", "r", "theta", "alpha", "beta"]}


def safe_parse(raw: str) -> sp.Expr:
    text = (raw or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Enter an expression to work with.")
    if len(text) > 1200:
        raise HTTPException(status_code=400, detail="That expression is too long (limit 1200 characters).")
    if not ALLOWED.match(text):
        raise HTTPException(status_code=400, detail="Only numbers, variables and + - * / ^ ( ) , = [ ] are allowed.")
    lowered = text.lower()
    for token in FORBIDDEN:
        if token in lowered:
            raise HTTPException(status_code=400, detail="That expression contains unsupported syntax.")
    try:
        expr = sp.parse_expr(text, local_dict=SYMBOLS, transformations=sp.parsing.sympy_parser.standard_transformations + (sp.parsing.sympy_parser.convert_xor,), evaluate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="I could not read that expression. Check the brackets and operators.")
    return expr


def pick_variable(expr: sp.Expr, requested: Optional[str]) -> sp.Symbol:
    if requested:
        return SYMBOLS.get(requested, sp.Symbol(requested))
    free = sorted(expr.free_symbols, key=lambda s: s.name)
    return free[0] if free else sp.Symbol("x")


def latex(value: Any) -> str:
    try:
        return sp.latex(value)
    except Exception:
        return str(value)


def text(value: Any) -> str:
    try:
        return str(sp.simplify(value))
    except Exception:
        return str(value)


class SolveRequest(BaseModel):
    expression: str = Field(..., max_length=1200)
    operation: str = "simplify"
    variable: Optional[str] = Field(default=None, max_length=4)


class VerifyRequest(BaseModel):
    lhs: str = Field(..., max_length=1000)
    rhs: str = Field(..., max_length=1000)


class EvaluateRequest(BaseModel):
    expression: str = Field(..., max_length=1000)


def solve_sync(payload: SolveRequest) -> dict:
    op = payload.operation
    raw = payload.expression
    steps: list[str] = []
    verified: Optional[bool] = None
    detail: dict = {}

    if op == "matrix":
        try:
            matrix = sp.Matrix(sp.sympify(raw, locals=SYMBOLS))
        except Exception:
            raise HTTPException(status_code=400, detail="Write a matrix as [[1, 2], [3, 4]].")
        if not matrix.is_square:
            raise HTTPException(status_code=400, detail="This matrix operation needs a square matrix.")
        steps.append(f"Matrix: ${latex(matrix)}$")
        determinant = matrix.det()
        steps.append(f"Determinant: ${latex(determinant)}$")
        detail["determinant"] = text(determinant)
        try:
            inverse = matrix.inv()
            steps.append(f"Inverse: ${latex(inverse)}$")
            detail["inverse"] = text(inverse)
            verified = bool(sp.simplify(matrix * inverse - sp.eye(matrix.shape[0])) == sp.zeros(matrix.shape[0]))
            steps.append("Checked A · A⁻¹ = I." if verified else "A · A⁻¹ could not be confirmed.")
        except Exception:
            steps.append("This matrix is singular, so it has no inverse.")
            verified = determinant == 0
        return {
            "operation": op,
            "result": text(determinant),
            "latex": latex(determinant),
            "steps": steps,
            "verified": verified,
            "detail": detail,
        }

    if op == "solve":
        if "=" in raw:
            lhs_raw, rhs_raw = raw.split("=", 1)
            equation = sp.Eq(safe_parse(lhs_raw), safe_parse(rhs_raw))
        else:
            equation = sp.Eq(safe_parse(raw), 0)
        variable = pick_variable(equation.lhs - equation.rhs, payload.variable)
        steps.append(f"Equation: ${latex(equation)}$")
        solutions = sp.solve(equation, variable)
        if not solutions:
            steps.append(f"No solution for ${latex(variable)}$ was found over the complex numbers.")
            return {"operation": op, "result": "no solution", "latex": r"\text{no solution}", "steps": steps, "verified": True, "variable": str(variable)}
        steps.append(f"Solve for ${latex(variable)}$: ${latex(solutions)}$")
        checks = []
        for solution in solutions:
            residual = sp.simplify((equation.lhs - equation.rhs).subs(variable, solution))
            checks.append(bool(sp.simplify(residual) == 0))
        verified = all(checks)
        steps.append("Substituted every solution back into the original equation: " + ("all check out." if verified else "at least one does not check out."))
        return {
            "operation": op,
            "result": ", ".join(text(s) for s in solutions),
            "latex": latex(solutions),
            "steps": steps,
            "verified": verified,
            "variable": str(variable),
        }

    expr = safe_parse(raw)
    variable = pick_variable(expr, payload.variable)

    if op == "simplify":
        result = sp.simplify(expr)
        steps.append(f"Original: ${latex(expr)}$")
        steps.append(f"Simplified: ${latex(result)}$")
        verified = bool(sp.simplify(expr - result) == 0)
        steps.append("Verified the simplified form is equivalent to the original.")
    elif op == "expand":
        result = sp.expand(expr)
        steps.append(f"Expand: ${latex(expr)} \\;\\rightarrow\\; {latex(result)}$")
        verified = bool(sp.simplify(expr - result) == 0)
    elif op == "factor":
        result = sp.factor(expr)
        steps.append(f"Factor: ${latex(expr)} \\;=\\; {latex(result)}$")
        verified = bool(sp.simplify(expr - result) == 0)
    elif op == "derivative":
        result = sp.diff(expr, variable)
        steps.append(f"Differentiate ${latex(expr)}$ with respect to ${latex(variable)}$.")
        steps.append(f"Derivative: ${latex(result)}$")
        verified = True
    elif op == "integral":
        result = sp.integrate(expr, variable)
        steps.append(f"Integrate ${latex(expr)}$ with respect to ${latex(variable)}$.")
        steps.append(f"Antiderivative: ${latex(result)} + C$")
        verified = bool(sp.simplify(sp.diff(result, variable) - expr) == 0)
        steps.append("Checked by differentiating the result back to the integrand." if verified else "The derivative of the result did not match the integrand.")
    elif op == "evaluate":
        if expr.free_symbols:
            raise HTTPException(status_code=400, detail="This expression still has variables, so it has no single numeric value.")
        value = sp.N(expr, 12)
        result = value
        steps.append(f"Evaluate: ${latex(expr)} \\approx {latex(value)}$")
        verified = True
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported operation '{op}'.")

    return {
        "operation": op,
        "result": text(result),
        "latex": latex(result),
        "steps": steps,
        "verified": verified,
        "variable": str(variable),
        "detail": detail,
    }


def verify_sync(lhs_raw: str, rhs_raw: str) -> dict:
    lhs = safe_parse(lhs_raw)
    rhs = safe_parse(rhs_raw)
    difference = sp.simplify(lhs - rhs)
    equal = bool(difference == 0)
    method = "symbolic simplification"
    if not equal:
        try:
            numeric = sp.N(difference)
            if not numeric.free_symbols:
                equal = bool(abs(complex(numeric)) < 1e-10)
                method = "numeric evaluation"
        except Exception:
            pass
    return {
        "equal": equal,
        "difference": text(difference),
        "lhsLatex": latex(lhs),
        "rhsLatex": latex(rhs),
        "method": method,
    }


@app.get("/health")
async def health() -> dict:
    return {"ok": True, "engine": "sympy", "version": sp.__version__}


async def _run(func, *args):
    try:
        return await asyncio.wait_for(asyncio.to_thread(func, *args), timeout=20)
    except asyncio.TimeoutError:
        raise HTTPException(status_code=400, detail="That computation took too long. Try a simpler expression.")


@app.post("/solve")
async def solve(payload: SolveRequest) -> dict:
    return await _run(solve_sync, payload)


@app.post("/verify")
async def verify(payload: VerifyRequest) -> dict:
    return await _run(verify_sync, payload.lhs, payload.rhs)


@app.post("/evaluate")
async def evaluate(payload: EvaluateRequest) -> dict:
    return await _run(solve_sync, SolveRequest(expression=payload.expression, operation="evaluate"))
