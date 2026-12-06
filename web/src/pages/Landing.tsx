import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  FileText,
  FolderLock,
  Languages,
  Layers,
  ShieldCheck,
  Sparkles,
  Sigma,
  Upload,
  Wand2,
  Zap,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { Logo } from "../components/Logo";
import { Badge, Button } from "../components/ui";
import { Markdown } from "../components/Markdown";

const features = [
  {
    icon: BookOpen,
    title: "Complete Lesson Solver",
    body: "Upload a chapter, textbook or scanned paper. Every exercise, example and in-text question is found and solved — not just the first page.",
  },
  {
    icon: Sigma,
    title: "Real mathematics",
    body: "A SymPy engine performs the algebra, calculus, matrices and verification. Answers are checked, not guessed.",
  },
  {
    icon: FileText,
    title: "Files that actually exist",
    body: "PDF, DOCX, XLSX, PPTX, CSV and ZIP are generated on the server, validated, then saved to your library.",
  },
  {
    icon: FolderLock,
    title: "Private folders",
    body: "Every file and conversation is isolated to your account with ownership checks on every request.",
  },
  {
    icon: Layers,
    title: "Ten answer modes",
    body: "Quick, step-by-step, beginner, university, practice, timed test, revision, teacher and verification modes.",
  },
  {
    icon: Languages,
    title: "Your language",
    body: "Ask in English, Hindi or any language you study in. AND AI answers in the same language.",
  },
];

const modes = ["Quick", "Step-by-step", "Beginner", "University", "Detailed", "Practice", "Test", "Revision", "Teacher", "Verify"];

