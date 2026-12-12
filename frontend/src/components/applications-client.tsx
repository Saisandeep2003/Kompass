"use client";
import { AnimatePresence, motion } from "motion/react";
import { CalendarClock, ChevronDown, ExternalLink, SquareKanban, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { STATUS_META, type MatchStatus } from "@/lib/domain/matching";
import { useToast } from "./toast";
import { Badge, Card, EmptyState, LinkButton, Select, cx } from "./ui";

export type Stage = "shortlisted" | "preparing" | "submitted" | "admitted" | "rejected";
export interface AppItem {
  id: string;
  stage: Stage;
  notes: string;
  checklist: Record<string, boolean>;
  program: { id: string; name: string; degree: string; deadline: string; url: string; route: string; uni: string; city: string };
  status: MatchStatus;
}

const STAGES: { key: Stage; label: string }[] = [
  { key: "shortlisted", label: "Shortlisted" },
  { key: "preparing", label: "Preparing" },
  { key: "submitted", label: "Submitted" },
  { key: "admitted", label: "Admitted" },
  { key: "rejected", label: "Closed" },
];

const STEPS = [
  { key: "requirements", label: "Read the official admission regulations" },
  { key: "aps", label: "APS certificate ready (if required)" },
  { key: "language", label: "Language certificate meets the minimum" },
  { key: "transcripts", label: "Transcripts & degree certificate (certified copies if asked)" },
  { key: "curricular", label: "Curricular analysis / module descriptions" },
  { key: "cv", label: "Tabular CV" },
  { key: "sop", label: "Program-specific SOP / motivation letter" },
  { key: "lor", label: "Letters of recommendation (if required)" },
  { key: "uniassist", label: "uni-assist / VPD submitted (if required)" },
  { key: "portal", label: "Online application submitted on the university portal" },
];

export function ApplicationsClient({ initial }: { initial: AppItem[] }) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState(initial);
  const [open, setOpen] = useState<string | null>(null);

  async function patch(id: string, body: Partial<Pick<AppItem, "stage" | "notes" | "checklist">>) {
    setItems((s) => s.map((x) => (x.id === id ? { ...x, ...body } : x)));
    try {
      await api(`/api/applications/${id}`, { method: "PATCH", json: body });
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Could not save");
      router.refresh();
    }
  }
  async function remove(id: string) {
    if (!confirm("Remove this program from your applications?")) return;
    setItems((s) => s.filter((x) => x.id !== id));
    await api(`/api/applications/${id}`, { method: "DELETE" }).catch(() => router.refresh());
    router.refresh();
  }

  if (!items.length)
    return (
      <EmptyState
        icon={<SquareKanban className="size-5" />}
        title="No applications yet"
        body="Shortlist programs from the Matches tab — each one gets a document checklist, deadline and stage here."
        action={<LinkButton href="/matches">Browse matches</LinkButton>}
      />
    );

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
      <div className="grid min-w-[1100px] grid-cols-5 gap-3">
        {STAGES.map((st) => {
          const col = items.filter((i) => i.stage === st.key);
          return (
            <section key={st.key} aria-label={st.label} className="rounded-2xl bg-surface-2/70 p-2.5">
              <h2 className="mb-2 flex items-center justify-between px-1.5 text-sm font-semibold text-ink-2">
                {st.label} <span className="num rounded-full bg-surface px-2 text-xs">{col.length}</span>
              </h2>
              <div className="space-y-2.5">
                <AnimatePresence>
                  {col.map((a) => {
                    const done = STEPS.filter((s) => a.checklist[s.key]).length;
                    const isOpen = open === a.id;
                    return (
                      <motion.div key={a.id} layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}>
                        <Card as="article" className="p-3.5">
                          <p className="font-medium leading-snug">{a.program.name}</p>
                          <p className="text-xs text-ink-3">
                            {a.program.uni} · {a.program.city}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <Badge tone={STATUS_META[a.status].tone}>{STATUS_META[a.status].label}</Badge>
                          </div>
                          <p className="mt-2 flex items-start gap-1 text-xs text-ink-2">
                            <CalendarClock className="mt-px size-3.5 shrink-0" /> {a.program.deadline}
                          </p>
                          <div className="mt-3">
                            <div className="mb-1 flex justify-between text-xs text-ink-3">
                              <span>Checklist</span>
                              <span className="num">
                                {done}/{STEPS.length}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-surface-2">
                              <div className="h-full rounded-full bg-data transition-[width]" style={{ width: `${(done / STEPS.length) * 100}%` }} />
                            </div>
                          </div>
                          <div className="mt-3 flex items-center gap-1.5">
                            <Select aria-label="Stage" className="h-8 flex-1 text-xs" value={a.stage} onChange={(e) => patch(a.id, { stage: e.target.value as Stage })}>
                              {STAGES.map((s) => (
                                <option key={s.key} value={s.key}>
                                  {s.label}
                                </option>
                              ))}
                            </Select>
                            <button onClick={() => setOpen(isOpen ? null : a.id)} className="rounded-lg p-1.5 text-ink-3 hover:bg-surface-2" aria-expanded={isOpen} aria-label="Details">
                              <ChevronDown className={cx("size-4 transition-transform", isOpen && "rotate-180")} />
                            </button>
                          </div>
                          <AnimatePresence initial={false}>
                            {isOpen && (
                              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                                <p className="mt-3 text-xs text-ink-3">Route: {a.program.route}</p>
                                <ul className="mt-2 space-y-1.5">
                                  {STEPS.map((s) => (
                                    <li key={s.key}>
                                      <label className="flex items-start gap-2 text-xs">
                                        <input type="checkbox" className="mt-0.5 size-3.5 accent-[var(--primary)]" checked={!!a.checklist[s.key]} onChange={(e) => patch(a.id, { checklist: { ...a.checklist, [s.key]: e.target.checked } })} />
                                        <span className={a.checklist[s.key] ? "text-ink-3 line-through" : "text-ink-2"}>{s.label}</span>
                                      </label>
                                    </li>
                                  ))}
                                </ul>
                                <textarea
                                  aria-label="Notes"
                                  defaultValue={a.notes}
                                  onBlur={(e) => e.target.value !== a.notes && patch(a.id, { notes: e.target.value })}
                                  placeholder="Notes (contact person, portal login, follow-ups)…"
                                  className="mt-3 h-20 w-full resize-none rounded-lg border border-line bg-bg p-2 text-xs focus:border-primary focus:outline-none"
                                />
                                <div className="mt-2 flex items-center justify-between">
                                  <a href={a.program.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                                    Official page <ExternalLink className="size-3" />
                                  </a>
                                  <button onClick={() => remove(a.id)} className="inline-flex items-center gap-1 rounded-lg p-1 text-xs text-ink-3 hover:text-bad-ink">
                                    <Trash2 className="size-3.5" /> Remove
                                  </button>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </Card>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
                {!col.length && <p className="px-2 py-6 text-center text-xs text-ink-3">Nothing here</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
