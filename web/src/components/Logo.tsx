import { Link } from "react-router-dom";
import { cn } from "./ui";

export function Logo({ size = 36, withText = true, to = "/" }: { size?: number; withText?: boolean; to?: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2.5">
      <span
        className="relative grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 text-white shadow-glow"
        style={{ width: size, height: size }}
      >
        <span className="font-display font-bold leading-none" style={{ fontSize: size * 0.5 }}>
          &amp;
        </span>
      </span>
      {withText ? (
        <span className="leading-tight">
          <span className="block font-display text-[15px] font-semibold tracking-tight text-white">AND AI</span>
          <span className="block text-[9px] uppercase tracking-[0.2em] text-slate-400">Learn · Solve · Create</span>
        </span>
      ) : null}
    </Link>
  );
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn("grid place-items-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 font-display font-bold text-white", className)}>
      &amp;
    </span>
  );
}
