import { useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, History, Loader2, Sigma, Sparkles } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { PageHeader } from "../components/Shell";
import { Badge, Button, Card, Field, Input, Select, Textarea, cn } from "../components/ui";
import { Markdown } from "../components/Markdown";
import { useToast } from "../components/Toast";

const operations = [
  { id: "simplify", label: "Simplify" },
  { id: "solve", label: "Solve equation" },
  { id: "derivative", label: "Derivative" },
  { id: "integral", label: "Integral" },
  { id: "factor", label: "Factor" },
  { id: "expand", label: "Expand" },
  { id: "evaluate", label: "Evaluate" },
  { id: "matrix", label: "Matrix" },
];

const examples = [
  { label: "Solve x² − 5x + 6 = 0", expression: "x^2 - 5*x + 6 = 0", operation: "solve" },
  { label: "Differentiate sin(x)·cos(x)", expression: "sin(x)*cos(x)", operation: "derivative" },
  { label: "Integrate x²", expression: "x^2", operation: "integral" },
  { label: "Factor x² + 3x + 2", expression: "x^2 + 3*x + 2", operation: "factor" },
  { label: "Determinant of a matrix", expression: "[[1, 2], [3, 4]]", operation: "matrix" },
];

type Result = {
  operation: string;
  result: string;
  latex: string;
  steps: string[];
  verified: boolean | null;
  variable?: string;
  detail?: Record<string, string>;
};

export default function MathSolver() {
  const [expression, setExpression] = useState("");
  const [operation, setOperation] = useState("simplify");
  const [variable, setVariable] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<{ expression: string; result: string; operation: string }[]>([]);
  const toast = useToast();

  const needsVariable = ["solve", "derivative", "integral"].includes(operation);

  const solve = async () => {
    if (!expression.trim()) {
      setError("Enter an expression first.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await api<Result>("/api/math/solve", {
        method: "POST",
        json: { expression, operation, variable: variable.trim() || undefined },
      });
      setResult(data);
      setHistory((prev) => [{ expression, result: data.result, operation }, ...prev].slice(0, 6));
    } catch (err) {
      setResult(null);
      setError(err instanceof ApiError ? err.message : "The engine could not process that expression.");
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.result);
      toast.push("Result copied.", "success");
    } catch {
      toast.push("Clipboard is not available.", "error");
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Mathematics engine"
        title="Solve it symbolically, then verify it."
        description="Algebra, calculus, equations, matrices and numerics run through SymPy. Every result is re-checked before it is shown."
      />

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Operation">
                <Select value={operation} onChange={(event) => setOperation(event.target.value)}>
                  {operations.map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Variable (optional)" hint={needsVariable ? "Defaults to the first variable found." : "Only used for solving and calculus."}>
                <Input value={variable} onChange={(event) => setVariable(event.target.value)} placeholder="x" maxLength={4} disabled={!needsVariable} />
              </Field>
            </div>

            <Field label="Expression" className="mt-3">
              <Textarea
                rows={4}
                value={expression}
                onChange={(event) => setExpression(event.target.value)}
                placeholder={operation === "matrix" ? "[[1, 2], [3, 4]]" : operation === "solve" ? "x^2 - 5*x + 6 = 0" : "x^2 + 3*x + 2"}
                className="font-mono text-sm"
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) solve();
                }}
              />
            </Field>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button onClick={solve} loading={loading}><Sigma className="h-4 w-4" /> Compute</Button>
              <span className="text-[11px] text-slate-500">⌘/Ctrl + Enter</span>
            </div>

            <div className="mt-4 border-t border-line pt-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Try one</p>
              <div className="flex flex-wrap gap-1.5">
                {examples.map((example) => (
                  <button
                    key={example.label}
                    onClick={() => {
                      setExpression(example.expression);
                      setOperation(example.operation);
                      setVariable("");
                      setError(null);
                    }}
                    className="rounded-full border border-line bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-400 transition hover:border-indigo-400/30 hover:text-slate-200"
                  >
                    {example.label}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {history.length ? (
            <Card className="p-4">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <History className="h-3.5 w-3.5" /> Recent in this session
              </div>
              <div className="space-y-1">
                {history.map((item, index) => (
                  <button
                    key={`${item.expression}-${index}`}
                    onClick={() => {
                      setExpression(item.expression);
                      setOperation(item.operation);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-400 hover:bg-white/[0.04]"
                  >
                    <span className="truncate font-mono">{item.expression}</span>
                    <span className="ml-auto shrink-0 text-slate-500">{item.operation}</span>
                  </button>
                ))}
              </div>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          {error ? (
            <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-3 text-sm text-rose-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </div>
          ) : null}

          {loading ? (
            <Card className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Computing…
            </Card>
          ) : result ? (
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-white/[0.03] text-indigo-300">
                    <Sigma className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Result</p>
                    <p className="text-[11px] text-slate-500">{operations.find((item) => item.id === result.operation)?.label}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {result.verified === true ? <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> Verified</Badge> : null}
                  {result.verified === false ? <Badge tone="warning">Not confirmed</Badge> : null}
                  <button className="icon-btn" onClick={copy} aria-label="Copy result"><Copy className="h-4 w-4" /></button>
                </div>
              </div>

              <div className="bg-gradient-to-br from-indigo-500/[0.08] to-transparent px-4 py-5">
                <Markdown>{`$$${result.latex}$$`}</Markdown>
              </div>

              {result.steps?.length ? (
                <div className="border-t border-line px-4 py-4">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Working</p>
                  <ol className="space-y-2 text-sm text-slate-300">
                    {result.steps.map((step, index) => (
                      <li key={index} className="flex gap-2">
                        <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-line bg-white/[0.03] text-[10px] text-indigo-300">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1"><Markdown>{step}</Markdown></div>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}

              {result.detail?.determinant || result.detail?.inverse ? (
                <div className="border-t border-line px-4 py-3 text-xs text-slate-400">
                  {result.detail.determinant ? <p>Determinant: <span className="font-mono text-slate-200">{result.detail.determinant}</span></p> : null}
                  {result.detail.inverse ? <p className="mt-1">Inverse: <span className="font-mono text-slate-200">{result.detail.inverse}</span></p> : null}
                </div>
              ) : null}
            </Card>
          ) : (
            <Card className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-2xl border border-line bg-white/[0.03] text-indigo-300">
                <Sparkles className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-medium text-slate-200">Ready when you are</p>
              <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">
                Results appear here with the full working and an independent verification.
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
