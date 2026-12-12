import { type AcademicProfile, areaEcts, germanGrade, round1, totalEcts } from "./academics";
import { type Area, AREA_LABELS } from "./areas";
import { FACTS } from "./facts";

export const CEFR = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type Cefr = (typeof CEFR)[number];

export interface LanguageProfile {
  ieltsOverall: number | null;
  ieltsMinBand: number | null; // lowest of the four bands
  toeflTotal: number | null;
  germanLevel: Cefr | null;
  englishMediumDegree: boolean; // medium-of-instruction certificate
}

export interface ExtrasProfile {
  apsStatus: "none" | "applied" | "received";
  greTotal: number | null;
  workExperienceMonths: number;
}

export type ApplicantProfile = AcademicProfile & LanguageProfile & ExtrasProfile;

export interface ProgramRequirements {
  minTotalEcts: number;
  areaMinimums: { area: Area; ects: number }[];
  /** Hard cutoff (German scale). null = no fixed cutoff. */
  maxGermanGrade: number | null;
  /** Grade typically needed to be competitive (German scale). */
  competitiveGrade: number | null;
  minIelts: number | null;
  minIeltsBand: number | null;
  minToefl: number | null;
  minGerman: Cefr | null;
  greRequired: boolean;
  minWorkMonths: number;
  relatedFields: Area[];
  acceptsMoi?: boolean; // accepts English medium-of-instruction certificate instead of a test
}

export interface ProgramForMatch {
  id: string;
  requirements: ProgramRequirements;
  language: string;
  tuitionPerSemester: number;
}

export type Severity = "blocker" | "fixable" | "advisory";

export interface Check {
  key: string;
  label: string;
  met: boolean;
  have: string;
  need: string;
  severity: Severity;
  /** 0..1 how close the applicant is */
  ratio: number;
  weight: number;
  fixes: string[];
}

export type MatchStatus = "strong" | "eligible" | "gaps" | "unlikely";

export interface MatchResult {
  programId: string;
  score: number;
  status: MatchStatus;
  checks: Check[];
  blockers: number;
  fixable: number;
}

const cefrIndex = (c: Cefr | null) => (c ? CEFR.indexOf(c) : -1);

export function needsAps(country: string) {
  return (FACTS.aps.countries as readonly string[]).some((c) => c.toLowerCase() === country.trim().toLowerCase());
}

