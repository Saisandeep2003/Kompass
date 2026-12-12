import { type Area, AREAS, classifyCourse } from "./areas";

export type CreditSystem = "proportional" | "ects" | "us_semester";

export interface Course {
  id?: string;
  name: string;
  credits: number;
  grade?: string | null;
  area?: Area | null;
  semester?: number | null;
}

export interface AcademicProfile {
  degreeCountry: string;
  degreeName: string;
  degreeField: Area | null;
  degreeYears: number; // 3, 4 ...
  totalCredits: number | null; // sum of credits for the whole degree (e.g. 160)
  creditSystem: CreditSystem;
  gradeValue: number | null; // e.g. 8.4 (CGPA) or 78 (percentage)
  gradeMax: number | null; // best possible, e.g. 10 or 100
  gradeMin: number | null; // minimum pass, e.g. 4 or 40
  courses: Course[];
}

/** ECTS per local credit for this degree. */
export function ectsFactor(p: Pick<AcademicProfile, "creditSystem" | "degreeYears" | "totalCredits">): number | null {
  if (p.creditSystem === "ects") return 1;
  if (p.creditSystem === "us_semester") return 2;
  if (!p.totalCredits || p.totalCredits <= 0 || !p.degreeYears) return null;
  return (60 * p.degreeYears) / p.totalCredits;
}

export function round1(n: number) {
  return Math.round(n * 10) / 10;
}

/** Total ECTS of the degree. */
export function totalEcts(p: AcademicProfile): number | null {
  if (p.creditSystem === "proportional") return p.degreeYears ? p.degreeYears * 60 : null;
  const f = ectsFactor(p);
  const credits = p.totalCredits ?? sumCredits(p.courses);
  if (!f || !credits) return null;
  return round1(credits * f);
}

export function sumCredits(courses: Course[]) {
  return courses.reduce((s, c) => s + (Number.isFinite(c.credits) ? c.credits : 0), 0);
}

export type AreaEcts = Record<Area, number>;

export function areaEcts(p: AcademicProfile): AreaEcts {
  const f = ectsFactor(p) ?? 0;
  const out = Object.fromEntries(AREAS.map((a) => [a, 0])) as AreaEcts;
  for (const c of p.courses) {
    const area = c.area ?? classifyCourse(c.name);
    out[area] = round1(out[area] + (c.credits || 0) * f);
  }
  return out;
}

/**
 * Modified Bavarian formula. Returns a German grade 1.0 (best) … 4.0 (pass),
 * or a value > 4 if below the minimum pass mark. Rounded down to one decimal
 * (German practice truncates rather than rounds).
 */
export function germanGrade(value: number | null, max: number | null, min: number | null): number | null {
  if (value == null || max == null || min == null || max === min) return null;
  const g = 1 + (3 * (max - value)) / (max - min);
  const clamped = Math.max(1, g);
  return Math.floor(clamped * 10 + 1e-9) / 10;
}

export function gradeLabel(g: number | null) {
  if (g == null) return "—";
  if (g <= 1.5) return "Very good";
  if (g <= 2.5) return "Good";
  if (g <= 3.5) return "Satisfactory";
  if (g <= 4.0) return "Sufficient";
  return "Below pass";
}
