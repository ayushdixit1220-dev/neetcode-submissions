import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useConfig } from "../lib/config";
import type { User } from "../lib/types";
import { Logo } from "../components/Logo";
import { Badge, Button, Field, Input } from "../components/ui";
import { useToast } from "../components/Toast";

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-line bg-panel/40 p-10 lg:flex">
        <div className="absolute -left-20 top-1/4 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="absolute -right-10 bottom-10 h-64 w-64 rounded-full bg-cyan-400/10 blur-3xl" />
        <Logo />
        <div className="relative max-w-md">
          <Badge tone="accent" className="mb-4"><Sparkles className="h-3 w-3" /> Learn · Solve · Create</Badge>
          <h2 className="font-display text-4xl font-semibold leading-tight tracking-tight text-white">
            Your entire study workflow, in one private workspace.
          </h2>
          <p className="mt-4 text-sm leading-7 text-slate-400">
            Upload a full chapter, solve every question, generate the files you need, and keep everything organised in
            folders only you can open.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-slate-300">
            {[
              "Complete lesson understanding, not just the first page",
              "Symbolic mathematics with independent verification",
              "PDF, DOCX, XLSX, PPTX and ZIP generated for real",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-500">© {new Date().getFullYear()} AND AI</p>
      </div>

      <div className="flex flex-col px-5 py-8 sm:px-10">
        <div className="mb-10 flex items-center justify-between lg:hidden">
          <Logo />
          <Link to="/" className="text-xs text-slate-400 hover:text-white">Home</Link>
        </div>
        <div className="m-auto w-full max-w-sm animate-fade-up">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-400">{subtitle}</p>
          <div className="mt-7">{children}</div>
          {footer ? <div className="mt-6 text-center text-sm text-slate-400">{footer}</div> : null}
        </div>
      </div>
    </div>
  );
}

function GoogleButton() {
  const config = useConfig();
  const toast = useToast();
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const popupRef = useRef<Window | null>(null);
  const [waiting, setWaiting] = useState(false);
  const configured = config?.googleConfigured;

  // Google refuses to render its consent screen inside an iframe, and the app
  // runs inside the preview iframe. The flow therefore opens in a popup and the
  // session is picked up here once the callback has set the cookie.
  useEffect(() => {
    if (!waiting) return;
    let cancelled = false;
    const started = Date.now();
    const timer = window.setInterval(async () => {
      if (cancelled) return;
      try {
        const data = await api<{ user: User }>("/api/auth/me");
        if (cancelled) return;
        window.clearInterval(timer);
        setUser(data.user);
        setWaiting(false);
        popupRef.current?.close();
        navigate("/app");
      } catch {
        const expired = Date.now() - started > 3 * 60 * 1000;
        const closed = popupRef.current?.closed ?? false;
        if (expired || closed) {
          window.clearInterval(timer);
          setWaiting(false);
          if (!expired) toast.push("Google sign-in was not completed. Please try again.", "info");
        }
      }
    }, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [waiting, navigate, setUser, toast]);

  const start = () => {
    if (!configured) {
      toast.push("Google sign-in needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Secrets.", "info");
      return;
    }
    const width = 480;
    const height = 640;
    const left = Math.max(0, window.screenX + (window.outerWidth - width) / 2);
    const top = Math.max(0, window.screenY + (window.outerHeight - height) / 2);
    const popup = window.open(
      "/api/auth/google/start?popup=1",
      "and-ai-google-oauth",
      `width=${width},height=${height},left=${left},top=${top}`,
    );
    if (!popup) {
      // Navigating this frame to Google would be refused, so ask for pop-ups.
      toast.push("Allow pop-ups for this site, then try Google sign-in again.", "info");
      return;
    }
    popupRef.current = popup;
    popup.focus();
    setWaiting(true);
  };

  return (
    <div>
      <Button type="button" variant="secondary" className="w-full" onClick={start} loading={waiting}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
          <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c5.6 0 9.3-3.9 9.3-9.4 0-.6-.1-1.1-.2-1.6H12z" />
        </svg>
        {waiting ? "Waiting for Google…" : "Continue with Google"}
      </Button>
      {configured === false ? (
        <p className="mt-2 text-center text-[11px] text-slate-500">Google OAuth is not configured on this server yet.</p>
      ) : null}
    </div>
  );
}

function Divider() {
  return (
    <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-slate-600">
      <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
    </div>
  );
}

function AuthError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-3 text-sm text-rose-100">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function Login() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error") ? "Google sign-in could not be completed. Please try again or use your password." : null);
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await api<{ user: User }>("/api/auth/login", { method: "POST", json: { email, password } });
      setUser(data.user);
      navigate("/app");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not sign in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to continue your lessons and files."
      footer={<span>New to AND AI? <Link to="/signup" className="font-medium text-indigo-300 hover:text-indigo-200">Create an account</Link></span>}
    >
      <GoogleButton />
      <Divider />
      <AuthError message={error} />
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required />
        </Field>
        <Field label="Password">
          <div className="relative">
            <Input
              type={show ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Your password"
              autoComplete="current-password"
              required
            />
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-300" onClick={() => setShow(!show)} aria-label="Toggle password">
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-xs text-slate-400 hover:text-indigo-300">Forgot password?</Link>
        </div>
        <Button type="submit" className="w-full" loading={loading}>Sign in <ArrowRight className="h-4 w-4" /></Button>
      </form>
    </AuthLayout>
  );
}

