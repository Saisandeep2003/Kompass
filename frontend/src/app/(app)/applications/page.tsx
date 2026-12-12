import { ApplicationsClient, type AppItem } from "@/components/applications-client";
import { PageHeader } from "@/components/ui";
import { getWorkspace } from "@/lib/api";

export const metadata = { title: "Applications" };

export default async function ApplicationsPage() {
  const ws = await getWorkspace();
  const byId = new Map(ws.matches.map((m) => [m.program.id, m]));
  const items: AppItem[] = ws.applications
    .map((a) => {
      const m = byId.get(a.programId);
      if (!m) return null;
      return {
        id: a.id,
        stage: a.stage,
        notes: a.notes,
        checklist: a.checklist,
        status: m.status,
        program: { id: m.program.id, name: `${m.program.degree} ${m.program.name}`, degree: m.program.degree, deadline: m.program.deadlineNonEu, url: m.program.url, route: m.program.university.applicationRoute, uni: m.program.university.englishName, city: m.program.university.city },
      } satisfies AppItem;
    })
    .filter((x): x is AppItem => x !== null);
  return (
    <>
      <PageHeader eyebrow="Applications" title="From shortlist to Zulassung." description="Move each program through its stages and tick off the documents it needs. Most universities process non-EU applications 3–8 weeks after the deadline." />
      <ApplicationsClient initial={items} />
    </>
  );
}
