import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getMe, getWorkspace } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getMe();
  if (!user) redirect("/login");
  const ws = await getWorkspace();
  const counts = {
    reviewDocs: ws.documents.filter((d) => d.status === "needs_review" || d.status === "extracted").filter((d) => ["transcript", "degree", "ielts", "toefl", "german", "gre", "aps"].includes(d.type)).length,
    matches: ws.matches.filter((m) => m.status === "strong" || m.status === "eligible").length,
    applications: ws.applications.length,
  };
  return (
    <AppShell user={{ name: user.name, email: user.email, role: user.role }} counts={counts}>
      {children}
    </AppShell>
  );
}
