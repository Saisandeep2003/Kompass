"use client";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, Circle, Eye, FileText, Loader2, RefreshCw, Trash2, UploadCloud, WandSparkles, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@/lib/client";
import { AREA_LABELS, AREAS, classifyCourse } from "@/lib/domain/areas";
import { DOCUMENT_TYPES, REQUIRED_DOCUMENTS } from "@/lib/domain/facts";
import type { ExtractedData } from "@/lib/types";
import { useToast } from "./toast";
import { Badge, Button, Card, CardHeader, EmptyState, Select, cx, inputClass, type Tone } from "./ui";

export interface DocItem {
  id: string;
  type: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  extracted: ExtractedData | null;
  extractionMethod: string | null;
  error: string | null;
  createdAt: string;
}

const STATUS: Record<string, { label: string; tone: Tone }> = {
  uploaded: { label: "Uploaded", tone: "neutral" },
  processing: { label: "Reading…", tone: "info" },
  extracted: { label: "Ready to review", tone: "info" },
  needs_review: { label: "Needs review", tone: "warning" },
  applied: { label: "Applied to profile", tone: "good" },
  failed: { label: "Failed", tone: "critical" },
};
const typeLabel = (t: string) => DOCUMENT_TYPES.find((d) => d.value === t)?.label ?? t;
const FIELD_LABELS: Record<string, string> = {
  ieltsOverall: "IELTS overall",
  ieltsListening: "Listening",
  ieltsReading: "Reading",
  ieltsWriting: "Writing",
  ieltsSpeaking: "Speaking",
  toeflTotal: "TOEFL total",
  germanLevel: "German level",
  greTotal: "GRE (V+Q)",
  gradeValue: "Your grade (CGPA / %)",
  gradeMax: "Best possible grade",
  gradeMin: "Minimum pass grade",
  totalCredits: "Total credits of degree",
  degreeName: "Degree",
  university: "University",
  degreeYears: "Duration (years)",
  apsStatus: "APS status",
};

