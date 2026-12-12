"use client";
import { AnimatePresence, motion } from "motion/react";
import { Activity, CalendarClock, ChevronDown, Euro, ExternalLink, MapPin, Search, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { api } from "@/lib/client";
import { AREA_LABELS, type Area } from "@/lib/domain/areas";
import { STATUS_META, type Check, type MatchStatus } from "@/lib/domain/matching";
import { useToast } from "./toast";
import { Badge, Button, Card, Chip, EmptyState, Input, Select, cx } from "./ui";

export interface MatchItem {
  programId: string;
  name: string;
  degree: string;
  field: Area;
  language: string;
  intakes: string;
  deadline: string;
  tuition: number;
  url: string;
  verified: string[];
  university: { name: string; slug: string; city: string; state: string; type: string };
  score: number;
  status: MatchStatus;
  checks: Check[];
  shortlisted: boolean;
}

const FILTERS: { key: "all" | MatchStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "strong", label: "Strong" },
  { key: "eligible", label: "Eligible" },
  { key: "gaps", label: "Close the gaps" },
  { key: "unlikely", label: "Not yet" },
];

export function MatchesClient({ items }: { items: MatchItem[] }) {
  const router = useRouter();
  const toast = useToast();
  const [status, setStatus] = useState<"all" | MatchStatus>("all");
  const [q, setQ] = useState("");
  const [field, setField] = useState("");
  const [state, setState] = useState("");
  const [freeOnly, setFreeOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [shortlisted, setShortlisted] = useState(new Set(items.filter((i) => i.shortlisted).map((i) => i.programId)));

  const fields = useMemo(() => [...new Set(items.map((i) => i.field))], [items]);
  const states = useMemo(() => [...new Set(items.map((i) => i.university.state))].sort(), [items]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, f.key === "all" ? items.length : items.filter((i) => i.status === f.key).length])), [items]);

  const shown = items.filter(
    (i) =>
      (status === "all" || i.status === status) &&
      (!field || i.field === field) &&
      (!state || i.university.state === state) &&
      (!freeOnly || i.tuition === 0) &&
      (!q || `${i.name} ${i.university.name} ${i.university.city}`.toLowerCase().includes(q.toLowerCase())),
  );

  async function shortlist(programId: string) {
    try {
      await api("/api/applications", { method: "POST", json: { programId } });
      setShortlisted((s) => new Set(s).add(programId));
      toast("success", "Added to your applications");
      router.refresh();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Could not shortlist");
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filter by eligibility">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            role="tab"
            aria-selected={status === f.key}
            onClick={() => setStatus(f.key)}
            className={cx("relative rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors", status === f.key ? "text-white" : "bg-surface text-ink-2 ring-1 ring-line hover:text-ink")}
          >
            {status === f.key && <motion.span layoutId="match-filter" className="absolute inset-0 rounded-full bg-primary" />}
            <span className="relative">
              {f.label} <span className="num opacity-70">{counts[f.key]}</span>
            </span>
          </button>
        ))}
      </div>
      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input aria-label="Search programs" placeholder="Search program, university or city" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
        <Select aria-label="Field" value={field} onChange={(e) => setField(e.target.value)}>
          <option value="">All fields</option>
          {fields.map((f) => (
            <option key={f} value={f}>
              {AREA_LABELS[f]}
            </option>
          ))}
        </Select>
        <Select aria-label="State" value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">All states</option>
          {states.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <label className="flex items-center gap-2 whitespace-nowrap px-1 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} /> No tuition
        </label>
      </Card>

      {shown.length === 0 ? (
        <EmptyState icon={<Search className="size-5" />} title="No programs match these filters" body="Try clearing a filter or switching the eligibility tab." />
      ) : (
        <ul className="space-y-3">
          {shown.map((m, idx) => {
            const unmet = m.checks.filter((c) => !c.met);
            const isOpen = open === m.programId;
            return (
              <motion.li key={m.programId} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(idx, 10) * 0.03 }}>
                <Card as="article" className="overflow-hidden">
                  <div className="flex flex-col gap-4 p-5 md:flex-row md:items-start">
                    <div className="flex items-center gap-4 md:block">
                      <div className="relative grid size-16 shrink-0 place-items-center rounded-2xl bg-surface-2" aria-label={`Fit score ${m.score} of 100`}>
                        <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
                          <circle cx="18" cy="18" r="16" fill="none" stroke="var(--line)" strokeWidth="2.5" />
                          <circle cx="18" cy="18" r="16" fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={`${(m.score / 100) * 100.5} 100.5`} />
                        </svg>
                        <span className="num relative text-lg font-semibold">{m.score}</span>
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={STATUS_META[m.status].tone}>{STATUS_META[m.status].label}</Badge>
                        <Chip>{m.language}</Chip>
                        <Chip>{m.intakes}</Chip>
                      </div>
                      <h3 className="mt-2 text-lg font-semibold leading-snug">
                        {m.degree} {m.name}
                      </h3>
                      <p className="text-ink-2">
                        <Link href={`/universities/${m.university.slug}`} className="hover:underline">
                          {m.university.name}
                        </Link>
                      </p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-3">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3.5" /> {m.university.city}, {m.university.state}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Euro className="size-3.5" /> {m.tuition ? `€${m.tuition.toLocaleString("en-US")}/semester` : "No tuition"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="size-3.5" /> {m.deadline}
                        </span>
                      </div>
                      {unmet.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {unmet.slice(0, 4).map((c) => (
                            <Badge key={c.key} tone={c.severity === "blocker" ? "critical" : "warning"}>
                              {c.label}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2 md:flex-col md:items-stretch">
                      <Button size="sm" variant={shortlisted.has(m.programId) ? "secondary" : "primary"} disabled={shortlisted.has(m.programId)} onClick={() => shortlist(m.programId)}>
                        <Star className={cx("size-3.5", shortlisted.has(m.programId) && "fill-accent text-accent")} /> {shortlisted.has(m.programId) ? "Shortlisted" : "Shortlist"}
                      </Button>
                      <Link href={`/gaps?program=${m.programId}`} className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-2">
                        <Activity className="size-3.5" /> Gap plan
                      </Link>
                      <a href={m.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-medium text-primary hover:bg-primary-soft">
                        Official page <ExternalLink className="size-3.5" />
                      </a>
                    </div>
                  </div>
                  <button
                    onClick={() => setOpen(isOpen ? null : m.programId)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between border-t border-line bg-surface-2/50 px-5 py-2.5 text-sm font-medium text-ink-2 hover:text-ink"
                  >
                    Requirement breakdown ({m.checks.filter((c) => c.met).length}/{m.checks.length} met)
                    <ChevronDown className={cx("size-4 transition-transform", isOpen && "rotate-180")} />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
                        <table className="w-full text-sm">
                          <caption className="sr-only">Requirements for {m.name}</caption>
                          <thead className="text-left text-xs uppercase tracking-wider text-ink-3">
                            <tr>
                              <th className="px-5 py-2">Requirement</th>
                              <th className="px-3 py-2">You have</th>
                              <th className="px-3 py-2">Needed</th>
                              <th className="px-5 py-2 text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line">
                            {m.checks.map((c) => (
                              <tr key={c.key}>
                                <td className="px-5 py-2.5 font-medium">{c.label}</td>
                                <td className="tnum px-3 py-2.5 text-ink-2">{c.have}</td>
                                <td className="tnum px-3 py-2.5 text-ink-2">{c.need}</td>
                                <td className="px-5 py-2.5 text-right">
                                  <Badge tone={c.met ? "good" : c.severity === "blocker" ? "critical" : "warning"}>{c.met ? "Met" : c.severity === "blocker" ? "Blocker" : "Fixable"}</Badge>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <p className="border-t border-line px-5 py-3 text-xs text-ink-3">
                          Verified: {m.verified.join(" · ") || "—"}. Numeric thresholds are indicative — confirm in the program&apos;s admission regulations.
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Card>
              </motion.li>
            );
          })}
        </ul>
      )}
    </>
  );
}
