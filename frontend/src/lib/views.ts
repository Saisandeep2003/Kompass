import type { MatchItem } from "@/components/matches-client";
import type { Area } from "./domain/areas";
import type { Workspace } from "./types";

/** Serialisable match rows for client components. */
export function matchItems(ws: Workspace): MatchItem[] {
  const shortlisted = new Set(ws.applications.map((a) => a.programId));
  return ws.matches.map((m) => ({
    programId: m.program.id,
    name: m.program.name,
    degree: m.program.degree,
    field: m.program.field as Area,
    language: m.program.language,
    intakes: m.program.intakes,
    deadline: m.program.deadlineNonEu,
    tuition: m.program.tuitionPerSemester,
    url: m.program.url,
    verified: m.program.verified,
    university: { name: m.program.university.englishName, slug: m.program.university.slug, city: m.program.university.city, state: m.program.university.state, type: m.program.university.type },
    score: m.score,
    status: m.status,
    checks: m.checks,
    shortlisted: shortlisted.has(m.program.id),
  }));
}
