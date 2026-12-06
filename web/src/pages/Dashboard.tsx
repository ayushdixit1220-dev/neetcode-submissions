import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Calculator,
  Clock,
  FileText,
  FolderOpen,
  MessageSquare,
  Pin,
  Sparkles,
  Upload,
} from "lucide-react";
import { api, formatDate } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Conversation, Lesson } from "../lib/types";
import { PageHeader } from "../components/Shell";
import { Badge, Button, EmptyState } from "../components/ui";

const actions = [
  {
    to: "/app/lessons",
    icon: Upload,
    title: "Complete Lesson Solver",
    body: "Upload a chapter and solve every question inside it.",
    accent: "from-indigo-500/20 to-violet-500/5",
  },
  {
    to: "/app/math",
    icon: Calculator,
    title: "Mathematics solver",
    body: "Symbolic algebra, calculus, matrices and verification.",
    accent: "from-cyan-500/15 to-indigo-500/5",
  },
  {
    to: "/app/files",
    icon: FolderOpen,
    title: "My files & folders",
    body: "Generate PDFs, DOCX, spreadsheets and archives.",
    accent: "from-emerald-500/15 to-cyan-500/5",
  },
  {
    to: "/app/chat",
    icon: MessageSquare,
    title: "Ask anything",
    body: "Ten answer modes across every subject.",
    accent: "from-amber-500/15 to-rose-500/5",
  },
];

const statusTone: Record<string, "default" | "success" | "warning" | "danger" | "accent"> = {
  completed: "success",
  processing: "accent",
  ready: "warning",
  failed: "danger",
};

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [fileCount, setFileCount] = useState(0);
  const [prompt, setPrompt] = useState("");

  useEffect(() => {
    api<{ conversations: Conversation[] }>("/api/conversations")
      .then((data) => setConversations(data.conversations))
      .catch(() => {});
    api<{ lessons: Lesson[] }>("/api/lessons")
      .then((data) => setLessons(data.lessons))
      .catch(() => {});
    api<{ files: unknown[] }>("/api/files")
      .then((data) => setFileCount(data.files.length))
      .catch(() => {});
  }, []);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = (user?.name || "there").split(" ")[0];

  const start = () => {
    if (!prompt.trim()) {
      navigate("/app/chat");
      return;
    }
    navigate("/app/chat", { state: { initialMessage: prompt.trim() } });
  };

  return (
    <div>
      <PageHeader
        eyebrow={new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        title={`${greeting}, ${firstName}`}
        description="What are we working on today?"
        actions={
          <Link to="/app/chat">
            <Button>
              <Sparkles className="h-4 w-4" /> New chat
            </Button>
          </Link>
        }
      />

      <div className="surface relative overflow-hidden p-4 sm:p-5">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-indigo-500/15 blur-3xl" />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                start();
              }
            }}
            placeholder="Ask a question, paste a problem, or describe what you want to study…"
            className="field min-h-[96px] flex-1 resize-none border-0 bg-transparent px-1 py-2 text-base focus:ring-0"
          />
          <Button className="shrink-0" onClick={start}>
            <Sparkles className="h-4 w-4" /> Ask AND AI
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2 border-t border-line pt-3">
          {[
            "Solve every exercise in my physics chapter",
            "Explain integration by parts from zero",
            "Build a 20-mark mock test on databases",
          ].map((example) => (
            <button
              key={example}
              onClick={() => navigate("/app/chat", { state: { initialMessage: example } })}
              className="rounded-full border border-line bg-white/[0.03] px-3 py-1 text-[11px] text-slate-400 transition hover:border-indigo-400/30 hover:text-slate-200"
            >
              {example}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.title}
              to={action.to}
              className={`group relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br ${action.accent} p-4 transition hover:border-indigo-400/30`}
            >
              <div className="mb-3 grid h-9 w-9 place-items-center rounded-xl border border-line bg-black/20 text-indigo-200">
                <Icon style={{ height: 18, width: 18 }} />
              </div>
              <p className="text-sm font-medium text-slate-100">{action.title}</p>
              <p className="mt-1 pr-4 text-xs leading-5 text-slate-400">{action.body}</p>
              <ArrowRight className="absolute right-4 top-4 h-3.5 w-3.5 text-slate-500 transition group-hover:text-indigo-300" />
            </Link>
          );
        })}
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="surface p-4 sm:p-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Recent conversations</h2>
            <Link to="/app/chat" className="text-[11px] text-slate-400 hover:text-indigo-300">Open chat</Link>
          </div>
          {conversations.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="h-5 w-5" />}
              title="No conversations yet"
              description="Ask your first question and it will appear here."
              action={
                <Link to="/app/chat">
                  <Button size="sm">Start a chat <ArrowRight className="h-3.5 w-3.5" /></Button>
                </Link>
              }
            />
          ) : (
            <div className="divide-y divide-line">
              {conversations.slice(0, 6).map((conversation) => (
                <Link key={conversation.id} to={`/app/chat/${conversation.id}`} className="flex items-center gap-3 py-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-white/[0.03] text-indigo-300">
                    <MessageSquare className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 truncate text-sm text-slate-200">
                      {conversation.title}
                      {conversation.pinned ? <Pin className="h-3 w-3 shrink-0 text-indigo-300" /> : null}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                      {conversation.preview || "No messages yet"}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] text-slate-500">{formatDate(conversation.updated_at)}</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="surface p-4 sm:p-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Lessons</h2>
            <Link to="/app/lessons" className="text-[11px] text-slate-400 hover:text-indigo-300">View all</Link>
          </div>
          {lessons.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-5 w-5" />}
              title="No lessons uploaded"
              description="Upload a chapter and AND AI will read every page."
              action={
                <Link to="/app/lessons">
                  <Button size="sm"><Upload className="h-3.5 w-3.5" /> Upload lesson</Button>
                </Link>
              }
            />
          ) : (
            <div className="divide-y divide-line">
              {lessons.slice(0, 6).map((lesson) => (
                <Link key={lesson.id} to={`/app/lessons/${lesson.id}`} className="flex items-center gap-3 py-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-white/[0.03] text-indigo-300">
                    <FileText className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-slate-200">{lesson.title}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Clock className="h-3 w-3" /> {formatDate(lesson.createdAt)}
                      {lesson.questionsFound ? <span>· {lesson.questionsFound} questions</span> : null}
                    </span>
                  </span>
                  <Badge tone={statusTone[lesson.status] || "default"}>{lesson.status}</Badge>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {[
          { label: "Conversations", value: conversations.length, icon: MessageSquare },
          { label: "Lessons", value: lessons.length, icon: BookOpen },
          { label: "Files in library", value: fileCount, icon: FileText },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="surface flex items-center gap-3 p-4">
              <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-white/[0.03] text-indigo-300">
                <Icon className="h-4 w-4" />
              </span>
              <div>
                <p className="font-display text-xl font-semibold text-white">{stat.value}</p>
                <p className="text-[11px] uppercase tracking-wider text-slate-500">{stat.label}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