export function evaluate(profile: ApplicantProfile, program: ProgramForMatch): MatchResult {
  const r = program.requirements;
  const checks: Check[] = [];
  const total = totalEcts(profile);
  const areas = areaEcts(profile);
  const grade = germanGrade(profile.gradeValue, profile.gradeMax, profile.gradeMin);

  // 1. Degree size -----------------------------------------------------------
  {
    const have = total ?? 0;
    const deficit = r.minTotalEcts - have;
    checks.push({
      key: "total_ects",
      label: "Bachelor's degree size",
      met: total != null && deficit <= 0,
      have: total == null ? "Unknown — add degree duration" : `${have} ECTS`,
      need: `${r.minTotalEcts} ECTS`,
      severity: total == null ? "fixable" : deficit > 0 ? "blocker" : "advisory",
      ratio: total == null ? 0 : Math.min(1, have / r.minTotalEcts),
      weight: 3,
      fixes:
        total == null
          ? ["Enter your degree duration and total credits on the Profile tab."]
          : deficit > 0
            ? [
                `You are ${deficit} ECTS short. A 3-year degree (180 ECTS) is often not enough for programs asking 210+.`,
                "Shortlist programs that accept 180 ECTS (many universities of applied sciences do).",
                "Consider completing a 1-year postgraduate diploma or the first year of a master's at home to reach 240.",
                "Some programs admit with conditions — ask the admissions office whether missing credits can be made up in the first semesters.",
              ]
            : [],
    });
  }

  // 2. Subject-specific ECTS -------------------------------------------------
  for (const req of r.areaMinimums) {
    const have = areas[req.area] ?? 0;
    const deficit = round1(req.ects - have);
    const label = AREA_LABELS[req.area];
    checks.push({
      key: `area_${req.area}`,
      label: `${label} credits`,
      met: deficit <= 0,
      have: `${have} ECTS`,
      need: `≥ ${req.ects} ECTS`,
      severity: deficit <= 0 ? "advisory" : deficit <= req.ects * 0.25 ? "fixable" : "blocker",
      ratio: Math.min(1, have / req.ects),
      weight: 2,
      fixes:
        deficit > 0
          ? [
              `Missing about ${deficit} ECTS in ${label}.`,
              `Check whether any course was mis-classified — open the Profile tab and assign it to "${label}" if its syllabus is mostly ${label.toLowerCase()}.`,
              "Electives, labs and projects with clear subject content count — attach syllabi (module descriptions) as evidence.",
              "If the gap is real: take accredited university courses (e.g. as a guest student) with ECTS-bearing transcripts; MOOCs rarely count.",
            ]
          : [],
    });
  }

  // 3. Grade -----------------------------------------------------------------
  if (r.maxGermanGrade != null || r.competitiveGrade != null) {
    const cutoff = r.maxGermanGrade;
    const comp = r.competitiveGrade;
    const metCutoff = grade != null && (cutoff == null || grade <= cutoff);
    const competitive = grade != null && (comp == null || grade <= comp);
    checks.push({
      key: "grade",
      label: "Grade (German scale)",
      met: metCutoff,
      have: grade == null ? "Unknown — add your CGPA / percentage" : grade.toFixed(1),
      need: cutoff != null ? `≤ ${cutoff.toFixed(1)}${comp ? ` (competitive ≤ ${comp.toFixed(1)})` : ""}` : `competitive ≤ ${comp!.toFixed(1)}`,
      severity: grade == null ? "fixable" : !metCutoff ? "blocker" : competitive ? "advisory" : "advisory",
      ratio: grade == null ? 0 : Math.max(0, Math.min(1, (4 - grade) / (4 - (comp ?? cutoff ?? 2.5)))),
      weight: 3,
      fixes:
        grade == null
          ? ["Enter your grade and the scale (best possible and minimum pass) on the Profile tab."]
          : !metCutoff
            ? [
                `Your converted grade ${grade.toFixed(1)} is above the cutoff of ${cutoff!.toFixed(1)} (lower is better).`,
                "Double-check the minimum pass mark: using your university's official pass mark (e.g. 40% instead of 50%) can improve the conversion.",
                "Look for programs without a hard cutoff that weigh work experience, GRE or a strong SOP.",
              ]
            : !competitive
              ? [
                  `You meet the minimum, but admitted students typically have ≤ ${comp!.toFixed(1)}. Strengthen your file with a sharp SOP, relevant projects and (if accepted) a GRE score.`,
                ]
              : [],
    });
  }

  // 4. Language --------------------------------------------------------------
  const isEnglish = /english/i.test(program.language);
  const isGerman = /german/i.test(program.language);
  if (isEnglish && (r.minIelts != null || r.minToefl != null)) {
    const ieltsOk =
      profile.ieltsOverall != null &&
      r.minIelts != null &&
      profile.ieltsOverall >= r.minIelts &&
      (r.minIeltsBand == null || profile.ieltsMinBand == null || profile.ieltsMinBand >= r.minIeltsBand);
    const toeflOk = profile.toeflTotal != null && r.minToefl != null && profile.toeflTotal >= r.minToefl;
    const moiOk = !!r.acceptsMoi && profile.englishMediumDegree;
    const met = ieltsOk || toeflOk || moiOk;
    const hasAny = profile.ieltsOverall != null || profile.toeflTotal != null;
    const have = [
      profile.ieltsOverall != null ? `IELTS ${profile.ieltsOverall}${profile.ieltsMinBand != null ? ` (lowest band ${profile.ieltsMinBand})` : ""}` : null,
      profile.toeflTotal != null ? `TOEFL ${profile.toeflTotal}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    const gap = r.minIelts != null && profile.ieltsOverall != null ? r.minIelts - profile.ieltsOverall : null;
    checks.push({
      key: "english",
      label: "English proficiency",
      met,
      have: have || (profile.englishMediumDegree ? "English-medium degree (no test)" : "No test yet"),
      need: [r.minIelts != null ? `IELTS ${r.minIelts}${r.minIeltsBand ? ` (no band < ${r.minIeltsBand})` : ""}` : null, r.minToefl != null ? `TOEFL iBT ${r.minToefl}` : null]
        .filter(Boolean)
        .join(" or "),
      severity: met ? "advisory" : "fixable",
      ratio: met ? 1 : profile.ieltsOverall != null && r.minIelts ? Math.min(1, profile.ieltsOverall / r.minIelts) : 0,
      weight: 2,
      fixes: met
        ? []
        : !hasAny
          ? [
              "Book IELTS Academic or TOEFL iBT — results take about 2 weeks (IELTS on computer: 3–5 days).",
              r.acceptsMoi ? "This program may accept an English medium-of-instruction certificate — confirm with the university." : "Most German universities do not accept a medium-of-instruction letter instead of a test.",
            ]
          : [
              gap != null && gap > 0 ? `Raise your IELTS overall by ${gap.toFixed(1)} band${gap > 0.5 ? "s" : ""}.` : "Raise your lowest band to the required minimum.",
              "Retake only after targeted practice on your weakest module; IELTS One Skill Retake lets you resit one band.",
            ],
    });
  }
  if (isGerman || r.minGerman) {
    const need = r.minGerman ?? "C1";
    const met = cefrIndex(profile.germanLevel) >= cefrIndex(need);
    checks.push({
      key: "german",
      label: "German proficiency",
      met,
      have: profile.germanLevel ?? "None",
      need: `${need} (CEFR)`,
      severity: met ? "advisory" : cefrIndex(profile.germanLevel) >= cefrIndex(need) - 1 ? "fixable" : "blocker",
      ratio: Math.max(0, (cefrIndex(profile.germanLevel) + 1) / (cefrIndex(need) + 1)),
      weight: 2,
      fixes: met
        ? []
        : [
            `German-taught programs need ${need}: TestDaF (4×4 / TDN 4), DSH-2 or Goethe ${need}.`,
            "Going from A1 to C1 typically takes 12–18 months of intensive study — prioritise English-taught programs meanwhile.",
          ],
    });
  }

  // 5. APS -------------------------------------------------------------------
  if (needsAps(profile.degreeCountry)) {
    const met = profile.apsStatus === "received";
    checks.push({
      key: "aps",
      label: "APS certificate",
      met,
      have: profile.apsStatus === "received" ? "Received" : profile.apsStatus === "applied" ? "Applied — pending" : "Not started",
      need: "Required before applying",
      severity: met ? "advisory" : "fixable",
      ratio: met ? 1 : profile.apsStatus === "applied" ? 0.6 : 0,
      weight: 2,
      fixes: met
        ? []
        : [
            "APS verification can take several weeks to months — start immediately.",
            "Since the summer semester 2027 intake, applicants from selected fields must also take the Digital Master Test (dMAT). Check whether your field is affected.",
          ],
    });
  }

  // 6. GRE -------------------------------------------------------------------
  if (r.greRequired) {
    const met = profile.greTotal != null;
    checks.push({
      key: "gre",
      label: "GRE General Test",
      met,
      have: profile.greTotal != null ? String(profile.greTotal) : "Not taken",
      need: "Score report required",
      severity: met ? "advisory" : "fixable",
      ratio: met ? 1 : 0,
      weight: 1,
      fixes: met ? [] : ["Schedule the GRE General Test at least 6 weeks before the deadline; send scores to the university's ETS code."],
    });
  }

  // 7. Work experience -------------------------------------------------------
  if (r.minWorkMonths > 0) {
    const met = profile.workExperienceMonths >= r.minWorkMonths;
    checks.push({
      key: "work",
      label: "Work experience",
      met,
      have: `${profile.workExperienceMonths} months`,
      need: `${r.minWorkMonths} months`,
      severity: met ? "advisory" : "blocker",
      ratio: Math.min(1, profile.workExperienceMonths / r.minWorkMonths),
      weight: 1,
      fixes: met ? [] : [`This program needs ${r.minWorkMonths} months of relevant work experience at enrolment.`],
    });
  }

  // 8. Field relevance -------------------------------------------------------
  if (r.relatedFields.length) {
    const met = profile.degreeField != null && r.relatedFields.includes(profile.degreeField);
    checks.push({
      key: "field",
      label: "Related bachelor's field",
      met,
      have: profile.degreeField ? AREA_LABELS[profile.degreeField] : "Not set",
      need: r.relatedFields.map((a) => AREA_LABELS[a]).join(", "),
      severity: met ? "advisory" : profile.degreeField == null ? "fixable" : "blocker",
      ratio: met ? 1 : 0.3,
      weight: 2,
      fixes: met
        ? []
        : profile.degreeField == null
          ? ["Set your bachelor's field on the Profile tab."]
          : ["Admission boards compare your curriculum with their own bachelor's. A different field usually needs strong subject-specific credits to compensate."],
    });
  }

  const weightSum = checks.reduce((s, c) => s + c.weight, 0) || 1;
  const score = Math.round((checks.reduce((s, c) => s + c.weight * (c.met ? 1 : c.ratio * 0.8), 0) / weightSum) * 100);
  const unmet = checks.filter((c) => !c.met);
  const blockers = unmet.filter((c) => c.severity === "blocker").length;
  const fixable = unmet.filter((c) => c.severity === "fixable").length;
  const gradeCheck = checks.find((c) => c.key === "grade");
  const competitive = !gradeCheck || (grade != null && (r.competitiveGrade == null || grade <= r.competitiveGrade));

  let status: MatchStatus;
  if (blockers > 0) status = "unlikely";
  else if (fixable > 0) status = "gaps";
  else if (competitive && score >= 90) status = "strong";
  else status = "eligible";

  return { programId: program.id, score, status, checks, blockers, fixable };
}

export const STATUS_META: Record<MatchStatus, { label: string; tone: "good" | "info" | "warning" | "critical"; rank: number }> = {
  strong: { label: "Strong match", tone: "good", rank: 0 },
  eligible: { label: "Eligible", tone: "info", rank: 1 },
  gaps: { label: "Close the gaps", tone: "warning", rank: 2 },
  unlikely: { label: "Not eligible yet", tone: "critical", rank: 3 },
};

export function rankMatches<T extends MatchResult>(results: T[]): T[] {
  return [...results].sort((a, b) => STATUS_META[a.status].rank - STATUS_META[b.status].rank || b.score - a.score);
}

/** Readiness 0..100 across the profile itself (independent of programs). */
export function profileCompleteness(p: ApplicantProfile, docTypes: string[]) {
  const items = [
    { key: "degree", label: "Degree details", done: !!p.degreeName && !!p.degreeYears && !!p.degreeField },
    { key: "grade", label: "Grade & scale", done: p.gradeValue != null && p.gradeMax != null && p.gradeMin != null },
    { key: "courses", label: "Courses with credits", done: p.courses.length >= 8 && (p.creditSystem !== "proportional" || !!p.totalCredits) },
    { key: "english", label: "English test score", done: p.ieltsOverall != null || p.toeflTotal != null },
    { key: "aps", label: "APS certificate", done: !needsAps(p.degreeCountry) || p.apsStatus === "received" },
    { key: "transcript", label: "Transcript uploaded", done: docTypes.includes("transcript") },
    { key: "sop", label: "SOP drafted", done: docTypes.includes("sop") },
    { key: "cv", label: "CV uploaded", done: docTypes.includes("cv") },
  ];
  const pct = Math.round((items.filter((i) => i.done).length / items.length) * 100);
  return { pct, items };
}
