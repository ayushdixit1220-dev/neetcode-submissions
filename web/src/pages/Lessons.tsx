import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Plus,
  Presentation,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api, ApiError, downloadUrl, formatDate, postForm, postSSE } from "../lib/api";
import { useConfig } from "../lib/config";
import type { Lesson, LessonResult, SolvedQuestion } from "../lib/types";
import { PageHeader } from "../components/Shell";
import { Badge, Button, EmptyState, Field, Input, Modal, Textarea, cn } from "../components/ui";
import { Markdown } from "../components/Markdown";
import { useToast } from "../components/Toast";

const statusTone: Record<string, "default" | "success" | "warning" | "danger" | "accent"> = {
  completed: "success",
  processing: "accent",
  ready: "warning",
  failed: "danger",
};

const stages = [
  { id: "extracted", label: "Extracted" },
  { id: "understanding", label: "Understanding" },
  { id: "solving", label: "Solving" },
  { id: "verifying", label: "Verifying" },
  { id: "generating", label: "Generating files" },
  { id: "completed", label: "Completed" },
];

function stageIndex(stage?: string) {
  const index = stages.findIndex((item) => item.id === stage);
  return index < 0 ? 0 : index;
}

export default function Lessons() {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const navigate = useNavigate();

  const refresh = () =>
    api<{ lessons: Lesson[] }>("/api/lessons")
      .then((data) => setLessons(data.lessons))
      .catch(() => {})
      .finally(() => setLoading(false));

  useEffect(() => {
    refresh();
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="Complete Lesson Solver"
        title="Upload once. Solve everything."
        description="Upload a chapter, textbook, scanned paper or paste text. AND AI reads every page, finds every question, solves and verifies it, then builds your notes and study files."
        actions={
          <Button onClick={() => setUploadOpen(true)}>
            <Plus className="h-4 w-4" /> Upload lesson
          </Button>
        }
      />

      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-500"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : lessons.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title="No lessons yet"
          description="Upload a PDF, DOCX, PPTX, spreadsheet or clear page images. Scanned and handwritten pages go through OCR."
          action={<Button onClick={() => setUploadOpen(true)}><Upload className="h-4 w-4" /> Upload your first lesson</Button>}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {lessons.map((lesson) => (
            <Link key={lesson.id} to={`/app/lessons/${lesson.id}`} className="surface group p-4 transition hover:border-indigo-400/30">
              <div className="mb-3 flex items-start justify-between gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-white/[0.03] text-indigo-300">
                  <BookOpen className="h-4 w-4" />
                </span>
                <Badge tone={statusTone[lesson.status] || "default"}>{lesson.status}</Badge>
              </div>
              <p className="line-clamp-2 text-sm font-medium text-slate-100">{lesson.title}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {formatDate(lesson.createdAt)}</span>
                {lesson.pages ? <span>{lesson.pages} pages</span> : null}
                {lesson.questionsFound ? <span>{lesson.questionsFound} questions</span> : null}
              </div>
            </Link>
          ))}
        </div>
      )}

      <UploadLessonModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onCreated={(lesson) => {
          setUploadOpen(false);
          navigate(`/app/lessons/${lesson.id}`);
        }}
      />
    </div>
  );
}

function UploadLessonModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (lesson: Lesson) => void;
}) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    setError(null);
    if (!file && text.trim().length < 20) {
      setError("Choose a file or paste at least a paragraph of lesson text.");
      return;
    }
    setBusy(true);
    try {
      let data: { lesson: Lesson };
      if (file) {
        const form = new FormData();
        form.append("file", file);
        if (title.trim()) form.append("title", title.trim());
        data = await postForm<{ lesson: Lesson }>("/api/lessons", form);
      } else {
        data = await api<{ lesson: Lesson }>("/api/lessons", {
          method: "POST",
          json: { title: title.trim() || "Pasted lesson", text },
        });
      }
      setTitle("");
      setText("");
      setFile(null);
      onCreated(data.lesson);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not upload the lesson.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Upload a lesson"
      description="PDF, DOCX, PPTX, XLSX, CSV, TXT, MD, or a clear photo of the page."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={busy}><Upload className="h-4 w-4" /> Upload and extract</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Lesson title (optional)">
          <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Physics — Chapter 6" maxLength={160} />
        </Field>

        <div
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            if (event.dataTransfer.files[0]) setFile(event.dataTransfer.files[0]);
          }}
          className="rounded-xl border border-dashed border-line bg-black/20 px-4 py-8 text-center"
        >
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            onChange={(event) => setFile(event.target.files?.[0] || null)}
            accept=".pdf,.docx,.pptx,.xlsx,.xls,.csv,.txt,.md,.json,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff"
          />
          {file ? (
            <div className="flex items-center justify-center gap-2 text-sm text-slate-200">
              <FileText className="h-4 w-4 text-indigo-300" />
              <span className="max-w-xs truncate">{file.name}</span>
              <button onClick={() => setFile(null)} aria-label="Remove file"><X className="h-4 w-4 text-slate-500 hover:text-rose-300" /></button>
            </div>
          ) : (
            <>
              <Upload className="mx-auto h-6 w-6 text-indigo-300" />
              <p className="mt-2 text-sm text-slate-300">Drop a file here, or</p>
              <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={() => inputRef.current?.click()}>
                Choose a file
              </Button>
            </>
          )}
        </div>

        <Field label="Or paste the lesson text">
          <Textarea rows={6} value={text} onChange={(event) => setText(event.target.value)} placeholder="Paste the chapter, the question paper, or a set of exercises…" />
        </Field>

        {error ? (
          <div className="flex items-start gap-2 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

export function LessonDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const config = useConfig();
  const toast = useToast();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [loading, setLoading] = useState(true);
  const [solving, setSolving] = useState(false);
  const [progress, setProgress] = useState<{ stage?: string; message?: string; questionsFound?: number; questionsSolved?: number }>({});
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"questions" | "notes" | "formulas" | "exam" | "files">("questions");
  const [generating, setGenerating] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const load = () => {
    setLoading(true);
    api<{ lesson: Lesson }>(`/api/lessons/${id}`)
      .then((data) => {
        setLesson(data.lesson);
        if (data.lesson.stage) setProgress({ stage: data.lesson.stage });
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the lesson."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [id]);

  const solve = async () => {
    if (!id) return;
    setError(null);
    setSolving(true);
    setProgress({ stage: "reading", message: "Starting…" });
    try {
      await postSSE(`/api/lessons/${id}/solve`, {}, (event, data) => {
        if (event === "progress") {
          setProgress(data);
        } else if (event === "done") {
          setLesson(data.lesson);
          setTab("questions");
          toast.push("Lesson solved and study files generated.", "success");
        } else if (event === "error") {
          setError(data.message || "The lesson could not be solved.");
        }
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The lesson could not be solved.");
    } finally {
      setSolving(false);
    }
  };

  const remove = async () => {
    if (!id) return;
    try {
      await api(`/api/lessons/${id}`, { method: "DELETE" });
      navigate("/app/lessons");
    } catch {
      toast.push("Could not delete the lesson.", "error");
    }
  };

  const generate = async (format: "pdf" | "docx" | "xlsx" | "pptx") => {
    if (!lesson?.result) return;
    setGenerating(format);
    try {
      const data = await api<{ file: { id: string; name: string } }>("/api/generate", {
        method: "POST",
        json: {
          format,
          title: `${lesson.title} — Study notes`,
          filename: `${lesson.title} notes`,
          content: lesson.result.notes,
        },
      });
      toast.push(`${data.file.name} generated.`, "success");
      window.open(downloadUrl(data.file.id), "_blank");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not generate the file.", "error");
    } finally {
      setGenerating(null);
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center py-24 text-slate-500"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  }
  if (!lesson) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-slate-400">{error || "Lesson not found."}</p>
        <Link to="/app/lessons" className="mt-4 inline-flex text-sm text-indigo-300">Back to lessons</Link>
      </div>
    );
  }

  const result: LessonResult | null | undefined = lesson.result;
  const currentStage = progress.stage || lesson.stage;
  const currentIndex = stageIndex(currentStage);
  const busy = solving || lesson.status === "processing";

  return (
    <div>
      <div className="mb-4">
        <Link to="/app/lessons" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200">
          <ArrowLeft className="h-3.5 w-3.5" /> All lessons
        </Link>
      </div>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Badge tone={statusTone[lesson.status] || "default"}>{lesson.status}</Badge>
            {lesson.pages ? <span className="text-[11px] text-slate-500">{lesson.pages} pages</span> : null}
            {lesson.questionsFound ? <span className="text-[11px] text-slate-500">{lesson.questionsFound} questions</span> : null}
            <span className="text-[11px] text-slate-500">Uploaded {formatDate(lesson.createdAt)}</span>
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">{lesson.title}</h1>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="ghost" onClick={() => setDeleteOpen(true)}><Trash2 className="h-4 w-4" /> Delete</Button>
          <Button onClick={solve} loading={solving} disabled={busy || (config ? !config.llmConfigured : false)}>
            <Sparkles className="h-4 w-4" /> {result ? "Solve again" : "Solve everything"}
          </Button>
        </div>
      </div>

      {config && !config.llmConfigured ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-3 text-sm text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">The lesson was read and extracted, but solving needs an AI provider.</p>
            <p className="mt-0.5 text-amber-100/80">Add an LLM_API_KEY in the dashboard's Secrets page, then press “Solve everything”.</p>
          </div>
        </div>
      ) : null}

      {lesson.status === "failed" && lesson.error ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-3 text-sm text-rose-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {lesson.error}
        </div>
      ) : null}
      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-3 text-sm text-rose-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      ) : null}

      <div className="surface mb-5 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {stages.map((stage, index) => {
            const done = index < currentIndex || lesson.status === "completed";
            const active = index === currentIndex && lesson.status !== "completed";
            return (
              <div key={stage.id} className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]",
                    done
                      ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                      : active
                        ? "border-indigo-400/40 bg-indigo-500/15 text-indigo-200"
                        : "border-line bg-white/[0.02] text-slate-500",
                  )}
                >
                  {done ? <Check className="h-3 w-3" /> : active ? <Loader2 className="h-3 w-3 animate-spin" /> : <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />}
                  {stage.label}
                </span>
                {index < stages.length - 1 ? <span className="hidden h-px w-4 bg-line sm:block" /> : null}
              </div>
            );
          })}
        </div>
        {busy ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {progress.message || "Working…"}</span>
            {progress.questionsFound ? <span>{progress.questionsFound} questions found</span> : null}
            {progress.questionsSolved ? <span>{progress.questionsSolved} solved</span> : null}
          </div>
        ) : null}
      </div>

      {result ? (
        <>
          {result.warnings?.length ? (
            <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-3 text-xs leading-5 text-amber-100">
              {result.warnings.map((warning) => (
                <p key={warning} className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> {warning}</p>
              ))}
            </div>
          ) : null}

          <div className="mb-4 flex flex-wrap gap-1.5">
            {(
              [
                ["questions", `Questions (${result.questions.length})`],
                ["notes", "Notes"],
                ["formulas", `Formulas (${result.formulas.length})`],
                ["exam", `Exam questions (${result.examQuestions.length})`],
                ["files", `Files (${result.files.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs transition",
                  tab === key ? "bg-white/[0.08] text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "questions" ? (
            result.questions.length === 0 ? (
              <EmptyState icon={<Layers className="h-5 w-5" />} title="No questions were found" description="This material may be theory only, or the questions could not be read. Try a clearer upload." />
            ) : (
              <div className="space-y-3">
                {result.questions.map((question, index) => (
                  <QuestionCard key={question.id ?? index} index={index} question={question} />
                ))}
              </div>
            )
          ) : null}

          {tab === "notes" ? (
            <div className="surface p-5">
              <Markdown>{result.notes}</Markdown>
              <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
                {(
                  [
                    ["pdf", "PDF", FileText],
                    ["docx", "Word", FileText],
                    ["xlsx", "Excel", FileSpreadsheet],
                    ["pptx", "PowerPoint", Presentation],
                  ] as const
                ).map(([format, label, Icon]) => (
                  <Button key={format} variant="secondary" size="sm" loading={generating === format} onClick={() => generate(format)}>
                    <Icon className="h-3.5 w-3.5" /> {label}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          {tab === "formulas" ? (
            result.formulas.length === 0 ? (
              <EmptyState icon={<Layers className="h-5 w-5" />} title="No formulas detected" description="This lesson did not contain formulas the solver could extract." />
            ) : (
              <div className="surface overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-white/[0.03] text-left text-xs uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Formula</th>
                      <th className="hidden px-4 py-3 sm:table-cell">When to use</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {result.formulas.map((formula) => (
                      <tr key={formula.name}>
                        <td className="px-4 py-3 text-slate-200">{formula.name}</td>
                        <td className="px-4 py-3"><Markdown>{`$$${formula.formula}$$`}</Markdown></td>
                        <td className="hidden px-4 py-3 text-slate-400 sm:table-cell">{formula.when}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : null}

          {tab === "exam" ? (
            result.examQuestions.length === 0 ? (
              <EmptyState icon={<Layers className="h-5 w-5" />} title="No exam questions generated" description="Try solving again to generate exam-style questions." />
            ) : (
              <div className="surface p-5">
                <ol className="space-y-2 text-sm text-slate-300">
                  {result.examQuestions.map((question, index) => (
                    <li key={index} className="flex gap-2">
                      <span className="text-indigo-300">{index + 1}.</span>
                      <span>{question}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )
          ) : null}

          {tab === "files" ? (
            result.files.length === 0 ? (
              <EmptyState icon={<FileText className="h-5 w-5" />} title="No files were generated" description="Generate a PDF or Word document from the notes tab." />
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {result.files.map((file) => (
                  <a
                    key={file.id}
                    href={downloadUrl(file.id)}
                    className="surface flex items-center gap-3 p-3.5 transition hover:border-indigo-400/30"
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-white/[0.03] text-indigo-300">
                      <FileText className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-slate-200">{file.name}</span>
                    <Download className="h-4 w-4 text-slate-400" />
                  </a>
                ))}
              </div>
            )
          ) : null}
        </>
      ) : (
        <div className="surface p-6">
          <h2 className="text-sm font-semibold text-slate-100">Ready to solve</h2>
          <p className="mt-1 text-sm text-slate-400">
            The material was read and stored. Press “Solve everything” to extract every question, solve and verify it, and
            generate the study pack.
          </p>
          {lesson.contentPreview ? (
            <pre className="mt-4 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-black/25 p-3 text-xs leading-5 text-slate-400">
              {lesson.contentPreview}
            </pre>
          ) : null}
        </div>
      )}

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete this lesson?"
        description="The lesson record and its generated study pack are removed from your library."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button variant="danger" onClick={remove}><Trash2 className="h-4 w-4" /> Delete lesson</Button>
          </>
        }
      >
        <p className="text-sm text-slate-400">{lesson.title}</p>
      </Modal>
    </div>
  );
}

function QuestionCard({ question, index }: { question: SolvedQuestion; index: number }) {
  return (
    <div className="surface p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-indigo-300">Q{index + 1}</span>
        {question.subject ? <Badge>{question.subject}</Badge> : null}
        {question.difficulty ? <Badge tone={question.difficulty === "hard" ? "warning" : "default"}>{question.difficulty}</Badge> : null}
        {question.verified === true ? <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> Verified</Badge> : null}
        {question.verified === false ? <Badge tone="danger">Needs review</Badge> : null}
        {question.needsInput ? <Badge tone="warning">Missing information</Badge> : null}
      </div>
      <Markdown>{question.question}</Markdown>
      {question.steps?.length ? (
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-slate-300">
          {question.steps.map((step, stepIndex) => (
            <li key={stepIndex}>{step}</li>
          ))}
        </ol>
      ) : null}
      <div className="mt-3 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.07] px-3.5 py-2.5">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">Final answer</p>
        <div className="mt-1 text-sm text-emerald-50"><Markdown>{question.finalAnswer || "—"}</Markdown></div>
        {question.correctedFinalAnswer ? (
          <p className="mt-1 text-xs text-amber-200">Corrected: {question.correctedFinalAnswer}</p>
        ) : null}
        {question.verificationNote ? <p className="mt-1 text-xs text-slate-400">{question.verificationNote}</p> : null}
      </div>
    </div>
  );
}
