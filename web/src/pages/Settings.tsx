import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  Save,
  ShieldCheck,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { api, ApiError, formatDate } from "../lib/api";
import { useAuth } from "../lib/auth";
import { PageHeader } from "../components/Shell";
import { Badge, Button, Card, Field, Input, Modal, Select, Textarea, Toggle } from "../components/ui";
import { useToast } from "../components/Toast";

const languages = [
  ["auto", "Match my message"],
  ["English", "English"],
  ["Hindi", "हिन्दी (Hindi)"],
  ["Bengali", "বাংলা (Bengali)"],
  ["Tamil", "தமிழ் (Tamil)"],
  ["Telugu", "తెలుగు (Telugu)"],
  ["Marathi", "मराठी (Marathi)"],
  ["Spanish", "Español"],
  ["French", "Français"],
  ["Arabic", "العربية"],
];

const levels = ["", "School", "High school", "Undergraduate", "Postgraduate", "Competitive exam", "Self-learner"];

export default function SettingsPage() {
  const { user, setUser, refresh, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [name, setName] = useState(user?.name || "");
  const [prefs, setPrefs] = useState({
    memoryEnabled: user?.prefs?.memoryEnabled ?? true,
    language: user?.prefs?.language || "auto",
    studyLevel: user?.prefs?.studyLevel || "",
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [savingPassword, setSavingPassword] = useState(false);

  const [owner, setOwner] = useState({ salonAddress: "", policies: "" });
  const [audit, setAudit] = useState<{ id: number; action: string; target: string | null; created_at: string }[]>([]);
  const [savingOwner, setSavingOwner] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (user?.role !== "owner") return;
    api<{ settings: { salonAddress: string; policies: string } }>("/api/owner/settings")
      .then((data) => setOwner(data.settings))
      .catch(() => {});
    api<{ entries: { id: number; action: string; target: string | null; created_at: string }[] }>("/api/owner/audit")
      .then((data) => setAudit(data.entries))
      .catch(() => {});
  }, [user?.role]);

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      const data = await api<{ user: typeof user }>("/api/auth/profile", {
        method: "PATCH",
        json: { name, prefs },
      });
      setUser(data.user);
      toast.push("Profile updated.", "success");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not save the profile.", "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const resend = async () => {
    try {
      await api("/api/auth/resend-verification", { method: "POST" });
      toast.push("Verification email sent. Check your inbox (or the server log in development).", "success");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not send the email.", "error");
    }
  };

  const changePassword = async () => {
    if (passwords.newPassword !== passwords.confirm) {
      toast.push("The new passwords do not match.", "error");
      return;
    }
    setSavingPassword(true);
    try {
      await api("/api/auth/change-password", {
        method: "POST",
        json: { currentPassword: passwords.currentPassword, newPassword: passwords.newPassword },
      });
      setPasswords({ currentPassword: "", newPassword: "", confirm: "" });
      toast.push("Password changed.", "success");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not change the password.", "error");
    } finally {
      setSavingPassword(false);
    }
  };

  const saveOwner = async () => {
    setSavingOwner(true);
    try {
      const data = await api<{ settings: { salonAddress: string; policies: string } }>("/api/owner/settings", {
        method: "PUT",
        json: owner,
      });
      setOwner(data.settings);
      toast.push("Private details saved. They are never shown publicly.", "success");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not save the details.", "error");
    } finally {
      setSavingOwner(false);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      await api("/api/auth/account", { method: "DELETE", json: { password: deletePassword } });
      await logout();
      navigate("/");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not delete the account.", "error");
    } finally {
      setDeleting(false);
    }
  };

  if (!user) {
    return <div className="flex justify-center py-20"><Loader2 className="h-5 w-5 animate-spin text-slate-500" /></div>;
  }

  return (
    <div>
      <PageHeader eyebrow="Account" title="Settings" description="Your profile, learning preferences, security and private business details." />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <UserIcon className="h-4 w-4 text-indigo-300" />
            <h2 className="text-sm font-semibold text-slate-100">Profile</h2>
          </div>
          <div className="space-y-3">
            <Field label="Full name">
              <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
            </Field>
            <Field label="Email">
              <div className="flex items-center gap-2">
                <Input value={user.email} disabled />
                {user.emailVerified ? (
                  <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> Verified</Badge>
                ) : (
                  <Badge tone="warning">Unverified</Badge>
                )}
              </div>
            </Field>
            {!user.emailVerified ? (
              <button onClick={resend} className="text-xs text-indigo-300 hover:text-indigo-200">Resend verification email</button>
            ) : null}
            <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-slate-500">
              <span>Account created {formatDate(user.createdAt)}</span>
              <Badge tone={user.role === "owner" ? "accent" : "default"}>{user.role === "owner" ? "Owner" : "Student"}</Badge>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-indigo-300" />
            <h2 className="text-sm font-semibold text-slate-100">Learning preferences</h2>
          </div>
          <div className="space-y-4">
            <Toggle
              checked={prefs.memoryEnabled}
              onChange={(next) => setPrefs({ ...prefs, memoryEnabled: next })}
              label="Remember learning context"
              description="Lets AND AI use your saved study level and language. Conversation content stays inside your account."
            />
            <Field label="Answer language">
              <Select value={prefs.language} onChange={(event) => setPrefs({ ...prefs, language: event.target.value })}>
                {languages.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Study level">
              <Select value={prefs.studyLevel} onChange={(event) => setPrefs({ ...prefs, studyLevel: event.target.value })}>
                {levels.map((level) => (
                  <option key={level || "none"} value={level}>{level || "Not specified"}</option>
                ))}
              </Select>
            </Field>
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-indigo-300" />
            <h2 className="text-sm font-semibold text-slate-100">Change password</h2>
          </div>
          <div className="space-y-3">
            <Field label="Current password">
              <Input type="password" value={passwords.currentPassword} onChange={(event) => setPasswords({ ...passwords, currentPassword: event.target.value })} autoComplete="current-password" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="New password">
                <Input type="password" value={passwords.newPassword} onChange={(event) => setPasswords({ ...passwords, newPassword: event.target.value })} autoComplete="new-password" />
              </Field>
              <Field label="Confirm new password">
                <Input type="password" value={passwords.confirm} onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })} autoComplete="new-password" />
              </Field>
            </div>
            <Button onClick={changePassword} loading={savingPassword} disabled={!passwords.currentPassword || passwords.newPassword.length < 8}>
              <Lock className="h-4 w-4" /> Update password
            </Button>
          </div>
        </Card>

        <Card className="border-rose-400/20 p-5">
          <div className="mb-2 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-300" />
            <h2 className="text-sm font-semibold text-slate-100">Danger zone</h2>
          </div>
          <p className="text-xs leading-5 text-slate-400">
            Deleting your account removes your conversations, lessons, files and folders permanently. This cannot be undone.
          </p>
          <Button variant="danger" className="mt-4" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="h-4 w-4" /> Delete my account
          </Button>
        </Card>
      </div>

      {user.role === "owner" ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <Card className="p-5">
            <div className="mb-1 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-indigo-300" />
              <h2 className="text-sm font-semibold text-slate-100">Private business details</h2>
              <Badge tone="accent">Owner only</Badge>
            </div>
            <p className="mb-4 text-xs leading-5 text-slate-500">
              This address is stored privately and is never returned by any public page or API. It is only shared with a
              student after a confirmed, paid booking.
            </p>
            <div className="space-y-3">
              <Field label="Private address">
                <Textarea rows={3} value={owner.salonAddress} onChange={(event) => setOwner({ ...owner, salonAddress: event.target.value })} placeholder="Only visible to you and shared after a paid booking" />
              </Field>
              <Field label="Policies shown to students">
                <Textarea rows={5} value={owner.policies} onChange={(event) => setOwner({ ...owner, policies: event.target.value })} placeholder="Opening days, cancellation window, materials required…" />
              </Field>
              <Button onClick={saveOwner} loading={savingOwner}><Save className="h-4 w-4" /> Save private details</Button>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="mb-1 text-sm font-semibold text-slate-100">Recent sensitive activity</h2>
            <p className="mb-3 text-xs text-slate-500">Audit trail for file operations and settings changes.</p>
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {audit.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No activity recorded yet.</p>
              ) : (
                audit.slice(0, 40).map((entry) => (
                  <div key={entry.id} className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-[11px] text-slate-400 hover:bg-white/[0.03]">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400/60" />
                    <span className="flex-1">
                      <span className="font-mono text-slate-300">{entry.action}</span>
                      {entry.target ? <span className="ml-1 text-slate-500">{entry.target.slice(0, 8)}…</span> : null}
                    </span>
                    <span className="shrink-0 text-slate-600">{formatDate(entry.created_at)}</span>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      ) : null}

      <div className="mt-5 flex justify-end">
        <Button onClick={saveProfile} loading={savingProfile}><Save className="h-4 w-4" /> Save changes</Button>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete your account?"
        description="This permanently removes every conversation, lesson and file. This cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button variant="danger" onClick={deleteAccount} loading={deleting}><Trash2 className="h-4 w-4" /> Delete account</Button>
          </>
        }
      >
        <Field label="Confirm with your password">
          <Input type="password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} autoComplete="current-password" />
        </Field>
      </Modal>
    </div>
  );
}
