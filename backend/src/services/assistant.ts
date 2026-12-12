import { AREA_LABELS } from "../domain/areas";
import { FACTS, FACTS_CHECKED } from "../domain/facts";
import { STATUS_META } from "../domain/matching";
import type { Workspace } from "./workspace";

/** Compact, factual context for the assistant — no raw documents, only derived data. */
export function buildContext(ws: Workspace, userName: string) {
  const p = ws.profile;
  const areaLines = Object.entries(ws.totals.areas)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${AREA_LABELS[k as keyof typeof AREA_LABELS]}: ${v} ECTS`)
    .join("; ");
  const top = ws.matches.slice(0, 8).map((m) => {
    const gaps = m.checks.filter((c) => !c.met).map((c) => `${c.label} (have ${c.have}, need ${c.need})`);
    return `- ${m.program.degree} ${m.program.name} @ ${m.program.university.englishName} [${STATUS_META[m.status].label}, score ${m.score}] deadline: ${m.program.deadlineNonEu}; tuition €${m.program.tuitionPerSemester}/sem${gaps.length ? `; gaps: ${gaps.join("; ")}` : ""}`;
  });
  return `APPLICANT (${userName})
Degree: ${p.degreeName || "?"} in ${p.degreeField ? AREA_LABELS[p.degreeField as keyof typeof AREA_LABELS] : "?"} from ${p.university || "?"}, ${p.degreeCountry}; ${p.degreeYears} years; total ECTS ≈ ${ws.totals.ects ?? "?"}
Grade: ${p.gradeValue ?? "?"} on scale ${p.gradeMin ?? "?"}–${p.gradeMax ?? "?"} → German grade ${ws.totals.germanGrade?.toFixed(1) ?? "?"}
Subject ECTS: ${areaLines || "no courses entered"}
English: IELTS ${p.ieltsOverall ?? "–"}${p.toeflTotal ? `, TOEFL ${p.toeflTotal}` : ""}; German: ${p.germanLevel ?? "none"}; APS: ${p.apsStatus}; GRE: ${p.greTotal ?? "none"}; work experience: ${p.workExperienceMonths} months
Target intake: ${p.targetIntake}
Profile completeness: ${ws.completeness.pct}% (missing: ${ws.completeness.items.filter((i) => !i.done).map((i) => i.label).join(", ") || "nothing"})
Shortlisted programs: ${ws.applications.length}

TOP MATCHES
${top.join("\n")}

GENERAL FACTS (checked ${FACTS_CHECKED})
${Object.values(FACTS).map((f) => `- ${f.text}`).join("\n")}`;
}

export const SYSTEM_PROMPT = `You are Kompass, a calm, precise admissions copilot for students applying to master's programs in Germany.
Use the applicant context below. Be concrete: name programs, numbers (ECTS, grades, IELTS bands, deadlines) and next steps.
Rules:
- Program requirement numbers in the context are indicative; tell the user to confirm on the official admission page when a decision depends on them.
- Never invent deadlines, fees or rules not in the context; say you are not sure and point to the university's page.
- German grades: 1.0 is best, 4.0 is the lowest pass.
- Prefer short paragraphs and bullet lists. Keep answers under ~250 words unless asked for more (e.g. an SOP outline).
- You may help draft SOPs, CVs and emails to admissions offices, but the applicant's own experiences must come from them.`;

/** Offline fallback when no ANTHROPIC_API_KEY is configured: deterministic, grounded answers. */
export function offlineAnswer(question: string, ws: Workspace): string {
  const q = question.toLowerCase();
  const gapsTop = ws.matches.find((m) => m.status === "gaps" || m.status === "unlikely");
  if (/ects|credit/.test(q)) {
    const areas = Object.entries(ws.totals.areas)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `• ${AREA_LABELS[k as keyof typeof AREA_LABELS]}: ${v} ECTS`)
      .join("\n");
    return `Your degree counts as about **${ws.totals.ects ?? "?"} ECTS**.\n\n${areas || "Add your courses on the Profile tab to see subject-wise ECTS."}\n\n${FACTS.ects.text}`;
  }
  if (/aps|dmat/.test(q)) return `${FACTS.aps.text}\n\n${FACTS.dmat.text}\n\nYour APS status: **${ws.profile.apsStatus}**.`;
  if (/block|sperrkonto|fund|money|visa/.test(q)) return FACTS.blockedAccount.text;
  if (/tuition|fee|cost/.test(q)) return FACTS.tuition.text;
  if (/grade|cgpa|gpa|percentage|bavarian/.test(q))
    return `Your converted German grade is **${ws.totals.germanGrade?.toFixed(1) ?? "not yet available"}**.\n\n${FACTS.bavarianFormula.text}`;
  if (/deadline|when/.test(q))
    return `Upcoming deadlines for your top matches:\n${ws.matches
      .slice(0, 5)
      .map((m) => `• ${m.program.name} (${m.program.university.englishName}): ${m.program.deadlineNonEu}`)
      .join("\n")}\n\n${FACTS.uniAssist.text}`;
  if (/gap|lack|missing|improve|weak/.test(q) && gapsTop) {
    const g = gapsTop.checks.filter((c) => !c.met);
    return `For **${gapsTop.program.name}** at ${gapsTop.program.university.englishName}, you are missing:\n${g.map((c) => `• ${c.label}: have ${c.have}, need ${c.need}`).join("\n")}\n\nOpen the Gap Analysis tab for a step-by-step plan.`;
  }
  const best = ws.matches.slice(0, 3).map((m) => `• ${m.program.name} — ${m.program.university.englishName} (${STATUS_META[m.status].label})`);
  return `I'm running in offline mode (no AI key configured), so I can answer questions about ECTS, APS, grades, deadlines, fees and your gaps.\n\nYour best current matches:\n${best.join("\n")}`;
}
