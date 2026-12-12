import { ArrowLeft, BadgeCheck, CalendarClock, ExternalLink, Globe, MapPin, Route, Wallet } from "lucide-react";
import Link from "next/link";
import { MatchStatusBadge } from "@/components/match-badge";
import { Badge, Card, CardHeader, Chip, EmptyState, PageHeader } from "@/components/ui";
import { getUniversity, getWorkspace } from "@/lib/api";

export default async function UniversityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [u, ws] = await Promise.all([getUniversity(slug), getWorkspace()]);
  const progs = ws.matches.filter((m) => m.program.universityId === u.id);
  const changed = u.portalChangedAt && (!u.lastVerified || new Date(u.portalChangedAt) > new Date(u.lastVerified));

  return (
    <>
      <Link href="/universities" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink">
        <ArrowLeft className="size-4" /> All universities
      </Link>
      <PageHeader
        eyebrow={u.type}
        title={u.englishName}
        description={u.name !== u.englishName ? u.name : undefined}
        actions={
          <a href={u.admissionUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 font-medium text-white hover:bg-primary-ink">
            {u.linkStatus === "Verified" ? "Admission page" : "Visit website"} <ExternalLink className="size-4" />
          </a>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title="Programs in the matching catalogue" subtitle="Evaluated against your profile" />
          {progs.length ? (
            <ul className="divide-y divide-line">
              {progs.map((m) => (
                <li key={m.program.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {m.program.degree} {m.program.name}
                    </p>
                    <p className="text-sm text-ink-3">
                      {m.program.language} · {m.program.intakes} · {m.program.tuitionPerSemester ? `€${m.program.tuitionPerSemester.toLocaleString("en-US")}/sem` : "no tuition"}
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1 text-sm text-ink-2">
                      <CalendarClock className="size-3.5" /> {m.program.deadlineNonEu}
                    </p>
                  </div>
                  <MatchStatusBadge status={m.status} />
                  <Link href={`/gaps?program=${m.program.id}`} className="text-sm font-medium text-primary hover:underline">
                    Gap plan →
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-5">
              <EmptyState
                icon={<Globe className="size-5" />}
                title="No programs catalogued yet"
                body="Use the admission page to browse this institution's master's programs. Admins can add programs to the catalogue so they appear in your matches."
              />
            </div>
          )}
        </Card>
        <Card className="h-fit">
          <CardHeader title="Key facts" />
          <dl className="divide-y divide-line text-sm">
            <Row icon={<MapPin className="size-4" />} label="Location" value={`${u.city}, ${u.state}`} />
            <Row icon={<Wallet className="size-4" />} label="Non-EU tuition" value={u.tuitionNonEu} />
            <Row icon={<Route className="size-4" />} label="Application route" value={u.applicationRoute} />
            <Row
              icon={<BadgeCheck className="size-4" />}
              label="Admission link"
              value={
                <span className="flex flex-wrap gap-1.5">
                  {u.linkStatus === "Verified" ? <Badge tone="good">Verified{u.lastVerified ? ` ${u.lastVerified}` : ""}</Badge> : <Badge tone="neutral">Homepage – verify</Badge>}
                  {changed && <Badge tone="warning">Page changed since verification</Badge>}
                </span>
              }
            />
            <Row icon={<Globe className="size-4" />} label="Sponsor" value={<Chip>{u.sponsor === "private" ? "Private" : "Public"}</Chip>} />
          </dl>
          {u.notes && <p className="border-t border-line px-5 py-4 text-sm text-ink-2">{u.notes}</p>}
        </Card>
      </div>
    </>
  );
}

function Row({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-3 px-5 py-3">
      <span className="mt-0.5 text-ink-3">{icon}</span>
      <div>
        <dt className="text-xs uppercase tracking-wider text-ink-3">{label}</dt>
        <dd className="mt-0.5 text-ink">{value}</dd>
      </div>
    </div>
  );
}