export default function Landing() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen overflow-x-hidden">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5">
        <Logo />
        <nav className="hidden items-center gap-7 text-sm text-slate-400 md:flex">
          <a href="#features" className="transition hover:text-white">Features</a>
          <a href="#modes" className="transition hover:text-white">Modes</a>
          <Link to="/policies" className="transition hover:text-white">Policies</Link>
        </nav>
        <div className="flex items-center gap-2">
          {user ? (
            <Link to="/app"><Button>Open workspace</Button></Link>
          ) : (
            <>
              <Link to="/login"><Button variant="ghost">Sign in</Button></Link>
              <Link to="/signup"><Button>Get started <ArrowRight className="h-4 w-4" /></Button></Link>
            </>
          )}
        </div>
      </header>

      <section className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-8 lg:grid-cols-[1.05fr_0.95fr] lg:pt-16">
        <div className="animate-fade-up">
          <Badge tone="accent" className="mb-5 px-3 py-1">
            <Sparkles className="h-3 w-3" /> Universal study workspace
          </Badge>
          <h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-[3.6rem]">
            Learn anything.
            <br />
            Solve everything.
            <br />
            <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-cyan-300 bg-clip-text text-transparent">
              Create instantly.
            </span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-slate-400">
            Upload a whole lesson and AND AI reads every page, finds every question, solves it step by step, verifies the
            answer, then builds your notes, practice tests and downloadable study files — organised in your own folders.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to={user ? "/app" : "/signup"}>
              <Button size="lg">Start learning free <ArrowRight className="h-4 w-4" /></Button>
            </Link>
            <Link to="/login">
              <Button size="lg" variant="secondary"><Upload className="h-4 w-4" /> Upload a lesson</Button>
            </Link>
          </div>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Private by default</span>
            <span className="inline-flex items-center gap-1.5"><Sigma className="h-3.5 w-3.5 text-indigo-300" /> Symbolically verified</span>
            <span className="inline-flex items-center gap-1.5"><Zap className="h-3.5 w-3.5 text-amber-300" /> 10 answer modes</span>
          </div>
        </div>

        <div className="relative animate-fade-up">
          <div className="absolute -inset-6 rounded-[32px] bg-gradient-to-br from-indigo-500/20 via-violet-500/10 to-cyan-400/10 blur-2xl" />
          <div className="surface relative overflow-hidden p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 font-display text-xs font-bold text-white">&amp;</span>
                Lesson workspace
              </div>
              <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> Verified</Badge>
            </div>

            <div className="mt-4 rounded-xl border border-line bg-black/25 p-3">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <FileText className="h-4 w-4 text-rose-300" />
                <span className="truncate">Physics — Chapter 6, Work &amp; Energy.pdf</span>
                <span className="ml-auto text-[10px] text-slate-500">24 pages</span>
              </div>
              <div className="mt-3 space-y-1.5 text-[11px] text-slate-500">
                {["Reading · 24 pages", "Extracting exercises · 12 found", "Solving · 12 of 12", "Verifying with SymPy"].map((row) => (
                  <div key={row} className="flex items-center gap-2">
                    <CheckCircle2 className="h-3 w-3 text-emerald-400" /> {row}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-line bg-panel2/80 p-3.5">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-300">Step-by-step answer</p>
              <Markdown>{`A $2\\,\\text{kg}$ block slides from rest down a $3\\,\\text{m}$ ramp.

$$v^2 = u^2 + 2as = 0 + 2(9.8)(3)$$

**Final answer:** $v \\approx 7.67\\ \\text{m/s}$`}</Markdown>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {["Study pack.pdf", "Solutions.docx", "Practice test.xlsx"].map((file) => (
                <span key={file} className="chip"><FileText className="h-3 w-3 text-indigo-300" /> {file}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-5 py-16">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-300">One workspace</p>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white">
            Built for the work students actually repeat
          </h2>
          <p className="mt-3 text-sm leading-7 text-slate-400">
            Not a chat box with a text field. Uploads, OCR, symbolic maths, document generation and file management are
            wired to real backend operations.
          </p>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <div key={feature.title} className="surface group p-5 transition hover:border-indigo-400/30">
                <div className="mb-4 grid h-10 w-10 place-items-center rounded-xl border border-line bg-white/[0.03] text-indigo-300 transition group-hover:border-indigo-400/30 group-hover:bg-indigo-500/10">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-medium text-slate-100">{feature.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-400">{feature.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section id="modes" className="mx-auto max-w-6xl px-5 py-10">
        <div className="surface relative overflow-hidden p-6 sm:p-8">
          <div className="absolute right-0 top-0 h-40 w-40 rounded-full bg-indigo-500/10 blur-3xl" />
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-2xl font-semibold text-white">Switch how AND AI answers</h2>
              <p className="mt-1.5 text-sm text-slate-400">One question, ten ways to learn from it.</p>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Brain className="h-4 w-4 text-indigo-300" /> Specialist agents behind each mode
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {modes.map((mode) => (
              <span key={mode} className="rounded-full border border-line bg-white/[0.03] px-3.5 py-1.5 text-xs text-slate-300">
                {mode}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="relative overflow-hidden rounded-3xl border border-indigo-400/20 bg-gradient-to-br from-indigo-500/15 via-violet-500/10 to-cyan-400/10 p-8 text-center sm:p-12">
          <Wand2 className="mx-auto h-8 w-8 text-indigo-200" />
          <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-white">
            Upload once. Understand everything.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-slate-300">
            Bring a chapter, a question paper or a stack of handwritten notes. AND AI turns it into solved questions,
            revision notes and files you can actually open.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link to={user ? "/app" : "/signup"}>
              <Button size="lg">Create your workspace <ArrowRight className="h-4 w-4" /></Button>
            </Link>
            <Link to="/policies"><Button size="lg" variant="secondary">Read the policies</Button></Link>
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 border-t border-line px-5 py-8 text-xs text-slate-500 sm:flex-row">
        <Logo size={28} />
        <p>© {new Date().getFullYear()} AND AI · Learn Anything. Solve Everything. Create Instantly.</p>
        <div className="flex gap-4">
          <Link to="/policies" className="hover:text-slate-300">Policies</Link>
          <Link to="/login" className="hover:text-slate-300">Sign in</Link>
        </div>
      </footer>
    </div>
  );
}
