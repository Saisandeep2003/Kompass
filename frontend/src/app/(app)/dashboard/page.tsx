import { ArrowUpRight, CalendarClock, CheckCircle2, Circle, Compass, Euro, Languages, Sigma, Target } from "lucide-react";
import Link from "next/link";
import { MatchStatusBadge } from "@/components/match-badge";
import { Card, CardHeader, LinkButton, PageHeader, Ring, Stat, Badge } from "@/components/ui";
import { gradeLabel } from "@/lib/domain/academics";
import { FACTS } from "@/lib/domain/facts";
import { getMe, getWorkspace } from "@/lib/api";

export const metadata = { title: "Overview" };

export default async function Dashboard() {
  const user = (await getMe())!;
  const ws = await getWorkspace();
  const eligible = ws.matches.filter((m) => m.status === "strong" || m.status === "eligible");
  const { gaps, actions } = ws.insights;
  const shortlistedIds = new Set(ws.applications.map((a) => a.programId));
  const deadlines = (ws.applications.length ? ws.matches.filter((m) => shortlistedIds.has(m.program.id)) : ws.matches).slice(0, 4);
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title={`${greet}, ${user.name.split(" ")[0]}.`}
        description={
          ws.courses.length
            ? `You currently qualify for ${eligible.length} of ${ws.matches.length} programs in our catalogue. ${gaps[0] ? `Your most common gap: ${gaps[0].label}.` : ""}`
            : "Start by uploading your transcripts and test scores — Kompass will convert them to German standards and show where you stand."
        }
        actions={
          <>
            <LinkButton href="/documents" variant="secondary">
              Upload documents
            </LinkButton>
            <LinkButton href="/matches">
              See matches <ArrowUpRight className="size-4" />
            </LinkButton>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr]">
        <Card className="p-5">
          <div className="flex items-center gap-5">
            <Ring value={ws.completeness.pct} sublabel="ready" />
            <div>
              <h2 className="font-semibold">Application readiness</h2>
              <p className="mt-1 text-sm text-ink-3">How complete your file is for German admissions.</p>
            </div>
          </div>
          <ul className="mt-5 space-y-2">
            {ws.completeness.items.map((i) => (
              <li key={i.key} className="flex items-center gap-2 text-sm">
                {i.done ? <CheckCircle2 className="size-4 text-good-ink" aria-label="Done" /> : <Circle className="size-4 text-ink-3" aria-label="Open" />}
                <span className={i.done ? "text-ink-2 line-through decoration-ink-3/40" : "text-ink"}>{i.label}</span>
              </li>
            ))}
          </ul>
        </Card>

        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Stat label="Total ECTS" icon={<Sigma className="size-4" />} value={ws.totals.ects ?? "—"} hint={`${ws.profile.degreeYears}-year degree`} />
            <Stat label="German grade" icon={<Compass className="size-4" />} value={ws.totals.germanGrade?.toFixed(1) ?? "—"} hint={ws.totals.germanGrade ? gradeLabel(ws.totals.germanGrade) : "Add CGPA & scale"} />
            <Stat label="English" icon={<Languages className="size-4" />} value={ws.profile.ieltsOverall ?? (ws.profile.toeflTotal ? `${ws.profile.toeflTotal}` : "—")} hint={ws.profile.ieltsOverall ? "IELTS overall" : ws.profile.toeflTotal ? "TOEFL iBT" : "No test yet"} />
            <Stat label="Eligible programs" icon={<Target className="size-4" />} value={eligible.length} hint={`of ${ws.matches.length} in catalogue`} />
          </div>

          <Card>
            <CardHeader title="Next best actions" subtitle="Ordered by impact on your admission chances" />
            <ol className="divide-y divide-line">
              {actions.map((a, i) => (
                <li key={a.title}>
                  <Link href={a.href} className="group flex items-start gap-4 px-5 py-3.5 hover:bg-surface-2/60">
                    <span className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink">{a.title}</span>
                      <span className="block text-sm text-ink-3">{a.body}</span>
                    </span>
                    <ArrowUpRight className="mt-1 size-4 text-ink-3 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
              {!actions.length && <li className="px-5 py-6 text-sm text-ink-3">Nothing urgent — keep your applications moving on the Applications tab.</li>}
            </ol>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Top matches" subtitle="Ranked by eligibility, then fit score" action={<LinkButton href="/matches" variant="ghost" size="sm">All matches</LinkButton>} />
          <ul className="divide-y divide-line">
            {ws.matches.slice(0, 5).map((m) => (
              <li key={m.program.id} className="flex items-center gap-4 px-5 py-3.5">
                <div className="num grid size-11 shrink-0 place-items-center rounded-xl bg-surface-2 text-sm font-semibold">{m.score}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {m.program.degree} {m.program.name}
                  </p>
                  <p className="truncate text-sm text-ink-3">
                    {m.program.university.englishName} · {m.program.university.city}
                  </p>
                </div>
                <MatchStatusBadge status={m.status} />
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Where you're lacking" subtitle="Recurring gaps across your top 15 programs" />
          <ul className="space-y-3 p-5">
            {gaps.slice(0, 5).map((g) => (
              <li key={g.key} className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{g.label}</p>
                  <p className="text-xs text-ink-3">
                    have {g.example.have} · need {g.example.need}
                  </p>
                </div>
                <Badge tone={g.severity === "blocker" ? "critical" : "warning"}>{g.programs}×</Badge>
              </li>
            ))}
            {!gaps.length && <li className="text-sm text-ink-3">No recurring gaps. 🎯</li>}
          </ul>
          <div className="border-t border-line px-5 py-3">
            <Link href="/gaps" className="text-sm font-medium text-primary hover:underline">
              Open gap analysis →
            </Link>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={ws.applications.length ? "Your deadlines" : "Deadlines of top matches"} icon={<CalendarClock className="size-4" />} />
          <ul className="divide-y divide-line">
            {deadlines.map((m) => (
              <li key={m.program.id} className="grid gap-1 px-5 py-3 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4">
                <span className="text-sm font-medium">
                  {m.program.name} <span className="font-normal text-ink-3">· {m.program.university.englishName}</span>
                </span>
                <span className="text-sm text-ink-2">{m.program.deadlineNonEu}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <h2 className="flex items-center gap-2 font-semibold">
            <Euro className="size-4 text-primary" /> Money you must plan for
          </h2>
          <p className="num mt-3 text-3xl font-semibold">€{FACTS.blockedAccount.yearly.toLocaleString("en-US")}</p>
          <p className="text-sm text-ink-3">blocked account for the visa (€{FACTS.blockedAccount.monthly}/month)</p>
          <p className="mt-4 text-sm text-ink-2">{FACTS.tuition.text}</p>
        </Card>
      </div>
    </>
  );
}
