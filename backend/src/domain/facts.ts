/**
 * Facts that apply across all programs. Each carries its source and the date it
 * was last checked so the UI can show provenance. Update here when rules change.
 */
export const FACTS_CHECKED = "2026-12-05";

export const FACTS = {
  blockedAccount: {
    yearly: 11904,
    monthly: 992,
    text: "Student visa applicants must show €11,904 per year (€992 per month), usually via a blocked account (Sperrkonto).",
    source: "https://www.auswaertiges-amt.de/en/sperrkonto/388600",
  },
  aps: {
    countries: ["India", "China", "Vietnam", "Mongolia"],
    text: "Applicants with an Indian (also Chinese, Vietnamese, Mongolian) degree need an APS certificate before universities will process the application and before the visa.",
    source: "https://aps-india.de/",
  },
  dmat: {
    text: "From the summer semester 2027 intake, APS India requires the Digital Master Test (dMAT) for Master's applicants from selected fields of study. Check the official list for your field.",
    source: "https://aps-india.de/faqs/",
  },
  tuition: {
    text: "Most public universities charge only a semester contribution. Baden-Württemberg charges non-EU students €1,500 per semester; TUM charges €4,000–6,000 per semester for most master's programs (rising for WS 2027/28).",
    source: "https://www.tum.de/en/studies/tuition-fees",
  },
  ects: {
    text: "A full-time academic year is 60 ECTS. Foreign credits are converted proportionally: course ECTS = course credits × (60 × years of study ÷ total credits of the degree). This is an estimate — the university's own evaluation is binding.",
    source: "https://ec.europa.eu/education/ects/users-guide/",
  },
  bavarianFormula: {
    text: "Foreign grades are converted with the modified Bavarian formula: German grade = 1 + 3 × (best possible − your grade) ÷ (best possible − minimum pass). 1.0 is best, 4.0 is the lowest pass.",
    source: "https://www.kmk.org/",
  },
  uniAssist: {
    text: "Many universities have uni-assist pre-check foreign certificates and issue a VPD (preliminary review documentation). Processing takes several weeks; apply at least 6–8 weeks before the deadline.",
    source: "https://www.uni-assist.de/en/",
  },
} as const;

export const REQUIRED_DOCUMENTS = [
  { type: "transcript", label: "Bachelor's transcripts / mark sheets (all semesters)", essential: true },
  { type: "degree", label: "Bachelor's degree certificate or provisional certificate", essential: true },
  { type: "ielts", label: "English test (IELTS / TOEFL) for English-taught programs", essential: true },
  { type: "aps", label: "APS certificate (Indian, Chinese, Vietnamese, Mongolian degrees)", essential: true },
  { type: "cv", label: "CV in tabular (Europass-style) format", essential: true },
  { type: "sop", label: "Statement of purpose / motivation letter", essential: true },
  { type: "lor", label: "Letters of recommendation (often 2)", essential: false },
  { type: "passport", label: "Passport copy", essential: true },
  { type: "german", label: "German certificate (TestDaF / DSH / Goethe) for German-taught programs", essential: false },
  { type: "gre", label: "GRE score report (only where required)", essential: false },
  { type: "module_handbook", label: "Course descriptions / syllabus (for curricular analysis)", essential: false },
] as const;

export type DocumentType = (typeof REQUIRED_DOCUMENTS)[number]["type"] | "toefl" | "other";

export const DOCUMENT_TYPES: { value: DocumentType; label: string }[] = [
  { value: "transcript", label: "Transcript / mark sheet" },
  { value: "degree", label: "Degree certificate" },
  { value: "ielts", label: "IELTS score report" },
  { value: "toefl", label: "TOEFL score report" },
  { value: "german", label: "German language certificate" },
  { value: "aps", label: "APS certificate" },
  { value: "gre", label: "GRE score report" },
  { value: "cv", label: "CV / résumé" },
  { value: "sop", label: "Statement of purpose" },
  { value: "lor", label: "Letter of recommendation" },
  { value: "passport", label: "Passport" },
  { value: "module_handbook", label: "Course descriptions / syllabus" },
  { value: "other", label: "Other" },
];
