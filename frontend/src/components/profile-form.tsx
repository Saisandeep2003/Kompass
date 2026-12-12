"use client";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { api } from "@/lib/client";
import { areaEcts, ectsFactor, germanGrade, gradeLabel, sumCredits, totalEcts, type AcademicProfile } from "@/lib/domain/academics";
import { AREA_LABELS, AREAS, classifyCourse, type Area } from "@/lib/domain/areas";
import { CEFR, needsAps } from "@/lib/domain/matching";
import { useToast } from "./toast";
import { Button, Card, CardHeader, Field, Input, Select, cx, inputClass } from "./ui";

export interface ProfileState {
  degreeCountry: string;
  degreeName: string;
  degreeField: Area | null;
  university: string;
  degreeYears: number;
  totalCredits: number | null;
  creditSystem: "proportional" | "ects" | "us_semester";
  gradeValue: number | null;
  gradeMax: number | null;
  gradeMin: number | null;
  ieltsOverall: number | null;
  ieltsListening: number | null;
  ieltsReading: number | null;
  ieltsWriting: number | null;
  ieltsSpeaking: number | null;
  toeflTotal: number | null;
  germanLevel: (typeof CEFR)[number] | null;
  englishMediumDegree: boolean;
  apsStatus: "none" | "applied" | "received";
  greTotal: number | null;
  workExperienceMonths: number;
  targetIntake: string;
}
export interface CourseState {
  name: string;
  credits: number;
  grade: string | null;
  area: Area | null;
  semester: number | null;
}

const toNum = (v: string) => (v.trim() === "" ? null : Number(v));
const SCALES = [
  { label: "10-point CGPA (pass 4)", max: 10, min: 4 },
  { label: "10-point CGPA (pass 5)", max: 10, min: 5 },
  { label: "Percentage (pass 40%)", max: 100, min: 40 },
  { label: "Percentage (pass 35%)", max: 100, min: 35 },
  { label: "4-point GPA (pass 1.0)", max: 4, min: 1 },
];

