/**
 * Shapes returned by the Kompass backend API (JSON — dates arrive as ISO strings).
 * Mirrors backend/src/db/schema.ts and backend/src/services/workspace.ts.
 */
import type { AreaEcts } from "./domain/academics";
import type { Area } from "./domain/areas";
import type { ApplicantProfile, MatchResult, ProgramRequirements } from "./domain/matching";

export interface User {
  id: string;
  name: string;
  email: string;
  role: "user" | "admin";
}

export interface Profile {
  userId: string;
  degreeCountry: string;
  degreeName: string;
  degreeField: string | null;
  university: string;
  degreeYears: number;
  totalCredits: number | null;
  creditSystem: "proportional" | "ects" | "us_semester";
  gradeValue: number | null;
  gradeMax: number | null;
  gradeMin: number | null;
  ieltsOverall: number | null;
  ieltsListening: number | null;
  ieltsReading: number | null;
  ieltsWriting: number | null;
  ieltsSpeaking: number | null;
  toeflTotal: number | null;
  germanLevel: string | null;
  englishMediumDegree: boolean;
  apsStatus: "none" | "applied" | "received";
  greTotal: number | null;
  workExperienceMonths: number;
  targetIntake: string;
}

export interface CourseRow {
  id: string;
  name: string;
  credits: number;
  grade: string | null;
  area: string | null;
  semester: number | null;
}

export interface ExtractedData {
  fields: Record<string, string | number>;
  courses: { name: string; credits: number; grade?: string | null; semester?: number | null }[];
  confidence: "high" | "medium" | "low";
  notes: string[];
}

export interface DocumentRow {
  id: string;
  type: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  extracted: ExtractedData | null;
  extractionMethod: string | null;
  error: string | null;
  createdAt: string;
}

export interface Application {
  id: string;
  programId: string;
  stage: "shortlisted" | "preparing" | "submitted" | "admitted" | "rejected";
  notes: string;
  checklist: Record<string, boolean>;
}

export interface University {
  id: string;
  slug: string;
  name: string;
  englishName: string;
  city: string;
  state: string;
  stateCode: string;
  type: string;
  sponsor: string;
  website: string;
  admissionUrl: string;
  linkStatus: string;
  applicationRoute: string;
  tuitionNonEu: string;
  notes: string;
  lastVerified: string | null;
  portalStatus: number | null;
  portalCheckedAt: string | null;
  portalChangedAt: string | null;
}

export interface Program {
  id: string;
  universityId: string;
  name: string;
  degree: string;
  field: Area;
  language: string;
  semesters: number;
  intakes: string;
  deadlineNonEu: string;
  tuitionPerSemester: number;
  url: string;
  verified: string[];
  requirements: ProgramRequirements;
  university: University;
}

export type MatchRow = MatchResult & { program: Program };

export interface GapSummary {
  key: string;
  label: string;
  programs: number;
  severity: "blocker" | "fixable" | "advisory";
  example: { have: string; need: string };
}

export interface Action {
  title: string;
  body: string;
  href: string;
  priority: number;
}

export interface Workspace {
  profile: Profile;
  courses: CourseRow[];
  documents: DocumentRow[];
  applications: Application[];
  applicant: ApplicantProfile;
  matches: MatchRow[];
  totals: { ects: number | null; areas: AreaEcts; germanGrade: number | null };
  completeness: { pct: number; items: { key: string; label: string; done: boolean }[] };
  insights: { gaps: GapSummary[]; actions: Action[] };
  features: { ai: boolean; notion: boolean };
}
