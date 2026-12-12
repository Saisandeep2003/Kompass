import { UniversitiesClient, type UniItem } from "@/components/universities-client";
import { PageHeader } from "@/components/ui";
import { getUniversities, getWorkspace } from "@/lib/api";

export const metadata = { title: "Universities" };

export default async function UniversitiesPage() {
  const [ws, rows] = await Promise.all([getWorkspace(), getUniversities()]);
  const per = new Map<string, { programs: number; eligible: number }>();
  for (const m of ws.matches) {
    const k = m.program.universityId;
    const cur = per.get(k) ?? { programs: 0, eligible: 0 };
    cur.programs++;
    if (m.status === "strong" || m.status === "eligible") cur.eligible++;
    per.set(k, cur);
  }
  const items: UniItem[] = rows.map((u) => ({
    slug: u.slug,
    name: u.name,
    englishName: u.englishName,
    city: u.city,
    state: u.state,
    type: u.type,
    sponsor: u.sponsor,
    admissionUrl: u.admissionUrl,
    linkStatus: u.linkStatus,
    tuitionNonEu: u.tuitionNonEu,
    programs: per.get(u.id)?.programs ?? 0,
    eligible: per.get(u.id)?.eligible ?? 0,
  }));
  const verified = items.filter((i) => i.linkStatus === "Verified").length;
  return (
    <>
      <PageHeader
        eyebrow="Universities"
        title="Every major German institution, one directory."
        description={`${items.length} state-recognised universities, technical universities and universities of applied sciences across all 16 states. ${verified} admission links are verified; the rest point to the homepage and are monitored for updates.`}
      />
      <UniversitiesClient items={items} />
    </>
  );
}
