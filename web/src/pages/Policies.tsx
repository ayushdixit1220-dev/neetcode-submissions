import { Link } from "react-router-dom";
import { ArrowLeft, CalendarDays, GraduationCap, Lock, MapPin, Scissors, ShieldCheck, XCircle } from "lucide-react";
import { Logo } from "../components/Logo";
import { Card } from "../components/ui";

const sections = [
  {
    icon: CalendarDays,
    title: "Opening days",
    body: "Sessions run Monday to Saturday. Sunday is closed.",
  },
  {
    icon: GraduationCap,
    title: "Adults only",
    body: "AND AI and any in-person study session are for adults aged 18 and over. Children's sessions are not offered.",
  },
  {
    icon: Scissors,
    title: "Materials",
    body: "Students must provide their own hair, tools or study materials where an in-person session requires them. Digital work needs no materials.",
  },
  {
    icon: XCircle,
    title: "Rescheduling",
    body: "Rescheduling must be requested at least 24 hours before the appointment. Later requests may not be accommodated.",
  },
  {
    icon: Lock,
    title: "Deposits and balances",
    body: "A deposit confirms a booking. Deposits are non-refundable once a booking is confirmed. Any outstanding balance is shown in your account before the session.",
  },
  {
    icon: MapPin,
    title: "Private address",
    body: "This is a home-based studio. The address is never published. It is shared with you privately only after your deposit has been paid and the booking is confirmed.",
  },
  {
    icon: ShieldCheck,
    title: "Privacy",
    body: "Your files, folders, conversations and learning history are isolated to your account. You can delete your account and all of its data at any time from Settings.",
  },
];

export default function Policies() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-5 py-5">
        <Logo />
        <Link to="/app" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to workspace
        </Link>
      </header>

      <main className="mx-auto max-w-4xl px-5 pb-16">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-300">Policies</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white">Before you book or pay</h1>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-400">
          These policies apply to lessons, generated study material and any in-person session. Please read them before
          making a payment or uploading personal material.
        </p>

        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <Card key={section.title} className="p-5">
                <div className="mb-3 flex items-center gap-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-white/[0.03] text-indigo-300">
                    <Icon className="h-4 w-4" />
                  </span>
                  <h2 className="text-sm font-semibold text-slate-100">{section.title}</h2>
                </div>
                <p className="text-sm leading-6 text-slate-400">{section.body}</p>
              </Card>
            );
          })}
        </div>

        <Card className="mt-4 border-amber-400/20 bg-amber-500/[0.06] p-5">
          <div className="flex items-start gap-2.5">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <p className="text-sm leading-6 text-amber-100/90">
              Rescheduling must be requested at least 24 hours before the appointment. Sessions missed without notice may
              lose their deposit. Bring your own hair and materials where a session requires them.
            </p>
          </div>
        </Card>

        <Card className="mt-4 flex items-start gap-2.5 p-5">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
          <p className="text-sm leading-6 text-slate-400">
            Your private address is stored securely on the server, is readable only by the owner account, and is never
            included in public pages, shared links or another student's data.
          </p>
        </Card>
      </main>
    </div>
  );
}
