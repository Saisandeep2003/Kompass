import clsx from "clsx";
import { AlertTriangle, CheckCircle2, CircleDashed, Info, XCircle } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export const cx = clsx;

type Variant = "primary" | "secondary" | "ghost" | "danger";
const btn: Record<Variant, string> = {
  primary: "bg-primary text-white hover:bg-primary-ink shadow-e1",
  secondary: "bg-surface text-ink border border-line hover:border-ink-3 hover:bg-surface-2",
  ghost: "text-ink-2 hover:bg-surface-2 hover:text-ink",
  danger: "bg-bad-ink text-white hover:bg-[#861a1b]",
};
const size = { sm: "h-8 px-3 text-sm gap-1.5", md: "h-10 px-4 text-[0.9375rem] gap-2", lg: "h-12 px-6 text-base gap-2" };

export function buttonClass(variant: Variant = "primary", s: keyof typeof size = "md", extra?: string) {
  return cx(
    "inline-flex items-center justify-center rounded-xl font-medium transition-[background,border,transform,color] duration-200 active:scale-[.97] disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap",
    btn[variant],
    size[s],
    extra,
  );
}

export function Button({ variant = "primary", size: s = "md", className, ...rest }: ComponentProps<"button"> & { variant?: Variant; size?: keyof typeof size }) {
  return <button className={buttonClass(variant, s, className)} {...rest} />;
}

export function LinkButton({ variant = "primary", size: s = "md", className, ...rest }: ComponentProps<typeof Link> & { variant?: Variant; size?: keyof typeof size }) {
  return <Link className={buttonClass(variant, s, className)} {...rest} />;
}

export function Card({ className, children, as: As = "section", ...rest }: { className?: string; children: ReactNode; as?: "section" | "div" | "article" } & Omit<ComponentProps<"section">, "ref">) {
  return (
    <As className={cx("rounded-2xl border border-line bg-surface shadow-e1", className)} {...rest}>
      {children}
    </As>
  );
}

export function CardHeader({ title, subtitle, action, icon }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
      <div className="flex min-w-0 items-start gap-3">
        {icon && <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">{icon}</div>}
        <div className="min-w-0">
          <h2 className="font-semibold text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-ink-3">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 md:mb-8 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        {eyebrow && <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-primary">{eyebrow}</p>}
        <h1 className="font-display text-fluid-2xl font-medium leading-[1.05] tracking-tight text-ink">{title}</h1>
        {description && <p className="mt-3 text-fluid-base text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export type Tone = "good" | "info" | "warning" | "critical" | "neutral";
const toneClass: Record<Tone, string> = {
  good: "bg-good-soft text-good-ink border-good/30",
  info: "bg-primary-soft text-primary-ink border-primary/20",
  warning: "bg-warn-soft text-warn-ink border-warn/40",
  critical: "bg-bad-soft text-bad-ink border-bad/30",
  neutral: "bg-surface-2 text-ink-2 border-line",
};
const toneIcon: Record<Tone, ReactNode> = {
  good: <CheckCircle2 className="size-3.5" aria-hidden />,
  info: <Info className="size-3.5" aria-hidden />,
  warning: <AlertTriangle className="size-3.5" aria-hidden />,
  critical: <XCircle className="size-3.5" aria-hidden />,
  neutral: <CircleDashed className="size-3.5" aria-hidden />,
};

/** Status badge: colour is never the only signal — always icon + label. */
export function Badge({ tone = "neutral", children, icon = true, className }: { tone?: Tone; children: ReactNode; icon?: boolean; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", toneClass[tone], className)}>
      {icon && toneIcon[tone]}
      {children}
    </span>
  );
}

export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-xs text-ink-2", className)}>{children}</span>;
}

export function Stat({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-e1">
      <div className="flex items-center gap-2 text-sm text-ink-3">
        {icon}
        {label}
      </div>
      <div className="num mt-2 text-fluid-xl font-semibold tracking-tight text-ink">{value}</div>
      {hint && <div className="mt-1 text-xs text-ink-3">{hint}</div>}
    </div>
  );
}

/**
 * Horizontal "have vs need" bar. The fill uses the data colour; the requirement is a
 * marked tick with a text label, so the reading never depends on colour alone.
 */
export function RequirementBar({ have, need, max, label, unit = "ECTS" }: { have: number; need: number; max?: number; label: string; unit?: string }) {
  const top = Math.max(max ?? 0, need * 1.25, have, 1);
  const pctHave = Math.min(100, (have / top) * 100);
  const pctNeed = Math.min(100, (need / top) * 100);
  const met = have >= need;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-ink">{label}</span>
        <span className="num text-ink-2">
          {have} / {need} {unit}
        </span>
      </div>
      <div className="relative h-2.5 rounded-full bg-surface-2" role="img" aria-label={`${label}: ${have} of ${need} ${unit} required`}>
        <div className={cx("absolute inset-y-0 left-0 rounded-full", met ? "bg-data" : "bg-data/70")} style={{ width: `${pctHave}%` }} />
        <div className="absolute -top-1 bottom-[-4px] w-0.5 rounded bg-ink" style={{ left: `calc(${pctNeed}% - 1px)` }} title={`Required: ${need} ${unit}`} />
      </div>
      {!met && <p className="mt-1 text-xs text-bad-ink">{Math.round((need - have) * 10) / 10} {unit} short</p>}
    </div>
  );
}

export function Ring({ value, size: s = 120, stroke = 10, label, sublabel }: { value: number; size?: number; stroke?: number; label?: ReactNode; sublabel?: ReactNode }) {
  const r = (s - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative inline-grid place-items-center" style={{ width: s, height: s }} role="img" aria-label={`${v}%`}>
      <svg width={s} height={s} className="-rotate-90">
        <circle cx={s / 2} cy={s / 2} r={r} stroke="var(--surface-2)" strokeWidth={stroke} fill="none" />
        <circle cx={s / 2} cy={s / 2} r={r} stroke="var(--primary)" strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: "stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)" }} />
      </svg>
      <div className="absolute text-center">
        <div className="num text-2xl font-semibold text-ink">{label ?? `${v}%`}</div>
        {sublabel && <div className="text-[11px] uppercase tracking-wider text-ink-3">{sublabel}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-12 text-center">
      <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">{icon}</div>
      <h3 className="font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-ink-3">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Field({ label, hint, children, htmlFor, className }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

export const inputClass =
  "h-10 w-full rounded-xl border border-line bg-surface px-3 text-[0.9375rem] text-ink placeholder:text-ink-3 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:bg-surface-2";

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={cx(inputClass, props.className)} />;
}

export function Select({ className, children, ...rest }: ComponentProps<"select">) {
  return (
    <select {...rest} className={cx(inputClass, "appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2366666f%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[right_0.75rem_center] bg-no-repeat pr-8", className)}>
      {children}
    </select>
  );
}

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cx("font-medium text-primary underline-offset-4 hover:underline", className)}>
      {children}
    </a>
  );
}
