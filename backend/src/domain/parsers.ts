/**
 * Deterministic text parsers used when no AI key is configured (and as a cross-check
 * when one is). They work on text extracted from digital PDFs. Results always go
 * through the user's review step before touching the profile.
 */
export interface ExtractedCourse {
  name: string;
  credits: number;
  grade?: string | null;
  semester?: number | null;
}

export interface ExtractedData {
  fields: Partial<{
    ieltsOverall: number;
    ieltsListening: number;
    ieltsReading: number;
    ieltsWriting: number;
    ieltsSpeaking: number;
    toeflTotal: number;
    germanLevel: string;
    greTotal: number;
    gradeValue: number;
    gradeMax: number;
    gradeMin: number;
    totalCredits: number;
    degreeName: string;
    university: string;
    degreeYears: number;
    apsStatus: "received";
  }>;
  courses: ExtractedCourse[];
  confidence: "high" | "medium" | "low";
  notes: string[];
}

const num = (s: string | undefined) => (s == null ? undefined : Number(s.replace(",", ".")));
const band = (v: number | undefined) => (v != null && v >= 0 && v <= 9 && (v * 2) % 1 === 0 ? v : undefined);

export function parseIelts(text: string): ExtractedData {
  const t = text.replace(/\s+/g, " ");
  const fields: ExtractedData["fields"] = {};
  const overall = t.match(/overall\s*(?:band)?\s*(?:score)?\s*[:\-]?\s*(\d(?:[.,]\d)?)/i);
  fields.ieltsOverall = band(num(overall?.[1]));
  for (const [k, key] of [
    ["listening", "ieltsListening"],
    ["reading", "ieltsReading"],
    ["writing", "ieltsWriting"],
    ["speaking", "ieltsSpeaking"],
  ] as const) {
    const m = t.match(new RegExp(`${k}\\s*[:\\-]?\\s*(\\d(?:[.,]\\d)?)`, "i"));
    const v = band(num(m?.[1]));
    if (v != null) fields[key] = v;
  }
  if (fields.ieltsOverall == null) {
    const b = [fields.ieltsListening, fields.ieltsReading, fields.ieltsWriting, fields.ieltsSpeaking];
    if (b.every((x) => x != null)) {
      // IELTS rounds the mean to the nearest half band (.25 → up, .75 → up)
      const mean = (b as number[]).reduce((a, c) => a + c, 0) / 4;
      fields.ieltsOverall = Math.round(mean * 2) / 2;
    }
  }
  const found = Object.values(fields).filter((v) => v != null).length;
  return { fields: clean(fields), courses: [], confidence: found >= 5 ? "high" : found >= 1 ? "medium" : "low", notes: found ? [] : ["Could not find IELTS scores — please enter them manually."] };
}

export function parseToefl(text: string): ExtractedData {
  const t = text.replace(/\s+/g, " ");
  const m = t.match(/total\s*(?:score)?\s*[:\-]?\s*(\d{2,3})\b/i);
  const v = num(m?.[1]);
  const fields = v != null && v <= 120 ? { toeflTotal: v } : {};
  return { fields, courses: [], confidence: v != null ? "high" : "low", notes: v != null ? [] : ["Could not find a TOEFL total score."] };
}

export function parseGerman(text: string): ExtractedData {
  const m = text.match(/\b(C2|C1|B2|B1|A2|A1)\b/);
  const testdaf = /TestDaF/i.test(text) && /TDN\s*4|Niveaustufe\s*4/i.test(text);
  const level = testdaf ? "C1" : m?.[1];
  return { fields: level ? { germanLevel: level } : {}, courses: [], confidence: level ? "medium" : "low", notes: level ? [] : ["Could not detect a CEFR level."] };
}

export function parseGre(text: string): ExtractedData {
  const t = text.replace(/\s+/g, " ");
  const v = t.match(/verbal\s*reasoning\s*[:\-]?\s*(1[3-7]\d)/i);
  const q = t.match(/quantitative\s*reasoning\s*[:\-]?\s*(1[3-7]\d)/i);
  const total = v && q ? Number(v[1]) + Number(q[1]) : undefined;
  return { fields: total ? { greTotal: total } : {}, courses: [], confidence: total ? "high" : "low", notes: total ? [] : ["Could not find GRE Verbal and Quantitative scores."] };
}

const GRADE = String.raw`(O|A\+|A|B\+|B|C\+|C|D|E|F|P|S|AA|AB|BB|BC|CC|CD|DD|EX|\d{1,3}(?:[.,]\d{1,2})?)`;
const COURSE_LINE = new RegExp(
  String.raw`^\s*(?:\d{1,2}\s+)?(?:[A-Z]{2,5}[\s\-]?\d{2,4}[A-Z]?\s+)?([A-Za-z][A-Za-z0-9&,'’\-/().:\s]{2,80}?)\s+(\d{1,2}(?:[.,]\d)?)\s+${GRADE}\s*$`,
);

