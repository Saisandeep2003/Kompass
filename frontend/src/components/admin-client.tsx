"use client";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { useToast } from "./toast";
import { Badge, Button, Card, CardHeader, Input } from "./ui";

export interface PortalRow {
  slug: string;
  name: string;
  admissionUrl: string;
  linkStatus: string;
  portalStatus: number | null;
  checkedAt: string | null;
  changed: boolean;
}

export function AdminClient({ rows, notion }: { rows: PortalRow[]; notion: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "changed" | "unverified" | "down">("all");

  async function run(action: "check" | "notion", slugs?: string[]) {
    setBusy(action + (slugs?.[0] ?? ""));
    try {
      const res = await api<{ results?: { changed: boolean; error?: string }[]; result?: { created: number; pulled: number; updated: number } }>("/api/admin/portals", { method: "POST", json: { action, slugs } });
      if (res.results) toast("success", `Checked ${res.results.length} portals · ${res.results.filter((r) => r.changed).length} changed · ${res.results.filter((r) => r.error).length} unreachable`);
      if (res.result) toast("success", `Notion: ${res.result.created} created, ${res.result.pulled} pulled, ${res.result.updated} refreshed`);
      router.refresh();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  const shown = rows.filter(
    (r) =>
      (!q || r.name.toLowerCase().includes(q.toLowerCase())) &&
      (filter === "all" || (filter === "changed" && r.changed) || (filter === "unverified" && r.linkStatus !== "Verified") || (filter === "down" && (r.portalStatus === 0 || (r.portalStatus ?? 0) >= 400))),
  );

  return (
    <Card>
      <CardHeader
        title="Admission portal monitor"
        subtitle="Hashes the visible text of each admission page; a change flags the row for review. Schedule `npm run portals:check` daily."
        action={
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => run("notion")} disabled={!!busy || !notion} title={notion ? "Two-way sync with Notion" : "Set NOTION_TOKEN and NOTION_DATA_SOURCE_ID"}>
              {busy === "notion" ? <Loader2 className="size-3.5 animate-spin" /> : null} Sync Notion
            </Button>
            <Button size="sm" onClick={() => run("check")} disabled={!!busy}>
              {busy === "check" ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Check 40 oldest
            </Button>
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input aria-label="Search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} className="h-9 pl-9" />
        </div>
        {(["all", "changed", "unverified", "down"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 text-sm ${filter === f ? "bg-primary text-white" : "bg-surface-2 text-ink-2"}`}>
            {f === "all" ? "All" : f === "changed" ? "Changed" : f === "unverified" ? "Unverified links" : "Unreachable"}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-ink-3">
            <tr>
              <th className="px-5 py-2">University</th>
              <th className="px-3 py-2">Link</th>
              <th className="px-3 py-2">Last check</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-5 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((r) => (
              <tr key={r.slug}>
                <td className="max-w-[300px] px-5 py-2.5">
                  <p className="truncate font-medium">{r.name}</p>
                  <a href={r.admissionUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-primary hover:underline">
                    {r.admissionUrl}
                  </a>
                </td>
                <td className="px-3 py-2.5">{r.linkStatus === "Verified" ? <Badge tone="good">Verified</Badge> : <Badge tone="neutral">Verify</Badge>}</td>
                <td className="num px-3 py-2.5 text-ink-2">{r.checkedAt ? new Date(r.checkedAt).toLocaleDateString() : "—"}</td>
                <td className="px-3 py-2.5">
                  {r.portalStatus == null ? (
                    <Badge tone="neutral">Not checked</Badge>
                  ) : r.portalStatus === 0 || r.portalStatus >= 400 ? (
                    <Badge tone="critical">Unreachable {r.portalStatus || ""}</Badge>
                  ) : r.changed ? (
                    <Badge tone="warning">Changed – review</Badge>
                  ) : (
                    <Badge tone="good">OK</Badge>
                  )}
                </td>
                <td className="px-5 py-2.5 text-right">
                  <Button size="sm" variant="ghost" onClick={() => run("check", [r.slug])} disabled={!!busy} aria-label={`Check ${r.name}`}>
                    {busy === "check" + r.slug ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
