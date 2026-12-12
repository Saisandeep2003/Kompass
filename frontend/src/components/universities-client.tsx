"use client";
import { BadgeCheck, ExternalLink, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Card, Chip, EmptyState, Input, Select } from "./ui";

export interface UniItem {
  slug: string;
  name: string;
  englishName: string;
  city: string;
  state: string;
  type: string;
  sponsor: string;
  admissionUrl: string;
  linkStatus: string;
  tuitionNonEu: string;
  programs: number;
  eligible: number;
}

const PAGE = 30;

export function UniversitiesClient({ items }: { items: UniItem[] }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [type, setType] = useState("");
  const [fee, setFee] = useState("");
  const [withPrograms, setWithPrograms] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const states = useMemo(() => [...new Set(items.map((i) => i.state))].sort(), [items]);
  const types = useMemo(() => [...new Set(items.map((i) => i.type))].sort(), [items]);
  const shown = items.filter(
    (u) =>
      (!state || u.state === state) &&
      (!type || u.type === type) &&
      (!withPrograms || u.programs > 0) &&
      (!fee || (fee === "free" ? u.tuitionNonEu.startsWith("None") : !u.tuitionNonEu.startsWith("None"))) &&
      (!q || `${u.name} ${u.englishName} ${u.city}`.toLowerCase().includes(q.toLowerCase())),
  );

  return (
    <>
      <Card className="mb-4 grid gap-3 p-4 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input
            aria-label="Search universities"
            placeholder="Search by name or city (German or English)"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setLimit(PAGE);
            }}
            className="pl-9"
          />
        </div>
        <Select aria-label="State" value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">All 16 states</option>
          {states.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <Select aria-label="Institution type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {types.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <Select aria-label="Tuition" value={fee} onChange={(e) => setFee(e.target.value)}>
          <option value="">Any tuition</option>
          <option value="free">No tuition for non-EU</option>
          <option value="fee">Charges tuition / check</option>
        </Select>
        <label className="flex items-center gap-2 text-sm md:col-span-4">
          <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={withPrograms} onChange={(e) => setWithPrograms(e.target.checked)} />
          Only universities with programs in the matching catalogue
          <span className="num ml-auto text-ink-3">{shown.length} institutions</span>
        </label>
      </Card>

      {shown.length === 0 ? (
        <EmptyState icon={<Search className="size-5" />} title="No institutions found" body="Try a different spelling — both German and English names are searchable." />
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-surface-2/70 text-left text-xs uppercase tracking-wider text-ink-3">
                <tr>
                  <th className="px-5 py-3">Institution</th>
                  <th className="px-3 py-3">Location</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3">Non-EU tuition</th>
                  <th className="px-3 py-3">Programs</th>
                  <th className="px-5 py-3 text-right">Admission page</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.slice(0, limit).map((u) => (
                  <tr key={u.slug} className="hover:bg-surface-2/40">
                    <td className="max-w-[320px] px-5 py-3">
                      <Link href={`/universities/${u.slug}`} className="font-medium text-ink hover:text-primary hover:underline">
                        {u.englishName}
                      </Link>
                      <p className="truncate text-xs text-ink-3">{u.name}</p>
                    </td>
                    <td className="px-3 py-3 text-ink-2">
                      {u.city}
                      <p className="text-xs text-ink-3">{u.state}</p>
                    </td>
                    <td className="px-3 py-3">
                      <Chip>{u.type}</Chip>
                      {u.sponsor === "private" && <Chip className="ml-1">Private</Chip>}
                    </td>
                    <td className="px-3 py-3 text-ink-2">{u.tuitionNonEu}</td>
                    <td className="num px-3 py-3">{u.programs ? <span>{u.programs}{u.eligible ? <span className="text-good-ink"> · {u.eligible} eligible</span> : null}</span> : <span className="text-ink-3">—</span>}</td>
                    <td className="px-5 py-3 text-right">
                      <a href={u.admissionUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                        {u.linkStatus === "Verified" && <BadgeCheck className="size-4 text-good-ink" aria-label="Verified link" />}
                        {u.linkStatus === "Verified" ? "Admissions" : "Website"} <ExternalLink className="size-3.5" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-line md:hidden">
            {shown.slice(0, limit).map((u) => (
              <li key={u.slug} className="px-4 py-3.5">
                <Link href={`/universities/${u.slug}`} className="font-medium hover:underline">
                  {u.englishName}
                </Link>
                <p className="text-sm text-ink-3">
                  {u.city} · {u.type}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {u.linkStatus === "Verified" ? <Badge tone="good">Verified admissions link</Badge> : <Badge tone="neutral">Homepage link</Badge>}
                  {u.programs > 0 && <Chip>{u.programs} programs</Chip>}
                </div>
              </li>
            ))}
          </ul>
          {limit < shown.length && (
            <div className="border-t border-line p-3 text-center">
              <button onClick={() => setLimit((l) => l + PAGE)} className="rounded-xl px-4 py-2 text-sm font-medium text-primary hover:bg-primary-soft">
                Show more ({shown.length - limit} remaining)
              </button>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
