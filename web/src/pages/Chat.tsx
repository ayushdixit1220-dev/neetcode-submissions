import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  Settings2,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { api, ApiError, formatDate, postForm, postSSE } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useConfig } from "../lib/config";
import type { Conversation, Message } from "../lib/types";
import { Markdown } from "../components/Markdown";
import { useToast } from "../components/Toast";
import { Badge, Button, Field, Input, Modal, Select, Spinner, cn } from "../components/ui";

const suggestions = [
  { title: "Solve a problem set", prompt: "Solve these questions step by step and verify each answer:" },
  { title: "Teach me a topic", prompt: "Teach me the whole topic of integration by parts like a patient teacher, with worked examples." },
  { title: "Check my answer", prompt: "Check my answer and explain every mistake. My answer is:" },
  { title: "Build a mock test", prompt: "Create a 60-minute mock test with 20 marks on operating systems and include the answer key." },
];

export default function Chat() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const config = useConfig();
  const toast = useToast();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [convId, setConvId] = useState<string | undefined>(id);
  const [messages, setMessages] = useState<Message[]>([]);
  const [mode, setMode] = useState("step_by_step");
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<{ id: string; name: string }[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<Record<number, "up" | "down">>({});
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const autoSentRef = useRef(false);

  useEffect(() => {
    abortRef.current?.abort();
    setConvId(id);
    setError(null);
    setStreamText("");
    setStreaming(false);
    if (!id) {
      setConversation(null);
      setMessages([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    api<{ conversation: Conversation; messages: Message[] }>(`/api/conversations/${id}`)
      .then((data) => {
        setConversation(data.conversation);
        setMessages(data.messages);
        setMode(data.conversation.mode || "step_by_step");
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Could not load this conversation.");
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, streamText, loading]);

  const runStream = async ({
    message,
    regenerate = false,
  }: {
    message: string;
    regenerate?: boolean;
  }) => {
    if (streaming) return;
    const trimmed = message.trim();
    if (!trimmed && !attachments.length && !regenerate) return;
    if (config && !config.llmConfigured) {
      setError("AI answers need a model provider. Add LLM_API_KEY in the dashboard's Secrets page, then try again.");
      return;
    }

    setError(null);
    if (!regenerate) {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now(),
          role: "user",
          content: trimmed || "(attached files)",
          attachments: attachments.map((file) => ({ id: file.id, name: file.name })),
          created_at: new Date().toISOString(),
        },
      ]);
    }
    const fileIds = attachments.map((file) => file.id);
    setInput("");
    setAttachments([]);
    setStreaming(true);
    setStreamText("");

    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = "";
    let savedMessageId: number | null = null;

    try {
      await postSSE(
        "/api/chat",
        { conversationId: convId, message: trimmed, mode, fileIds, regenerate },
        (event, data) => {
          if (event === "meta") {
            if (!convId) {
              setConvId(data.conversationId);
              window.history.replaceState({}, "", `/app/chat/${data.conversationId}`);
            }
            window.dispatchEvent(new Event("andai:refresh-conversations"));
          } else if (event === "delta") {
            accumulated += data.text;
            setStreamText(accumulated);
          } else if (event === "done") {
            savedMessageId = data.messageId;
            setMessages((prev) => [
              ...prev,
              {
                id: data.messageId,
                role: "assistant",
                content: accumulated,
                created_at: data.createdAt || new Date().toISOString(),
              },
            ]);
            setStreamText("");
          } else if (event === "error") {
            setError(data.message || "The AI request failed.");
          }
        },
        controller.signal,
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof ApiError ? err.message : "The request failed. Please try again.");
      }
      if (accumulated && savedMessageId === null) {
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now() + 1,
            role: "assistant",
            content: accumulated,
            created_at: new Date().toISOString(),
          },
        ]);
      }
    } finally {
      setStreaming(false);
      setStreamText("");
      abortRef.current = null;
      window.dispatchEvent(new Event("andai:refresh-conversations"));
    }
  };

  useEffect(() => {
    const initial = (location.state as { initialMessage?: string } | null)?.initialMessage;
    if (initial && !autoSentRef.current) {
      autoSentRef.current = true;
      window.history.replaceState({}, "", id ? `/app/chat/${id}` : "/app/chat");
      runStream({ message: initial });
    }
  }, [location.state, id]);

  const regenerate = () => {
    if (streaming) return;
    setMessages((prev) => {
      const copy = [...prev];
      for (let index = copy.length - 1; index >= 0; index -= 1) {
        if (copy[index].role === "assistant") {
          copy.splice(index, 1);
          break;
        }
      }
      return copy;
    });
    runStream({ message: "", regenerate: true });
  };

  const changeMode = async (next: string) => {
    setMode(next);
    if (convId) {
      api(`/api/conversations/${convId}`, { method: "PATCH", json: { mode: next } }).catch(() => {});
    }
  };

  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    for (const file of Array.from(files).slice(0, 5)) {
      const form = new FormData();
      form.append("file", file);
      try {
        const data = await postForm<{ file: { id: string; name: string }; warnings?: string[] }>("/api/files/upload", form);
        setAttachments((prev) => [...prev, { id: data.file.id, name: data.file.name }]);
        (data.warnings || []).forEach((warning) => toast.push(warning, "info"));
      } catch (err) {
        toast.push(err instanceof ApiError ? err.message : `Could not upload ${file.name}`, "error");
      }
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  const togglePin = async () => {
    if (!conversation) return;
    try {
      const data = await api<{ conversation: Conversation }>(`/api/conversations/${conversation.id}`, {
        method: "PATCH",
        json: { pinned: !conversation.pinned },
      });
      setConversation(data.conversation);
      window.dispatchEvent(new Event("andai:refresh-conversations"));
    } catch {
      toast.push("Could not update the pin.", "error");
    }
  };

  const rename = async () => {
    if (!conversation || !renameValue.trim()) return;
    try {
      const data = await api<{ conversation: Conversation }>(`/api/conversations/${conversation.id}`, {
        method: "PATCH",
        json: { title: renameValue.trim() },
      });
      setConversation(data.conversation);
      setRenameOpen(false);
      window.dispatchEvent(new Event("andai:refresh-conversations"));
    } catch {
      toast.push("Could not rename the conversation.", "error");
    }
  };

  const removeConversation = async () => {
    if (!conversation) return;
    try {
      await api(`/api/conversations/${conversation.id}`, { method: "DELETE" });
      setDeleteOpen(false);
      window.dispatchEvent(new Event("andai:refresh-conversations"));
      navigate("/app/chat");
    } catch {
      toast.push("Could not delete the conversation.", "error");
    }
  };

  const sendFeedback = async (messageId: number, rating: "up" | "down") => {
    setFeedback((prev) => ({ ...prev, [messageId]: rating }));
    try {
      await api("/api/feedback", { method: "POST", json: { messageId, rating } });
      toast.push("Feedback saved.", "success");
    } catch {
      toast.push("Could not save feedback.", "error");
    }
  };

  const copyMessage = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      toast.push("Copied to clipboard.", "success");
    } catch {
      toast.push("Clipboard is not available.", "error");
    }
  };

  const modeLabel = config?.modes.find((item) => item.id === mode)?.label || "Step-by-Step";
  const empty = messages.length === 0 && !streamText && !loading;

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col lg:h-[calc(100vh-5rem)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-indigo-300">Conversation</p>
          <h1 className="truncate font-display text-lg font-semibold text-white">
            {conversation?.title || "New chat"}
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Badge tone="accent" className="hidden sm:inline-flex"><Sparkles className="h-3 w-3" /> {modeLabel}</Badge>
          {conversation ? (
            <>
              <button className="icon-btn" onClick={() => { setRenameValue(conversation.title); setRenameOpen(true); }} aria-label="Rename conversation">
                <Pencil className="h-4 w-4" />
              </button>
              <button className="icon-btn" onClick={togglePin} aria-label={conversation.pinned ? "Unpin" : "Pin"}>
                {conversation.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
              </button>
              <button className="icon-btn hover:text-rose-300" onClick={() => setDeleteOpen(true)} aria-label="Delete conversation">
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          ) : null}
        </div>
      </div>

      {config && !config.llmConfigured ? (
        <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-3 text-sm text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">The AI provider is not connected yet.</p>
            <p className="mt-0.5 text-amber-100/80">
              Add an <span className="font-mono">LLM_API_KEY</span> in the Base44 dashboard&apos;s Secrets page to start chatting.
              Uploads, the math engine, file generation and folders already work.
            </p>
          </div>
        </div>
      ) : null}

      <div className="surface flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <Spinner />
            </div>
          ) : empty ? (
            <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center py-6 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-400 font-display text-2xl font-bold text-white shadow-glow">
                &amp;
              </span>
              <h2 className="mt-4 font-display text-xl font-semibold text-white">
                {user ? `Hello, ${user.name.split(" ")[0]}` : "Hello"}
              </h2>
              <p className="mt-1 max-w-md text-sm text-slate-400">
                Ask a question, paste a problem, or attach a lesson. Pick a mode to change how the answer is written.
              </p>
              <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                {suggestions.map((item) => (
                  <button
                    key={item.title}
                    onClick={() => setInput(item.prompt)}
                    className="rounded-xl border border-line bg-white/[0.03] p-3 text-left transition hover:border-indigo-400/30 hover:bg-white/[0.05]"
                  >
                    <p className="text-sm font-medium text-slate-200">{item.title}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">{item.prompt}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6">
              {messages.map((message, index) => {
                if (message.role === "user") {
                  return (
                    <div key={`${message.id}-${index}`} className="flex justify-end">
                      <div className="max-w-[85%]">
                        <div className="rounded-2xl rounded-br-md border border-indigo-400/20 bg-indigo-500/15 px-4 py-2.5 text-sm leading-6 text-slate-100">
                          {message.content}
                        </div>
                        {message.attachments?.length ? (
                          <div className="mt-1.5 flex flex-wrap justify-end gap-1.5">
                            {message.attachments.map((file) => (
                              <span key={file.id} className="chip"><FileText className="h-3 w-3 text-indigo-300" /> {file.name}</span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                }
                return (
                  <div key={`${message.id}-${index}`} className="flex gap-3">
                    <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-400 font-display text-sm font-bold text-white">
                      &amp;
                    </span>
                    <div className="min-w-0 flex-1">
                      <Markdown>{message.content}</Markdown>
                      <div className="mt-2 flex items-center gap-0.5 text-slate-500">
                        <button className="icon-btn h-7 w-7" onClick={() => copyMessage(message.content)} aria-label="Copy answer">
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        {index === messages.length - 1 ? (
                          <button className="icon-btn h-7 w-7" onClick={regenerate} disabled={streaming} aria-label="Regenerate answer">
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        <button
                          className={cn("icon-btn h-7 w-7", feedback[message.id] === "up" && "text-emerald-300")}
                          onClick={() => sendFeedback(message.id, "up")}
                          aria-label="Helpful"
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          className={cn("icon-btn h-7 w-7", feedback[message.id] === "down" && "text-rose-300")}
                          onClick={() => sendFeedback(message.id, "down")}
                          aria-label="Not helpful"
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                        </button>
                        <span className="ml-2 text-[10px]">{formatDate(message.created_at)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {streaming && streamText ? (
                <div className="flex gap-3">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-400 font-display text-sm font-bold text-white">
                    &amp;
                  </span>
                  <div className="min-w-0 flex-1">
                    <Markdown>{streamText}</Markdown>
                    <span className="mt-1 inline-block h-4 w-1.5 animate-pulse-soft rounded-sm bg-indigo-300" />
                  </div>
                </div>
              ) : null}

              {streaming && !streamText ? (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> AND AI is thinking…
                </div>
              ) : null}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        <div className="border-t border-line p-3 sm:p-4">
          {error ? (
            <div className="mb-2 flex items-start gap-2 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="flex-1">{error}</span>
              <button onClick={() => setError(null)} aria-label="Dismiss"><X className="h-3.5 w-3.5" /></button>
            </div>
          ) : null}

          {attachments.length ? (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {attachments.map((file) => (
                <span key={file.id} className="chip">
                  <FileText className="h-3 w-3 text-indigo-300" /> {file.name}
                  <button onClick={() => setAttachments((prev) => prev.filter((item) => item.id !== file.id))} aria-label="Remove attachment">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}

          <div className="flex items-end gap-2">
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              multiple
              onChange={(event) => uploadFiles(event.target.files)}
              accept=".pdf,.docx,.pptx,.xlsx,.xls,.csv,.txt,.md,.json,.png,.jpg,.jpeg,.webp"
            />
            <button className="icon-btn mb-1 h-9 w-9 shrink-0" onClick={() => fileRef.current?.click()} disabled={uploading} aria-label="Attach a file">
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
            </button>
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  runStream({ message: input });
                }
              }}
              rows={1}
              placeholder="Message AND AI…  (Enter to send, Shift+Enter for a new line)"
              className="field max-h-40 min-h-[42px] flex-1 resize-none py-2.5"
              style={{ height: Math.min(160, 42 + input.split("\n").length * 20) }}
            />
            {streaming ? (
              <Button variant="secondary" className="mb-0.5 shrink-0" onClick={() => abortRef.current?.abort()}>
                <Square className="h-3.5 w-3.5" /> Stop
              </Button>
            ) : (
              <Button
                className="mb-0.5 shrink-0"
                onClick={() => runStream({ message: input })}
                disabled={(!input.trim() && !attachments.length) || uploading}
                aria-label="Send message"
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <Settings2 className="h-3.5 w-3.5" />
              <select
                value={mode}
                onChange={(event) => changeMode(event.target.value)}
                className="cursor-pointer rounded-md border border-line bg-panel px-2 py-1 text-[11px] text-slate-300 focus:outline-none"
              >
                {(config?.modes || [{ id: "step_by_step", label: "Step-by-Step", description: "" }]).map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
              <span className="hidden sm:inline">· {config?.modes.find((item) => item.id === mode)?.description}</span>
            </div>
            <p className="text-[10px] text-slate-600">Check important answers. AND AI can make mistakes.</p>
          </div>
        </div>
      </div>

      <Modal
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        title="Rename conversation"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameOpen(false)}>Cancel</Button>
            <Button onClick={rename}>Save</Button>
          </>
        }
      >
        <Field label="Title">
          <Input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={120} />
        </Field>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete this conversation?"
        description="All messages in it will be removed. This cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button variant="danger" onClick={removeConversation}><Trash2 className="h-4 w-4" /> Delete</Button>
          </>
        }
      >
        <p className="text-sm text-slate-400">{conversation?.title}</p>
      </Modal>
    </div>
  );
}
