import { notFound } from "next/navigation";
import { AdminClient } from "@/components/admin-client";
import { PageHeader } from "@/components/ui";
import { getMe, getPortals } from "@/lib/api";

export const metadata = { title: "Admin · Portals" };

export default async function AdminPage() {
  const user = (await getMe())!;
  if (user.role !== "admin") notFound();
  const { universities: rows, notion } = await getPortals();
  return (
    <>
      <PageHeader eyebrow="Admin" title="Keep the directory current." description="Admission pages change every cycle. Check portals, review flagged changes, and sync editorial fixes with the Notion database." />
      <AdminClient
        notion={notion}
        rows={rows.map((u) => ({
          slug: u.slug,
          name: u.englishName,
          admissionUrl: u.admissionUrl,
          linkStatus: u.linkStatus,
          portalStatus: u.portalStatus,
          checkedAt: u.portalCheckedAt,
          changed: !!u.portalChangedAt && (!u.lastVerified || new Date(u.portalChangedAt) > new Date(u.lastVerified)),
        }))}
      />
    </>
  );
}