export function ProfileForm({ initial, initialCourses }: { initial: ProfileState; initialCourses: CourseState[] }) {
  const router = useRouter();
  const toast = useToast();
  const [p, setP] = useState(initial);
  const [cs, setCs] = useState<CourseState[]>(initialCourses);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof ProfileState>(k: K, v: ProfileState[K]) => {
    setP((s) => ({ ...s, [k]: v }));
    setDirty(true);
  };
  const setCourse = (i: number, patch: Partial<CourseState>) => {
    setCs((s) => s.map((c, j) => (j === i ? { ...c, ...patch } : c)));
    setDirty(true);
  };

  const academic: AcademicProfile = useMemo(() => ({ ...p, courses: cs.map((c) => ({ ...c, area: c.area ?? classifyCourse(c.name) })) }), [p, cs]);
  const grade = germanGrade(p.gradeValue, p.gradeMax, p.gradeMin);
  const factor = ectsFactor(p);
  const total = totalEcts(academic);
  const areas = areaEcts(academic);
  const credits = sumCredits(cs);
  const creditsMismatch = p.creditSystem === "proportional" && p.totalCredits && credits > 0 && Math.abs(credits - p.totalCredits) / p.totalCredits > 0.1;

  async function save() {
    setBusy(true);
    try {
      await api("/api/profile", { method: "PUT", json: { profile: p, courses: cs.filter((c) => c.name.trim()).map((c) => ({ ...c, area: c.area ?? classifyCourse(c.name) })) } });
      setDirty(false);
      toast("success", "Profile saved — matches updated");
      router.refresh();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card id="academics">
        <CardHeader title="Degree & grade" subtitle="Used for the ECTS total and the Bavarian-formula grade conversion" />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Country of degree" htmlFor="country">
            <Input id="country" value={p.degreeCountry} onChange={(e) => set("degreeCountry", e.target.value)} />
          </Field>
          <Field label="Degree" htmlFor="degree" hint="e.g. B.Tech, B.E., B.Sc.">
            <Input id="degree" value={p.degreeName} onChange={(e) => set("degreeName", e.target.value)} />
          </Field>
          <Field label="Field of study" htmlFor="field">
            <Select id="field" value={p.degreeField ?? ""} onChange={(e) => set("degreeField", (e.target.value || null) as Area | null)}>
              <option value="">Select…</option>
              {AREAS.filter((a) => !["project", "other"].includes(a)).map((a) => (
                <option key={a} value={a}>
                  {AREA_LABELS[a]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="University" htmlFor="uni" className="sm:col-span-2 lg:col-span-1">
            <Input id="uni" value={p.university} onChange={(e) => set("university", e.target.value)} />
          </Field>
          <Field label="Duration (years)" htmlFor="years">
            <Select id="years" value={p.degreeYears} onChange={(e) => set("degreeYears", Number(e.target.value))}>
              {[3, 4, 5].map((y) => (
                <option key={y} value={y}>
                  {y} years
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Credit system" htmlFor="cs" hint={p.creditSystem === "proportional" ? "Indian & most national systems" : undefined}>
            <Select id="cs" value={p.creditSystem} onChange={(e) => set("creditSystem", e.target.value as ProfileState["creditSystem"])}>
              <option value="proportional">Local credits (convert proportionally)</option>
              <option value="ects">Already ECTS</option>
              <option value="us_semester">US semester credits (×2)</option>
            </Select>
          </Field>
          {p.creditSystem !== "ects" && (
            <Field label="Total credits of the whole degree" htmlFor="tc" hint="Printed on your final transcript, e.g. 160">
              <Input id="tc" type="number" inputMode="decimal" value={p.totalCredits ?? ""} onChange={(e) => set("totalCredits", toNum(e.target.value))} />
            </Field>
          )}
          <Field label="Grading scale" htmlFor="scale">
            <Select
              id="scale"
              value={SCALES.findIndex((s) => s.max === p.gradeMax && s.min === p.gradeMin)}
              onChange={(e) => {
                const s = SCALES[Number(e.target.value)];
                if (s) {
                  set("gradeMax", s.max);
                  set("gradeMin", s.min);
                }
              }}
            >
              <option value={-1}>Custom</option>
              {SCALES.map((s, i) => (
                <option key={s.label} value={i}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Your final grade" htmlFor="gv">
            <Input id="gv" type="number" step="0.01" inputMode="decimal" value={p.gradeValue ?? ""} onChange={(e) => set("gradeValue", toNum(e.target.value))} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Best possible" htmlFor="gmax">
              <Input id="gmax" type="number" step="0.1" value={p.gradeMax ?? ""} onChange={(e) => set("gradeMax", toNum(e.target.value))} />
            </Field>
            <Field label="Minimum pass" htmlFor="gmin">
              <Input id="gmin" type="number" step="0.1" value={p.gradeMin ?? ""} onChange={(e) => set("gradeMin", toNum(e.target.value))} />
            </Field>
          </div>
        </div>
        <div className="grid gap-px overflow-hidden rounded-b-2xl border-t border-line bg-line sm:grid-cols-3">
          <Result label="German grade (Bavarian formula)" value={grade?.toFixed(1) ?? "—"} hint={grade ? `${gradeLabel(grade)} · 1.0 best, 4.0 pass` : "Enter grade and scale"} />
          <Result label="Total ECTS" value={total ?? "—"} hint={p.creditSystem === "proportional" ? `${p.degreeYears} years × 60` : "From your credits"} />
          <Result label="ECTS per local credit" value={factor ? factor.toFixed(2) : "—"} hint={factor ? `60 × ${p.degreeYears} ÷ ${p.totalCredits ?? "?"}` : "Add total credits"} />
        </div>
      </Card>

      <Card id="courses">
        <CardHeader
          title="Courses"
          subtitle="Subject-wise ECTS are where most applications fail — check each course's subject area."
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setCs((s) => [...s, { name: "", credits: 3, grade: null, area: null, semester: null }]);
                setDirty(true);
              }}
            >
              <Plus className="size-4" /> Add course
            </Button>
          }
        />
        <div className="grid gap-6 p-5 xl:grid-cols-[1fr_300px]">
          <div className="overflow-x-auto">
            {cs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-3">No courses yet. Upload a transcript on the Documents tab or add courses manually.</p>
            ) : (
              <table className="w-full min-w-[620px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-ink-3">
                  <tr>
                    <th className="pb-2 pr-2">Course</th>
                    <th className="w-14 pb-2 pr-2">Sem.</th>
                    <th className="w-20 pb-2 pr-2">Credits</th>
                    <th className="w-20 pb-2 pr-2">ECTS</th>
                    <th className="w-48 pb-2 pr-2">Subject area</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {cs.map((c, i) => (
                    <tr key={i} className="group">
                      <td className="py-1 pr-2">
                        <input aria-label="Course name" className={cx(inputClass, "h-9")} value={c.name} onChange={(e) => setCourse(i, { name: e.target.value })} />
                      </td>
                      <td className="py-1 pr-2">
                        <input aria-label="Semester" type="number" min={1} max={16} className={cx(inputClass, "num h-9 px-2")} value={c.semester ?? ""} onChange={(e) => setCourse(i, { semester: toNum(e.target.value) })} />
                      </td>
                      <td className="py-1 pr-2">
                        <input aria-label="Credits" type="number" step="0.5" min={0} className={cx(inputClass, "num h-9 px-2")} value={c.credits} onChange={(e) => setCourse(i, { credits: Number(e.target.value) })} />
                      </td>
                      <td className="num py-1 pr-2 text-ink-2">{factor ? Math.round(c.credits * factor * 10) / 10 : "—"}</td>
                      <td className="py-1 pr-2">
                        <Select aria-label="Subject area" className="h-9 text-sm" value={c.area ?? classifyCourse(c.name)} onChange={(e) => setCourse(i, { area: e.target.value as Area })}>
                          {AREAS.map((a) => (
                            <option key={a} value={a}>
                              {AREA_LABELS[a]}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td>
                        <button
                          onClick={() => {
                            setCs((s) => s.filter((_, j) => j !== i));
                            setDirty(true);
                          }}
                          className="rounded-lg p-1.5 text-ink-3 opacity-60 hover:bg-bad-soft hover:text-bad-ink group-hover:opacity-100"
                          aria-label={`Remove ${c.name || "course"}`}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {creditsMismatch && (
              <p className="mt-3 rounded-xl border border-warn/40 bg-warn-soft px-3 py-2 text-sm text-warn-ink">
                Your courses add up to {credits} credits but the degree total is {p.totalCredits}. Some courses may be missing — subject ECTS could be under-counted.
              </p>
            )}
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold">ECTS by subject</h3>
            <ul className="space-y-2.5">
              {Object.entries(areas)
                .filter(([, v]) => v > 0)
                .sort((a, b) => b[1] - a[1])
                .map(([a, v]) => {
                  const max = Math.max(...Object.values(areas), 1);
                  return (
                    <li key={a}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{AREA_LABELS[a as Area]}</span>
                        <span className="num text-ink-2">{v}</span>
                      </div>
                      <div className="h-2 rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-data" style={{ width: `${(v / max) * 100}%` }} />
                      </div>
                    </li>
                  );
                })}
              {cs.length === 0 && <li className="text-sm text-ink-3">Appears once you add courses.</li>}
            </ul>
          </div>
        </div>
      </Card>

      <Card id="languages">
        <CardHeader title="Languages, APS & extras" />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="IELTS overall" htmlFor="io">
            <Input id="io" type="number" step="0.5" min={0} max={9} value={p.ieltsOverall ?? ""} onChange={(e) => set("ieltsOverall", toNum(e.target.value))} />
          </Field>
          {(["ieltsListening", "ieltsReading", "ieltsWriting", "ieltsSpeaking"] as const).map((k) => (
            <Field key={k} label={k.replace("ielts", "")} htmlFor={k}>
              <Input id={k} type="number" step="0.5" min={0} max={9} value={p[k] ?? ""} onChange={(e) => set(k, toNum(e.target.value))} />
            </Field>
          ))}
          <Field label="TOEFL iBT total" htmlFor="toefl">
            <Input id="toefl" type="number" min={0} max={120} value={p.toeflTotal ?? ""} onChange={(e) => set("toeflTotal", toNum(e.target.value))} />
          </Field>
          <Field label="German level (CEFR)" htmlFor="de">
            <Select id="de" value={p.germanLevel ?? ""} onChange={(e) => set("germanLevel", (e.target.value || null) as ProfileState["germanLevel"])}>
              <option value="">None</option>
              {CEFR.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="APS certificate" htmlFor="aps" hint={needsAps(p.degreeCountry) ? "Required for your country" : "Not required for your country"}>
            <Select id="aps" value={p.apsStatus} onChange={(e) => set("apsStatus", e.target.value as ProfileState["apsStatus"])}>
              <option value="none">Not started</option>
              <option value="applied">Applied — waiting</option>
              <option value="received">Received</option>
            </Select>
          </Field>
          <Field label="GRE total (V+Q)" htmlFor="gre">
            <Input id="gre" type="number" min={260} max={340} value={p.greTotal ?? ""} onChange={(e) => set("greTotal", toNum(e.target.value))} />
          </Field>
          <Field label="Work experience (months)" htmlFor="we">
            <Input id="we" type="number" min={0} value={p.workExperienceMonths} onChange={(e) => set("workExperienceMonths", Number(e.target.value) || 0)} />
          </Field>
          <Field label="Target intake" htmlFor="ti">
            <Select id="ti" value={p.targetIntake} onChange={(e) => set("targetIntake", e.target.value)}>
              {["Summer 2027", "Winter 2027/28", "Summer 2028", "Winter 2028/29"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={p.englishMediumDegree} onChange={(e) => set("englishMediumDegree", e.target.checked)} />
            My bachelor&apos;s was taught in English
          </label>
        </div>
      </Card>

      <div className={cx("sticky bottom-20 z-30 flex justify-end transition-all lg:bottom-6", dirty ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0")}>
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-e3">
          <span className="text-sm text-ink-2">Unsaved changes</span>
          <Button onClick={save} disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save profile
          </Button>
        </div>
      </div>
    </div>
  );
}

function Result({ label, value, hint }: { label: string; value: React.ReactNode; hint: string }) {
  return (
    <div className="bg-surface-2/60 px-5 py-4">
      <p className="text-xs uppercase tracking-wider text-ink-3">{label}</p>
      <p className="num mt-1 text-2xl font-semibold">{value}</p>
      <p className="text-xs text-ink-3">{hint}</p>
    </div>
  );
}