export function DocumentsClient({ initial, aiEnabled, welcome }: { initial: DocItem[]; aiEnabled: boolean; welcome: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [docs, setDocs] = useState(initial);
  const [type, setType] = useState("transcript");
  const [uploading, setUploading] = useState(false);
  const [drag, setDrag] = useState(false);
  const [review, setReview] = useState<DocItem | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    setUploading(true);
    for (const file of list) {
      const fd = new FormData();
      fd.set("type", type);
      fd.set("file", file);
      try {
        const res = await fetch("/api/documents", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Upload failed");
        const doc = data.document as DocItem;
        setDocs((d) => [...d, doc]);
        toast("success", `${file.name} uploaded`);
        if (doc.extracted && (Object.keys(doc.extracted.fields).length || doc.extracted.courses.length)) setReview(doc);
      } catch (e) {
        toast("error", e instanceof Error ? e.message : "Upload failed");
      }
    }
    setUploading(false);
    router.refresh();
  }

  async function remove(id: string) {
    if (!confirm("Delete this document? This cannot be undone.")) return;
    try {
      await api(`/api/documents/${id}`, { method: "DELETE" });
      setDocs((d) => d.filter((x) => x.id !== id));
      router.refresh();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Delete failed");
    }
  }

  async function rerun(id: string) {
    try {
      const { document } = await api<{ document: DocItem }>(`/api/documents/${id}`, { method: "POST" });
      setDocs((d) => d.map((x) => (x.id === id ? document : x)));
      setReview(document);
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Could not re-read file");
    }
  }

  const uploadedTypes = new Set(docs.map((d) => d.type));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        {welcome && (
          <div className="rounded-2xl border border-primary/20 bg-primary-soft px-5 py-4 text-sm text-primary-ink">
            <strong>Welcome to Kompass!</strong> Start with your transcript (mark sheets) and your IELTS/TOEFL report. We extract grades, courses and scores — you review everything before it touches your profile.
          </div>
        )}
        <Card className="p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="doctype" className="mb-1.5 block text-sm font-medium">
                What are you uploading?
              </label>
              <Select id="doctype" value={type} onChange={(e) => setType(e.target.value)}>
                {DOCUMENT_TYPES.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </Select>
            </div>
            <Button onClick={() => inputRef.current?.click()} disabled={uploading}>
              {uploading ? <Loader2 className="size-4 animate-spin" /> : <UploadCloud className="size-4" />} Choose files
            </Button>
          </div>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              upload(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
            className={cx(
              "mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors",
              drag ? "border-primary bg-primary-soft" : "border-line hover:border-ink-3 hover:bg-surface-2/50",
            )}
          >
            <motion.div animate={{ y: drag ? -4 : 0, scale: drag ? 1.06 : 1 }} className="mb-3 grid size-12 place-items-center rounded-2xl bg-surface shadow-e2">
              {uploading ? <Loader2 className="size-5 animate-spin text-primary" /> : <UploadCloud className="size-5 text-primary" />}
            </motion.div>
            <p className="font-medium">{uploading ? "Reading your document…" : `Drop your ${typeLabel(type).toLowerCase()} here`}</p>
            <p className="mt-1 text-sm text-ink-3">PDF, PNG, JPG or WebP · up to 10 MB · {aiEnabled ? "AI reading enabled (works with scans)" : "digital PDFs are read automatically"}</p>
            <input ref={inputRef} type="file" multiple accept="application/pdf,image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => e.target.files && upload(e.target.files)} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Your documents" subtitle={`${docs.length} file${docs.length === 1 ? "" : "s"} · stored privately, only visible to you`} />
          {docs.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={<FileText className="size-5" />} title="No documents yet" body="Upload your transcript first — it unlocks ECTS conversion, grade conversion and program matching." />
            </div>
          ) : (
            <ul className="divide-y divide-line">
              <AnimatePresence initial={false}>
                {[...docs].reverse().map((d) => {
                  const st = STATUS[d.status] ?? STATUS.uploaded;
                  const hasData = d.extracted && (Object.keys(d.extracted.fields).length > 0 || d.extracted.courses.length > 0);
                  return (
                    <motion.li key={d.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2">
                        <FileText className="size-4 text-ink-2" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{d.fileName}</p>
                        <p className="text-sm text-ink-3">
                          {typeLabel(d.type)} · {(d.sizeBytes / 1024).toFixed(0)} KB{d.extractionMethod ? ` · read by ${d.extractionMethod === "ai" ? "AI" : "parser"}` : ""}
                        </p>
                      </div>
                      <Badge tone={st.tone}>{st.label}</Badge>
                      <div className="flex gap-1">
                        {hasData && (
                          <Button size="sm" variant={d.status === "applied" ? "ghost" : "primary"} onClick={() => setReview(d)}>
                            <WandSparkles className="size-3.5" /> {d.status === "applied" ? "View" : "Review"}
                          </Button>
                        )}
                        <a href={`/api/documents/${d.id}`} target="_blank" rel="noopener" className="rounded-lg p-2 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label={`Open ${d.fileName}`}>
                          <Eye className="size-4" />
                        </a>
                        <button onClick={() => rerun(d.id)} className="rounded-lg p-2 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Read again">
                          <RefreshCw className="size-4" />
                        </button>
                        <button onClick={() => remove(d.id)} className="rounded-lg p-2 text-ink-3 hover:bg-bad-soft hover:text-bad-ink" aria-label={`Delete ${d.fileName}`}>
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                      {d.extracted?.notes?.length && !hasData ? <p className="w-full pl-[52px] text-xs text-ink-3">{d.extracted.notes[0]}</p> : null}
                      {d.error && <p className="w-full pl-[52px] text-xs text-bad-ink">{d.error}</p>}
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          )}
        </Card>
      </div>

      <Card className="h-fit lg:sticky lg:top-10">
        <CardHeader title="German application checklist" subtitle="What universities typically ask for" />
        <ul className="space-y-2.5 p-5">
          {REQUIRED_DOCUMENTS.map((r) => {
            const done = uploadedTypes.has(r.type) || (r.type === "ielts" && uploadedTypes.has("toefl"));
            return (
              <li key={r.type} className="flex items-start gap-2.5 text-sm">
                {done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-good-ink" aria-label="Uploaded" /> : <Circle className="mt-0.5 size-4 shrink-0 text-ink-3" aria-label="Missing" />}
                <span className={done ? "text-ink-2" : "text-ink"}>
                  {r.label}
                  {!r.essential && <span className="text-ink-3"> · if required</span>}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>

      <AnimatePresence>
        {review && (
          <ReviewDrawer
            doc={review}
            onClose={() => setReview(null)}
            onApplied={(id) => {
              setDocs((d) => d.map((x) => (x.id === id ? { ...x, status: "applied" } : x)));
              setReview(null);
              toast("success", "Profile updated — matches recalculated");
              router.refresh();
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function ReviewDrawer({ doc, onClose, onApplied }: { doc: DocItem; onClose: () => void; onApplied: (id: string) => void }) {
  const toast = useToast();
  const ex = doc.extracted ?? { fields: {}, courses: [], confidence: "low" as const, notes: [] };
  const [fields, setFields] = useState<Record<string, string>>(Object.fromEntries(Object.entries(ex.fields).map(([k, v]) => [k, String(v)])));
  const [rows, setRows] = useState(ex.courses.map((c) => ({ ...c, area: classifyCourse(c.name) as string })));
  const [mode, setMode] = useState<"replace" | "append" | "skip">("replace");
  const [busy, setBusy] = useState(false);

  async function apply() {
    setBusy(true);
    const numeric = new Set(Object.keys(FIELD_LABELS).filter((k) => !["germanLevel", "degreeName", "university", "apsStatus"].includes(k)));
    const f = Object.fromEntries(
      Object.entries(fields)
        .filter(([, v]) => v.trim() !== "")
        .map(([k, v]) => [k, numeric.has(k) ? Number(v) : v]),
    );
    try {
      await api(`/api/documents/${doc.id}/apply`, {
        method: "POST",
        json: { fields: f, courses: rows.filter((r) => r.name.trim()).map((r) => ({ name: r.name, credits: Number(r.credits), grade: r.grade ?? null, semester: r.semester ?? null, area: r.area })), courseMode: rows.length ? mode : "skip" },
      });
      onApplied(doc.id);
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Could not apply");
      setBusy(false);
    }
  }

  return (
    <>
      <motion.div className="fixed inset-0 z-50 bg-ink/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-label="Review extracted data"
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col bg-bg shadow-e3"
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Review before applying</p>
            <h2 className="mt-1 font-display text-2xl">{doc.fileName}</h2>
            <p className="mt-1 text-sm text-ink-3">
              {typeLabel(doc.type)} · confidence <strong className="text-ink-2">{ex.confidence}</strong> · read by {doc.extractionMethod === "ai" ? "AI" : "parser"}
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 hover:bg-surface-2" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {ex.notes.length > 0 && (
            <ul className="space-y-1 rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn-ink">
              {ex.notes.map((n) => (
                <li key={n}>• {n}</li>
              ))}
            </ul>
          )}
          {Object.keys(fields).length > 0 && (
            <section>
              <h3 className="mb-3 font-semibold">Detected values</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {Object.entries(fields).map(([k, v]) => (
                  <label key={k} className="block">
                    <span className="mb-1 block text-sm text-ink-2">{FIELD_LABELS[k] ?? k}</span>
                    <input className={inputClass} value={v} onChange={(e) => setFields((f) => ({ ...f, [k]: e.target.value }))} />
                  </label>
                ))}
              </div>
            </section>
          )}
          {rows.length > 0 && (
            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Courses ({rows.length})</h3>
                <Select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className="h-9 w-auto text-sm" aria-label="How to apply courses">
                  <option value="replace">Replace my course list</option>
                  <option value="append">Add to my course list</option>
                  <option value="skip">Don&apos;t import courses</option>
                </Select>
              </div>
              <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                <table className="w-full text-sm">
                  <thead className="bg-surface-2 text-left text-xs uppercase tracking-wider text-ink-3">
                    <tr>
                      <th className="px-3 py-2">Course</th>
                      <th className="w-20 px-3 py-2">Credits</th>
                      <th className="w-20 px-3 py-2">Grade</th>
                      <th className="w-48 px-3 py-2">Subject area</th>
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((r, i) => (
                      <tr key={i}>
                        <td className="px-2 py-1.5">
                          <input aria-label="Course name" className={cx(inputClass, "h-8")} value={r.name} onChange={(e) => setRows((s) => s.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                        </td>
                        <td className="px-2 py-1.5">
                          <input aria-label="Credits" type="number" step="0.5" className={cx(inputClass, "num h-8")} value={r.credits} onChange={(e) => setRows((s) => s.map((x, j) => (j === i ? { ...x, credits: Number(e.target.value) } : x)))} />
                        </td>
                        <td className="px-2 py-1.5">
                          <input aria-label="Grade" className={cx(inputClass, "h-8")} value={r.grade ?? ""} onChange={(e) => setRows((s) => s.map((x, j) => (j === i ? { ...x, grade: e.target.value } : x)))} />
                        </td>
                        <td className="px-2 py-1.5">
                          <Select aria-label="Subject area" className="h-8 text-sm" value={r.area} onChange={(e) => setRows((s) => s.map((x, j) => (j === i ? { ...x, area: e.target.value } : x)))}>
                            {AREAS.map((a) => (
                              <option key={a} value={a}>
                                {AREA_LABELS[a]}
                              </option>
                            ))}
                          </Select>
                        </td>
                        <td>
                          <button onClick={() => setRows((s) => s.filter((_, j) => j !== i))} className="p-1.5 text-ink-3 hover:text-bad-ink" aria-label="Remove row">
                            <X className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-line bg-surface px-6 py-4">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={apply} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />} Apply to my profile
          </Button>
        </div>
      </motion.aside>
    </>
  );
}
