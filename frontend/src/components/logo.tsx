import Link from "next/link";

/** Compass-needle mark: an amber needle over a blue rose. */
export function Logo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2.5" aria-label="Kompass home">
      <svg viewBox="0 0 32 32" className="size-8 transition-transform duration-500 group-hover:rotate-[24deg]" aria-hidden>
        <circle cx="16" cy="16" r="15" fill="var(--primary)" />
        <circle cx="16" cy="16" r="11.5" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="1" />
        <path d="M16 4.5 19.2 16 16 27.5 12.8 16Z" fill="#fff" opacity=".22" />
        <path d="M16 4.5 19.2 16H12.8Z" fill="var(--accent)" />
        <circle cx="16" cy="16" r="1.8" fill="#fff" />
      </svg>
      {!compact && <span className="font-display text-xl font-semibold tracking-tight text-ink">Kompass</span>}
    </Link>
  );
}
