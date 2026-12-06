import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BookOpen,
  Calculator,
  ChevronRight,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  Pin,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { api, formatDate } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Conversation } from "../lib/types";
import { Logo } from "../components/Logo";
import { Button, cn } from "../components/ui";
import { useConfig } from "../lib/config";

const nav = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/app/chat", label: "New chat", icon: MessageSquarePlus },
  { to: "/app/lessons", label: "Lessons", icon: BookOpen },
  { to: "/app/math", label: "Math solver", icon: Calculator },
  { to: "/app/files", label: "My files", icon: FolderOpen },
];

function NavItem({ item, onNavigate }: { item: (typeof nav)[number]; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          "group flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition",
          isActive
            ? "bg-white/[0.07] text-white shadow-[inset_0_0_0_1px_rgba(148,163,184,0.14)]"
            : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100",
        )
      }
    >
      <Icon className="h-4 w-4" />
      <span className="flex-1">{item.label}</span>
      <ChevronRight className="h-3.5 w-3.5 opacity-0 transition group-hover:opacity-60" />
    </NavLink>
  );
}

export default function Shell() {
  const { user, logout } = useAuth();
  const config = useConfig();
  const navigate = useNavigate();
  const location = useLocation();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [drawer, setDrawer] = useState(false);

  const loadConversations = () => {
    api<{ conversations: Conversation[] }>("/api/conversations")
      .then((data) => setConversations(data.conversations))
      .catch(() => {});
  };

  useEffect(() => {
    loadConversations();
  }, [location.pathname]);

  useEffect(() => {
    const handler = () => loadConversations();
    window.addEventListener("andai:refresh-conversations", handler);
    return () => window.removeEventListener("andai:refresh-conversations", handler);
  }, []);

  useEffect(() => {
    setDrawer(false);
  }, [location.pathname]);

  const initials = (user?.name || "A")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 pt-5">
        <Logo to="/app" />
        <button className="icon-btn lg:hidden" onClick={() => setDrawer(false)} aria-label="Close menu">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-4 pt-5">
        <Button className="w-full justify-start" onClick={() => navigate("/app/chat")}>
          <MessageSquarePlus className="h-4 w-4" />
          New chat
        </Button>
      </div>

      <nav className="mt-4 space-y-0.5 px-3">
        {nav.map((item) => (
          <NavItem key={item.to} item={item} onNavigate={() => setDrawer(false)} />
        ))}
      </nav>

      <div className="mt-6 flex min-h-0 flex-1 flex-col px-3">
        <p className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Recent</p>
        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pb-2">
          {conversations.length === 0 ? (
            <p className="px-2 py-3 text-xs leading-5 text-slate-500">Your conversations will appear here.</p>
          ) : (
            conversations.slice(0, 12).map((conversation) => (
              <NavLink
                key={conversation.id}
                to={`/app/chat/${conversation.id}`}
                onClick={() => setDrawer(false)}
                className={({ isActive }) =>
                  cn(
                    "flex items-start gap-2 rounded-lg px-2.5 py-2 text-xs transition",
                    isActive ? "bg-white/[0.07] text-slate-100" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200",
                  )
                }
              >
                <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{conversation.title}</span>
                  <span className="mt-0.5 block text-[10px] text-slate-500">{formatDate(conversation.updated_at)}</span>
                </span>
                {conversation.pinned ? <Pin className="mt-0.5 h-3 w-3 shrink-0 text-indigo-300" /> : null}
              </NavLink>
            ))
          )}
        </div>
      </div>

      <div className="border-t border-line p-3">
        <div className="mb-2 flex items-center gap-1.5 px-2 text-[10px] text-slate-500">
          <span className={cn("h-1.5 w-1.5 rounded-full", config?.llmConfigured ? "bg-emerald-400" : "bg-amber-400")} />
          {config?.llmConfigured ? "AI provider connected" : "AI provider not configured"}
        </div>
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500/80 to-cyan-400/70 text-xs font-semibold text-white">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-200">{user?.name}</p>
            <p className="truncate text-[11px] text-slate-500">{user?.role === "owner" ? "Owner account" : "Student account"}</p>
          </div>
          <NavLink to="/app/settings" className="icon-btn" aria-label="Settings">
            <Settings className="h-4 w-4" />
          </NavLink>
          <button className="icon-btn" onClick={async () => { await logout(); navigate("/"); }} aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[272px] border-r border-line bg-panel/60 backdrop-blur-xl lg:block">
        {sidebar}
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-ink/80 px-4 backdrop-blur-xl lg:hidden">
        <Logo to="/app" size={30} />
        <button className="icon-btn" onClick={() => setDrawer(true)} aria-label="Open menu">
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {drawer ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-[290px] border-r border-line bg-panel shadow-2xl">{sidebar}</div>
        </div>
      ) : null}

      <main className="lg:pl-[272px]">
        <div className="mx-auto min-h-[calc(100vh-3.5rem)] max-w-[1400px] px-4 pb-10 pt-5 sm:px-6 lg:px-8 lg:pt-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? (
          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-indigo-300">
            <Sparkles className="h-3 w-3" />
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-sm text-slate-400">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
