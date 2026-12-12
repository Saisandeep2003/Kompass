import { AlertTriangle, ArrowUpRight, CheckCircle2, ExternalLink, MessagesSquare, XCircle } from "lucide-react";
import Link from "next/link";
import { GapSelector } from "@/components/gap-selector";
import { MatchStatusBadge } from "@/components/match-badge";
import { Badge, Card, CardHeader, EmptyState, PageHeader, RequirementBar } from "@/components/ui";
import { getWorkspace } from "@/lib/api";

export const metadata = { title: "Gap analysis" };

export default async function GapsPage({ searchParams }: { searchParams: Promise<{ program?: string }> }) {
  const ws = await getWorkspace();
  const { program } = await searchParams;
  const selected = ws.matches.find((m) => m.program.id === program) ?? ws.matches.find((m) => m.status === "gaps") ?? ws.matches[0];
  const gaps = ws.insights.gaps;

  if (!selected) return <EmptyState icon={<AlertTriangle className="size-5" />} title="No programs yet" body="The catalogue is empty." />;

  const ectsChecks = selected.checks.filter((c) => c.key === "total_ects" || c.key.startsWith("area_"));
  const otherChecks = selected.checks.filter((c) => !(c.key === "total_ects" || c.key.startsWith("area_")));
  const unmet = selected.checks.filter((c) => !c.met).sort((a, b) => (a.severity === "blocker" ? -1 : 1) - (b.severity === "blocker" ? -1 : 1));
  const num = (s: string) => Number(s.match(/[\d.]+/)?.[0] ?? 0);
  const gradeCheck = selected.checks.find((c) => c.key === "grade");
  const yourGrade = ws.totals.germanGrade;
  const req = selected.program.requirements;

  return (
    <>
      <PageHeader
        eyebrow="Gap analysis"
        title="Where you're lacking — and the fix."
        description="German admission boards check your curriculum module by module. Pick a target program to see each requirement against your file, ordered by what blocks you most."
      />

      <Card className="mb-4 p-5">
        <GapSelector
          value={selected.program.id}
          options={ws.matches.map((m) => ({ id: m.program.id, label: `${m.program.name} — ${m.program.university.englishName}`, status: m.status }))}
        />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <MatchStatusBadge status={selected.status} />
          <span className="text-sm text-ink-2">
            Fit score <strong className="num text-ink">{selected.score}</strong>/100 · {selected.checks.filter((c) => c.met).length} of {selected.checks.length} requirements met
          </span>
          <a href={selected.program.url} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Official admission page <ExternalLink className="size-3.5" />
          </a>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="ECTS check" subtitle="Your converted credits vs. what the program asks for" />
          <div className="space-y-5 p-5">
            {ectsChecks.map((c) => (
              <RequirementBar key={c.key} label={c.label} have={num(c.have)} need={num(c.need)} />
            ))}
            {!ectsChecks.length && <p className="text-sm text-ink-3">No ECTS requirements recorded.</p>}
          </div>
        </Card>

        <Card>
          <CardHeader title="Grade" subtitle="German scale: 1.0 is best, 4.0 is the lowest pass" />
          <div className="p-5">
            {gradeCheck ? (
              <>
                <GradeScale yours={yourGrade} cutoff={req.maxGermanGrade} competitive={req.competitiveGrade} />
                <p className="mt-4 text-sm text-ink-2">
                  Your grade converts to <strong className="num">{yourGrade?.toFixed(1) ?? "—"}</strong>.{" "}
                  {req.competitiveGrade && `Admitted students typically have ${req.competitiveGrade.toFixed(1)} or better.`}
                </p>
              </>
            ) : (
              <p className="text-sm text-ink-3">No grade requirement recorded for this program.</p>
            )}
          </div>
          <div className="border-t border-line">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {otherChecks.map((c) => (
                  <tr key={c.key}>
                    <td className="px-5 py-2.5 font-medium">{c.label}</td>
                    <td className="tnum px-3 py-2.5 text-ink-2">{c.have}</td>
                    <td className="tnum hidden px-3 py-2.5 text-ink-3 sm:table-cell">{c.need}</td>
                    <td className="px-5 py-2.5 text-right">
                      <Badge tone={c.met ? "good" : c.severity === "blocker" ? "critical" : "warning"}>{c.met ? "Met" : c.severity === "blocker" ? "Blocker" : "Fixable"}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Your action plan" subtitle={unmet.length ? `${unmet.length} thing${unmet.length > 1 ? "s" : ""} to fix for ${selected.program.name}` : "You meet every recorded requirement"} />
        {unmet.length ? (
          <ol className="divide-y divide-line">
            {unmet.map((c, i) => (
              <li key={c.key} className="flex gap-4 px-5 py-4">
                <div className="flex flex-col items-center">
                  <span className="num grid size-7 place-items-center rounded-full bg-surface-2 text-sm font-semibold">{i + 1}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{c.label}</h3>
                    {c.severity === "blocker" ? (
                      <Badge tone="critical">Blocker</Badge>
                    ) : (
                      <Badge tone="warning">Fixable</Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm text-ink-3">
                    You have <span className="tnum font-medium text-ink-2">{c.have}</span> · needed <span className="tnum font-medium text-ink-2">{c.need}</span>
                  </p>
                  <ul className="mt-2 space-y-1.5 text-sm text-ink-2">
                    {c.fixes.map((f) => (
                      <li key={f} className="flex gap-2">
                        <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-primary" />
                        {f}
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <div className="flex items-center gap-3 px-5 py-6 text-sm text-good-ink">
            <CheckCircle2 className="size-5" /> Shortlist this program and focus on a strong SOP — the Applications tab tracks the rest.
          </div>
        )}
        <div className="flex flex-wrap gap-3 border-t border-line px-5 py-3">
          <Link
            href={`/assistant?q=${encodeURIComponent(`How do I close my gaps for ${selected.program.name} at ${selected.program.university.englishName}?`)}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            <MessagesSquare className="size-4" /> Ask the assistant for a personal plan
          </Link>
        </div>
      </Card>

      <Card className="mt-4">
        <CardHeader title="Gaps across your top 15 programs" subtitle="Fix these first — they unlock the most programs at once" />
        <ul className="divide-y divide-line">
          {gaps.map((g) => (
            <li key={g.key} className="grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-3 sm:grid-cols-[1fr_200px_auto]">
              <div>
                <p className="font-medium">{g.label}</p>
                <p className="text-xs text-ink-3">
                  e.g. have {g.example.have}, need {g.example.need}
                </p>
              </div>
              <div className="hidden h-2 rounded-full bg-surface-2 sm:block" role="img" aria-label={`${g.programs} of 15 programs`}>
                <div className="h-full rounded-full bg-data" style={{ width: `${(g.programs / 15) * 100}%` }} />
              </div>
              <span className="flex items-center gap-1.5 text-sm">
                {g.severity === "blocker" ? <XCircle className="size-4 text-bad-ink" aria-label="Blocker" /> : <AlertTriangle className="size-4 text-warn-ink" aria-label="Fixable" />}
                <span className="num">{g.programs}</span> {g.programs === 1 ? "program" : "programs"}
              </span>
            </li>
          ))}
          {!gaps.length && <li className="px-5 py-6 text-sm text-ink-3">No recurring gaps.</li>}
        </ul>
      </Card>
    </>
  );
}

function GradeScale({ yours, cutoff, competitive }: { yours: number | null; cutoff: number | null; competitive: number | null }) {
  // 1.0 on the left (best) → 4.0 on the right
  const pos = (g: number) => `${((Math.min(4, Math.max(1, g)) - 1) / 3) * 100}%`;
  return (
    <div className="pt-7 pb-6" role="img" aria-label={`Your grade ${yours?.toFixed(1) ?? "unknown"}${cutoff ? `, cutoff ${cutoff.toFixed(1)}` : ""}${competitive ? `, competitive ${competitive.toFixed(1)}` : ""}`}>
      <div className="relative h-3 rounded-full bg-gradient-to-r from-[#cce3fd] via-[#84b9f3] to-[#1b64be]/30">
        {competitive != null && (
          <div className="absolute -top-6 -translate-x-1/2 text-center" style={{ left: pos(competitive) }}>
            <span className="whitespace-nowrap text-[11px] text-ink-3">competitive {competitive.toFixed(1)}</span>
            <div className="mx-auto mt-0.5 h-8 w-px border-l border-dashed border-ink-3" />
          </div>
        )}
        {cutoff != null && (
          <div className="absolute -top-1 h-5 w-0.5 -translate-x-1/2 bg-bad-ink" style={{ left: pos(cutoff) }} title={`Cutoff ${cutoff}`} />
        )}
        {yours != null && (
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: pos(yours) }}>
            <div className="num grid size-9 place-items-center rounded-full border-2 border-white bg-primary text-xs font-semibold text-white shadow-e2">{yours.toFixed(1)}</div>
          </div>
        )}
      </div>
      <div className="num mt-3 flex justify-between text-xs text-ink-3">
        <span>1.0 best</span>
        <span>2.0</span>
        <span>3.0</span>
        <span>4.0 pass</span>
      </div>
    </div>
  );
}