export function parseTranscript(text: string): ExtractedData {
  const fields: ExtractedData["fields"] = {};
  const notes: string[] = [];
  const flat = text.replace(/\s+/g, " ");

  const cgpa = flat.match(/\b(?:CGPA|C\.G\.P\.A|CPI|OGPA|GPA)\b[^0-9]{0,25}(\d{1,2}[.,]\d{1,2})/i);
  const pct = flat.match(/(?:percentage|aggregate)[^0-9]{0,20}(\d{2}(?:[.,]\d{1,2})?)\s*%?/i);
  if (cgpa) {
    const v = num(cgpa[1])!;
    fields.gradeValue = v;
    if (v <= 4.0) {
      fields.gradeMax = 4;
      fields.gradeMin = 1;
      notes.push("Detected a 4-point GPA — please confirm the minimum passing GPA of your university.");
    } else {
      fields.gradeMax = 10;
      fields.gradeMin = 4;
      notes.push("Detected a 10-point CGPA. Minimum pass set to 4.0 — change it if your university uses a different pass mark (e.g. 5.0).");
    }
  } else if (pct) {
    fields.gradeValue = num(pct[1]);
    fields.gradeMax = 100;
    fields.gradeMin = 40;
    notes.push("Detected a percentage. Minimum pass set to 40% — adjust if your university differs.");
  }
  const totalCredits = flat.match(/total\s*(?:credits?|credit points)\s*(?:earned|obtained|registered)?\s*[:\-]?\s*(\d{2,3}(?:[.,]\d)?)/i);
  if (totalCredits) fields.totalCredits = num(totalCredits[1]);
  const degree = flat.match(/\b(Bachelor of [A-Z][A-Za-z]+(?: in [A-Z][A-Za-z &]+)?|B\.\s?Tech\.?|B\.\s?E\.?|B\.\s?Sc\.?|B\.\s?Com\.?|BCA)\b/);
  if (degree) fields.degreeName = degree[1].trim();

  const courses: ExtractedCourse[] = [];
  let semester: number | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\t/g, " ").trim();
    const sem = line.match(/\bsem(?:ester)?\s*[-:]?\s*(\d{1,2}|[IVX]{1,4})\b/i);
    if (sem && line.length < 40) {
      const r = sem[1];
      semester = /^\d+$/.test(r) ? Number(r) : roman(r);
      continue;
    }
    const m = line.match(COURSE_LINE);
    if (!m) continue;
    const name = m[1].replace(/\s{2,}/g, " ").trim();
    const credits = num(m[2])!;
    if (credits <= 0 || credits > 30 || /total|sgpa|cgpa|semester/i.test(name)) continue;
    courses.push({ name, credits, grade: m[3], semester });
  }
  if (!courses.length) notes.push("No course rows detected. Scanned transcripts need the AI extractor (set ANTHROPIC_API_KEY) or manual entry on the Profile tab.");
  const confidence = courses.length >= 10 && fields.gradeValue != null ? "high" : courses.length || fields.gradeValue != null ? "medium" : "low";
  return { fields: clean(fields), courses, confidence, notes };
}

export function parseAps(text: string): ExtractedData {
  const ok = /akademische\s+pr[uü]fstelle|\bAPS\b/i.test(text) && /certificate|bescheinigung|zertifikat/i.test(text);
  return { fields: ok ? { apsStatus: "received" } : {}, courses: [], confidence: ok ? "medium" : "low", notes: ok ? [] : ["This does not look like an APS certificate — set APS status manually if it is."] };
}

export function parseByType(type: string, text: string): ExtractedData {
  switch (type) {
    case "ielts":
      return parseIelts(text);
    case "toefl":
      return parseToefl(text);
    case "german":
      return parseGerman(text);
    case "gre":
      return parseGre(text);
    case "aps":
      return parseAps(text);
    case "transcript":
    case "degree":
      return parseTranscript(text);
    default:
      return { fields: {}, courses: [], confidence: "high", notes: ["Stored for your application checklist — nothing to extract."] };
  }
}

function roman(r: string) {
  const map: Record<string, number> = { I: 1, V: 5, X: 10 };
  let n = 0;
  for (let i = 0; i < r.length; i++) {
    const a = map[r[i].toUpperCase()] ?? 0;
    const b = map[r[i + 1]?.toUpperCase()] ?? 0;
    n += a < b ? -a : a;
  }
  return n || null;
}

function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && !(typeof v === "number" && Number.isNaN(v)))) as T;
}
