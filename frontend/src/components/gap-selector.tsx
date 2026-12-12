"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { STATUS_META, type MatchStatus } from "@/lib/domain/matching";
import { Select } from "./ui";

export function GapSelector({ value, options }: { value: string; options: { id: string; label: string; status: MatchStatus }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div>
      <label htmlFor="target" className="mb-1.5 block text-sm font-medium">
        Target program
      </label>
      <Select id="target" value={value} disabled={pending} onChange={(e) => start(() => router.push(`/gaps?program=${e.target.value}`))}>
        {(["strong", "eligible", "gaps", "unlikely"] as MatchStatus[]).map((s) => {
          const group = options.filter((o) => o.status === s);
          if (!group.length) return null;
          return (
            <optgroup key={s} label={STATUS_META[s].label}>
              {group.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </optgroup>
          );
        })}
      </Select>
    </div>
  );
}
