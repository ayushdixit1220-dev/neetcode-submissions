import { useEffect, useRef, useState } from "react";
import {
  Archive,
  Copy,
  Download,
  Eye,
  File,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Loader2,
  Pencil,
  Search,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import { api, ApiError, downloadUrl, formatBytes, formatDate, postForm } from "../lib/api";
import type { FileItem, Folder as FolderType } from "../lib/types";
import { PageHeader } from "../components/Shell";
import { Badge, Button, EmptyState, Field, Input, Modal, Select, Textarea, cn } from "../components/ui";
import { useToast } from "../components/Toast";

const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function iconFor(file: FileItem) {
  const mime = file.mime || "";
  if (mime.includes("pdf")) return <FileText className="h-4 w-4 text-rose-300" />;
  if (mime.startsWith("image/")) return <FileText className="h-4 w-4 text-cyan-300" />;
  if (mime.includes("sheet") || mime.includes("csv")) return <FileSpreadsheet className="h-4 w-4 text-emerald-300" />;
  if (mime.includes("presentation")) return <FileText className="h-4 w-4 text-amber-300" />;
  if (mime.includes("zip")) return <FileArchive className="h-4 w-4 text-violet-300" />;
  return <File className="h-4 w-4 text-slate-400" />;
}

function buildTree(folders: FolderType[]) {
  const map = new Map(folders.map((folder) => [folder.id, folder]));
  return folders
    .map((folder) => {
      const parts: string[] = [];
      let cursor: FolderType | undefined = folder;
      const seen = new Set<string>();
      while (cursor && !seen.has(cursor.id)) {
        seen.add(cursor.id);
        parts.unshift(cursor.name);
        cursor = cursor.parent_id ? map.get(cursor.parent_id) : undefined;
      }
      return { folder, depth: parts.length - 1, path: parts.join(" / ") };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

function TextPreview({ file, onClose }: { file: FileItem | null; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    setText(null);
    api<{ file: { text: string } }>(`/api/files/${file.id}`)
      .then((data) => setText(data.file.text || "(No readable text was extracted from this file.)"))
      .catch(() => setText("(Preview is not available for this file.)"));
  }, [file]);

  return (
    <Modal open={Boolean(file)} onClose={onClose} title={file?.name} size="lg">
      {file ? (
        <div>
          <div className="mb-3 flex items-center gap-2">
            <Badge>{file.kind}</Badge>
            <span className="text-xs text-slate-500">{formatBytes(file.size)} · {formatDate(file.createdAt)}</span>
            <a href={downloadUrl(file.id)} className="ml-auto">
              <Button size="sm" variant="secondary"><Download className="h-3.5 w-3.5" /> Download</Button>
            </a>
          </div>
          {text === null ? (
            <div className="flex items-center justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-slate-500" /></div>
          ) : (
            <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-black/25 p-4 text-xs leading-6 text-slate-300">{text}</pre>
          )}
        </div>
      ) : null}
    </Modal>
  );
}

export default function Files() {
  const toast = useToast();
  const [folders, setFolders] = useState<FolderType[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [folderId, setFolderId] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [renameTarget, setRenameTarget] = useState<FileItem | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [moveTarget, setMoveTarget] = useState<FileItem | null>(null);
  const [moveFolder, setMoveFolder] = useState("root");
  const [deleteTarget, setDeleteTarget] = useState<FileItem | null>(null);
  const [textFile, setTextFile] = useState<FileItem | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [gen, setGen] = useState({ format: "pdf", title: "", content: "" });
  const [generating, setGenerating] = useState(false);

  const fileInput = useRef<HTMLInputElement>(null);
  const tree = buildTree(folders);
  const currentFolder = folders.find((folder) => folder.id === folderId);
  const currentName = folderId === "all" ? "All files" : folderId === "root" ? "Unfiled" : currentFolder?.name || "Folder";

  const loadFolders = () =>
    api<{ folders: FolderType[] }>("/api/folders")
      .then((data) => setFolders(data.folders))
      .catch(() => {});

  const loadFiles = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (folderId !== "all") params.set("folderId", folderId);
    if (search.trim()) params.set("q", search.trim());
    api<{ files: FileItem[] }>(`/api/files?${params.toString()}`)
      .then((data) => setFiles(data.files))
      .catch(() => toast.push("Could not load your files.", "error"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadFolders();
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadFiles, search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [folderId, search]);

  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    for (const file of Array.from(list)) {
      const form = new FormData();
      form.append("file", file);
      if (isUuid(folderId)) form.append("folderId", folderId);
      try {
        const data = await postForm<{ warnings?: string[] }>("/api/files/upload", form);
        (data.warnings || []).forEach((warning) => toast.push(warning, "info"));
      } catch (err) {
        toast.push(err instanceof ApiError ? err.message : `Could not upload ${file.name}`, "error");
      }
    }
    setUploading(false);
    if (fileInput.current) fileInput.current.value = "";
    loadFiles();
    loadFolders();
  };

  const createFolder = async () => {
    if (!folderName.trim()) return;
    try {
      await api("/api/folders", {
        method: "POST",
        json: { name: folderName.trim(), parentId: isUuid(folderId) ? folderId : null },
      });
      setFolderName("");
      setNewFolderOpen(false);
      toast.push("Folder created.", "success");
      loadFolders();
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not create the folder.", "error");
    }
  };

  const rename = async () => {
    if (!renameTarget || !renameValue.trim()) return;
    try {
      await api(`/api/files/${renameTarget.id}`, { method: "PATCH", json: { name: renameValue.trim() } });
      setRenameTarget(null);
      loadFiles();
      toast.push("File renamed.", "success");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not rename the file.", "error");
    }
  };

  const move = async () => {
    if (!moveTarget) return;
    try {
      await api(`/api/files/${moveTarget.id}`, {
        method: "PATCH",
        json: { folderId: moveFolder === "root" ? null : moveFolder },
      });
      setMoveTarget(null);
      loadFiles();
      loadFolders();
      toast.push("File moved.", "success");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not move the file.", "error");
    }
  };

  const copy = async (file: FileItem) => {
    try {
      await api(`/api/files/${file.id}/copy`, { method: "POST", json: { folderId: file.folderId || null } });
      loadFiles();
      loadFolders();
      toast.push("File copied.", "success");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not copy the file.", "error");
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    try {
      await api(`/api/files/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      loadFiles();
      loadFolders();
      toast.push("File deleted.", "success");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not delete the file.", "error");
    }
  };

  const zipFolder = async () => {
    if (!isUuid(folderId)) return;
    try {
      const data = await api<{ file: FileItem }>("/api/files/zip", {
        method: "POST",
        json: { folderId, name: currentFolder?.name || "AND-AI-archive" },
      });
      loadFiles();
      toast.push("ZIP created in your library.", "success");
      window.open(downloadUrl(data.file.id), "_blank");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not create the archive.", "error");
    }
  };

  const removeFolder = async () => {
    if (!isUuid(folderId)) return;
    if (!window.confirm("Delete this folder? Files inside it will be moved to Unfiled.")) return;
    try {
      const data = await api<{ movedFilesToRoot: number }>(`/api/folders/${folderId}?recursive=1`, { method: "DELETE" });
      setFolderId("all");
      loadFolders();
      loadFiles();
      toast.push(`Folder deleted. ${data.movedFilesToRoot} file(s) moved to Unfiled.`, "success");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not delete the folder.", "error");
    }
  };

  const generate = async () => {
    if (!gen.title.trim() || !gen.content.trim()) {
      toast.push("Add a title and some content first.", "info");
      return;
    }
    setGenerating(true);
    try {
      const data = await api<{ file: FileItem }>("/api/generate", {
        method: "POST",
        json: {
          format: gen.format,
          title: gen.title.trim(),
          content: gen.content,
          folderId: isUuid(folderId) ? folderId : null,
        },
      });
      setGenerateOpen(false);
      setGen({ format: "pdf", title: "", content: "" });
      loadFiles();
      toast.push(`${data.file.name} generated.`, "success");
      window.open(downloadUrl(data.file.id), "_blank");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not generate the file.", "error");
    } finally {
      setGenerating(false);
    }
  };

  const openPreview = (file: FileItem) => {
    if (/^(application\/pdf|image\/)/.test(file.mime || "")) {
      window.open(`/api/files/${file.id}/preview`, "_blank");
    } else {
      setTextFile(file);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Library"
        title="My files & folders"
        description="Everything you upload or generate lives here, private to your account."
        actions={
          <>
            <Button variant="secondary" onClick={() => setGenerateOpen(true)}><Wand2 className="h-4 w-4" /> Generate document</Button>
            <Button onClick={() => fileInput.current?.click()} loading={uploading}>
              <Upload className="h-4 w-4" /> Upload
            </Button>
          </>
        }
      />

      <input
        ref={fileInput}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => upload(event.target.files)}
        accept=".pdf,.docx,.pptx,.xlsx,.xls,.csv,.txt,.md,.json,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff"
      />

      <div className="grid gap-4 lg:grid-cols-[250px_1fr]">
        <aside className="surface h-fit p-3">
          <button
            onClick={() => setFolderId("all")}
            className={cn(
              "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition",
              folderId === "all" ? "bg-white/[0.07] text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200",
            )}
          >
            <Archive className="h-4 w-4" /> All files
          </button>
          <button
            onClick={() => setFolderId("root")}
            className={cn(
              "mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition",
              folderId === "root" ? "bg-white/[0.07] text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200",
            )}
          >
            <FolderOpen className="h-4 w-4" /> Unfiled
          </button>

          <div className="my-3 h-px bg-line" />
          <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Folders</p>
          <div className="space-y-0.5">
            {tree.length === 0 ? (
              <p className="px-2 py-2 text-[11px] leading-5 text-slate-500">No folders yet.</p>
            ) : (
              tree.map(({ folder, depth, path }) => (
                <button
                  key={folder.id}
                  title={path}
                  onClick={() => setFolderId(folder.id)}
                  style={{ paddingLeft: 10 + depth * 14 }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg py-1.5 pr-2 text-left text-xs transition",
                    folderId === folder.id ? "bg-white/[0.07] text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200",
                  )}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{folder.name}</span>
                  {folder.file_count ? <span className="ml-auto shrink-0 text-[10px] text-slate-500">{folder.file_count}</span> : null}
                </button>
              ))
            )}
          </div>
          <button
            onClick={() => setNewFolderOpen(true)}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line py-2 text-xs text-slate-400 transition hover:border-indigo-400/40 hover:text-slate-200"
          >
            <FolderPlus className="h-3.5 w-3.5" /> New folder
          </button>
        </aside>

        <section className="surface overflow-hidden">
          <div className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search files…" className="field py-2 pl-9" />
            </div>
            <span className="text-xs text-slate-500">{currentName}</span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20 text-slate-500"><Loader2 className="h-5 w-5 animate-spin" /></div>
          ) : files.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<FolderOpen className="h-5 w-5" />}
                title={search ? "No files match that search" : "Nothing here yet"}
                description={search ? "Try a different name." : "Upload a document or generate a PDF, DOCX, spreadsheet or archive."}
              />
            </div>
          ) : (
            <div className="divide-y divide-line">
              {files.map((file) => (
                <div key={file.id} className="flex items-center gap-3 px-3 py-2.5 transition hover:bg-white/[0.02] sm:px-4">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-white/[0.03]">
                    {iconFor(file)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <button onClick={() => openPreview(file)} className="block max-w-full truncate text-left text-sm text-slate-200 hover:text-white">
                      {file.name}
                    </button>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {file.kind} · {formatBytes(file.size)} · {formatDate(file.createdAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center">
                    <button className="icon-btn" onClick={() => openPreview(file)} aria-label="Preview"><Eye className="h-3.5 w-3.5" /></button>
                    <a href={downloadUrl(file.id)} className="icon-btn" aria-label="Download"><Download className="h-3.5 w-3.5" /></a>
                    <button
                      className="icon-btn hidden sm:inline-flex"
                      onClick={() => { setRenameTarget(file); setRenameValue(file.name); }}
                      aria-label="Rename"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      className="icon-btn hidden sm:inline-flex"
                      onClick={() => { setMoveTarget(file); setMoveFolder(file.folderId || "root"); }}
                      aria-label="Move"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                    <button className="icon-btn hidden sm:inline-flex" onClick={() => copy(file)} aria-label="Copy">
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button className="icon-btn hover:text-rose-300" onClick={() => setDeleteTarget(file)} aria-label="Delete">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2.5 text-[11px] text-slate-500">
            <span>{files.length} item{files.length === 1 ? "" : "s"} · {currentName}</span>
            {isUuid(folderId) ? (
              <div className="flex gap-2">
                <button onClick={zipFolder} className="inline-flex items-center gap-1 hover:text-slate-200"><FileArchive className="h-3.5 w-3.5" /> ZIP folder</button>
                <button onClick={removeFolder} className="inline-flex items-center gap-1 text-rose-300/80 hover:text-rose-200"><Trash2 className="h-3.5 w-3.5" /> Delete folder</button>
              </div>
            ) : null}
          </div>
        </section>
      </div>

      <Modal
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        title="New folder"
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewFolderOpen(false)}>Cancel</Button>
            <Button onClick={createFolder}>Create</Button>
          </>
        }
      >
        <Field label="Folder name">
          <Input value={folderName} onChange={(event) => setFolderName(event.target.value)} placeholder="Mathematics" maxLength={120} autoFocus />
        </Field>
      </Modal>

      <Modal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename file"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameTarget(null)}>Cancel</Button>
            <Button onClick={rename}>Save</Button>
          </>
        }
      >
        <Field label="File name">
          <Input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={120} />
        </Field>
      </Modal>

      <Modal
        open={Boolean(moveTarget)}
        onClose={() => setMoveTarget(null)}
        title="Move file"
        footer={
          <>
            <Button variant="ghost" onClick={() => setMoveTarget(null)}>Cancel</Button>
            <Button onClick={move}>Move</Button>
          </>
        }
      >
        <Field label="Destination folder">
          <Select value={moveFolder} onChange={(event) => setMoveFolder(event.target.value)}>
            <option value="root">Unfiled (root)</option>
            {tree.map(({ folder, path }) => (
              <option key={folder.id} value={folder.id}>{path}</option>
            ))}
          </Select>
        </Field>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete this file?"
        description="This permanently removes the file from your library. It cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={remove}><Trash2 className="h-4 w-4" /> Delete file</Button>
          </>
        }
      >
        <p className="truncate text-sm text-slate-300">{deleteTarget?.name}</p>
      </Modal>

      <Modal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        title="Generate a document"
        description="The file is built on the server, validated, then saved to your library."
        footer={
          <>
            <Button variant="ghost" onClick={() => setGenerateOpen(false)}>Cancel</Button>
            <Button onClick={generate} loading={generating}><Wand2 className="h-4 w-4" /> Generate file</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
            <Field label="Format">
              <Select value={gen.format} onChange={(event) => setGen({ ...gen, format: event.target.value })}>
                <option value="pdf">PDF</option>
                <option value="docx">Word (.docx)</option>
                <option value="xlsx">Excel (.xlsx)</option>
                <option value="pptx">PowerPoint (.pptx)</option>
                <option value="csv">CSV</option>
                <option value="txt">Text</option>
                <option value="md">Markdown</option>
              </Select>
            </Field>
            <Field label="Title">
              <Input value={gen.title} onChange={(event) => setGen({ ...gen, title: event.target.value })} placeholder="Chapter 6 — Work and Energy" maxLength={160} />
            </Field>
          </div>
          <Field label="Content (Markdown supported)">
            <Textarea rows={10} value={gen.content} onChange={(event) => setGen({ ...gen, content: event.target.value })} placeholder={"# Heading\n\nYour notes, tables, lists and equations…"} />
          </Field>
        </div>
      </Modal>

      <TextPreview file={textFile} onClose={() => setTextFile(null)} />
    </div>
  );
}