export function Signup() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const passwordOk = form.password.length >= 8 && /[A-Za-z]/.test(form.password) && /[0-9]/.test(form.password);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!passwordOk) {
      setError("Use at least 8 characters with both letters and numbers.");
      return;
    }
    setLoading(true);
    try {
      const data = await api<{ user: User }>("/api/auth/signup", { method: "POST", json: form });
      setUser(data.user);
      navigate("/app");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Create your workspace"
      subtitle="Free to start. Your files stay private to your account."
      footer={<span>Already have an account? <Link to="/login" className="font-medium text-indigo-300 hover:text-indigo-200">Sign in</Link></span>}
    >
      <GoogleButton />
      <Divider />
      <AuthError message={error} />
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name">
          <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Ayush Dixit" autoComplete="name" required minLength={2} />
        </Field>
        <Field label="Email">
          <Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="you@example.com" autoComplete="email" required />
        </Field>
        <Field label="Password" hint="At least 8 characters, with letters and numbers.">
          <div className="relative">
            <Input
              type={show ? "text" : "password"}
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              placeholder="Create a password"
              autoComplete="new-password"
              required
            />
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-300" onClick={() => setShow(!show)} aria-label="Toggle password">
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        <Button type="submit" className="w-full" loading={loading}>Create account <ArrowRight className="h-4 w-4" /></Button>
        <p className="text-center text-[11px] leading-5 text-slate-500">
          By creating an account you agree to the <Link to="/policies" className="text-slate-400 hover:text-indigo-300">booking and learning policies</Link>.
        </p>
      </form>
    </AuthLayout>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api("/api/auth/forgot-password", { method: "POST", json: { email } });
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send the reset link.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Reset your password" subtitle="We will email you a secure link." footer={<Link to="/login" className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200"><ArrowLeft className="h-3.5 w-3.5" /> Back to sign in</Link>}>
      {sent ? (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-sm text-emerald-100">
          <CheckCircle2 className="mb-2 h-5 w-5" />
          If that email has an account, a reset link is on its way. The link expires in one hour.
        </div>
      ) : (
        <>
          <AuthError message={error} />
          <form onSubmit={submit} className="space-y-4">
            <Field label="Email">
              <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required />
            </Field>
            <Button type="submit" className="w-full" loading={loading}><Mail className="h-4 w-4" /> Send reset link</Button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      await api("/api/auth/reset-password", { method: "POST", json: { token, password } });
      setDone(true);
      setTimeout(() => navigate("/app"), 1200);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reset the password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Choose a new password" subtitle="Make it at least 8 characters with letters and numbers." footer={<Link to="/login" className="text-indigo-300 hover:text-indigo-200">Back to sign in</Link>}>
      {!token ? (
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100">This reset link is missing its token. Request a new link from the sign-in page.</div>
      ) : done ? (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-sm text-emerald-100">
          <CheckCircle2 className="mb-2 h-5 w-5" /> Password updated. Taking you to your workspace…
        </div>
      ) : (
        <>
          <AuthError message={error} />
          <form onSubmit={submit} className="space-y-4">
            <Field label="New password">
              <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} autoComplete="new-password" />
            </Field>
            <Field label="Confirm password">
              <Input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} required minLength={8} autoComplete="new-password" />
            </Field>
            <Button type="submit" className="w-full" loading={loading}>Update password</Button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}

export function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const { refresh } = useAuth();
  const [state, setState] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setState("error");
      setMessage("This verification link is missing its token.");
      return;
    }
    api("/api/auth/verify-email", { method: "POST", json: { token } })
      .then(async () => {
        await refresh();
        setState("success");
      })
      .catch((err) => {
        setState("error");
        setMessage(err instanceof ApiError ? err.message : "Verification failed.");
      });
  }, [token, refresh]);

  return (
    <AuthLayout title="Email verification" subtitle="Confirming your address keeps your account recoverable." footer={<Link to="/app" className="text-indigo-300 hover:text-indigo-200">Go to workspace</Link>}>
      <div className="rounded-xl border border-line bg-panel2 p-5 text-sm">
        {state === "loading" ? (
          <span className="flex items-center gap-2 text-slate-300"><Loader2 className="h-4 w-4 animate-spin" /> Verifying your email…</span>
        ) : state === "success" ? (
          <span className="flex items-center gap-2 text-emerald-200"><ShieldCheck className="h-4 w-4" /> Email verified. You are all set.</span>
        ) : (
          <span className="flex items-start gap-2 text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4" /> {message}</span>
        )}
      </div>
    </AuthLayout>
  );
}
