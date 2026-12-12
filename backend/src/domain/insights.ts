import type { MatchResult } from "./matching";

export interface GapSummary {
  key: string;
  label: string;
  programs: number;
  severity: "blocker" | "fixable" | "advisory";
  example: { have: string; need: string };
}

/** Which unmet requirements recur across the user's most relevant programs. */
export function aggregateGaps(matches: MatchResult[], top = 15): GapSummary[] {
  const map = new Map<string, GapSummary>();
  for (const m of matches.slice(0, top)) {
    for (const c of m.checks) {
      if (c.met) continue;
      const cur = map.get(c.key);
      if (cur) {
        cur.programs += 1;
        if (c.severity === "blocker") cur.severity = "blocker";
      } else map.set(c.key, { key: c.key, label: c.label, programs: 1, severity: c.severity, example: { have: c.have, need: c.need } });
    }
  }
  return [...map.values()].sort((a, b) => b.programs - a.programs || (a.severity === "blocker" ? -1 : 1));
}

export interface Action {
  title: string;
  body: string;
  href: string;
  priority: number;
}

export function nextActions(input: {
  completeness: { items: { key: string; done: boolean }[] };
  gaps: GapSummary[];
  shortlisted: number;
  apsNeeded: boolean;
  apsStatus: string;
}): Action[] {
  const done = (k: string) => input.completeness.items.find((i) => i.key === k)?.done;
  const out: Action[] = [];
  if (!done("transcript")) out.push({ title: "Upload your transcripts", body: "We'll read your courses and credits and convert them to ECTS.", href: "/documents", priority: 1 });
  if (!done("courses")) out.push({ title: "Complete your course list", body: "Subject-wise ECTS decide most admissions — add every course with its credits.", href: "/profile#courses", priority: 2 });
  if (!done("grade")) out.push({ title: "Add your CGPA and grading scale", body: "Needed to compute your German grade with the Bavarian formula.", href: "/profile#academics", priority: 2 });
  if (!done("english")) out.push({ title: "Add your IELTS / TOEFL score", body: "Most English-taught programs ask for IELTS 6.5 or TOEFL iBT 88+.", href: "/profile#languages", priority: 3 });
  if (input.apsNeeded && input.apsStatus === "none") out.push({ title: "Start your APS application now", body: "APS verification can take weeks to months, and selected fields now also need the dMAT.", href: "/profile#languages", priority: 1 });
  const top = input.gaps.find((g) => g.severity !== "advisory");
  if (top) out.push({ title: `Close your biggest gap: ${top.label}`, body: `Unmet in ${top.programs} of your top programs (have ${top.example.have}, need ${top.example.need}).`, href: "/gaps", priority: 2 });
  if (input.shortlisted < 3) out.push({ title: "Shortlist 5–8 programs", body: "Spread across ambitious, realistic and safe options with different deadlines.", href: "/matches", priority: 3 });
  if (!done("sop")) out.push({ title: "Draft your statement of purpose", body: "Ask the assistant for a program-specific outline based on your profile.", href: "/assistant", priority: 4 });
  return out.sort((a, b) => a.priority - b.priority).slice(0, 5);
}
