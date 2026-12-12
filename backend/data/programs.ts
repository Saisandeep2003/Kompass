/**
 * Seed catalogue of popular English-taught master's programs.
 *
 * IMPORTANT — data provenance:
 *  - `deadlineNonEu` / `tuitionPerSemester` / application facts marked in `verified`
 *    were checked against official university or DAAD pages in December 2026.
 *  - Numeric entry requirements (ECTS minimums, grade cutoffs, IELTS) are INDICATIVE
 *    values based on each program's typical published requirements. They are shown in
 *    the UI with an "indicative — verify" badge and a link to the official page.
 *    Admins should confirm them against the current admission regulations
 *    (Zulassungssatzung) before relying on them.
 */
import type { ProgramRequirements } from "../src/domain/matching";

export interface ProgramSeed {
  uniSlug: string;
  name: string;
  degree: string;
  field: ProgramRequirements["relatedFields"][number];
  language: "English" | "German" | "English/German";
  semesters: number;
  intakes: "Winter" | "Summer" | "Winter & Summer";
  deadlineNonEu: string;
  tuitionPerSemester: number; // EUR, excl. semester contribution
  url: string;
  verified: string[]; // which facts are verified
  requirements: ProgramRequirements;
}

const base = (r: Partial<ProgramRequirements>): ProgramRequirements => ({
  minTotalEcts: 180,
  areaMinimums: [],
  maxGermanGrade: null,
  competitiveGrade: 2.5,
  minIelts: 6.5,
  minIeltsBand: null,
  minToefl: 88,
  minGerman: null,
  greRequired: false,
  minWorkMonths: 0,
  relatedFields: [],
  acceptsMoi: false,
  ...r,
});

const CS = (math: number, cs: number) => [
  { area: "mathematics" as const, ects: math },
  { area: "computer_science" as const, ects: cs },
];

const TUM = "https://www.tum.de/en/studies/application/master/application-master";
const RWTH = "https://www.rwth-aachen.de/";
const KIT = "https://www.intl.kit.edu/istudies/9074.php";
const STU = "https://www.uni-stuttgart.de/en/study/application/master/";
const TUDA = "https://www.tu-darmstadt.de/studieren/studieninteressierte/internationale_studieninteressierte/bewerbung_und_zulassung_international/index.en.jsp";
const TUD = "https://tud.de/application";
const TUC = "https://www.tu-chemnitz.de/studienbewerbung/bew_bamala.php.en";
const BTU = "https://www.b-tu.de/en/study/before-studying/application-admission-enrollment/master-degree-programmes/8-m-foreign-education-foreign-citizen";
const UDE = "https://www.uni-due.de/international/application.php";
const FAU = "https://www.fau.eu/studying/international-students/application-and-enrollment-for-international-applicants/applying-for-a-masters-degree-program-as-an-international-student";
const LMU = "https://www.lmu.de/en/study/degree-students/applications-for-admission/guidelines-and-faqs/guide-to-applying-for-a-masters-degree/";
const HD = "https://uni-heidelberg.de/en/study/application-enrolment/starting-your-degree-course-in-the-first-academic-semester/masters-degree-programmes-with-access-restrictions";

export const PROGRAMS: ProgramSeed[] = [
  // ---------------- TUM (tuition €4,000–6,000 for non-EU since WS 2024/25)
  { uniSlug: "technical-university-of-munich", name: "Informatics", degree: "M.Sc.", field: "computer_science", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "31 May (winter) · 30 Nov (summer) — check program page", tuitionPerSemester: 6000, url: TUM, verified: ["Aptitude assessment procedure", "Non-EU tuition €4,000/€6,000 per semester"],
    requirements: base({ minTotalEcts: 180, areaMinimums: CS(30, 60), competitiveGrade: 1.9, relatedFields: ["computer_science"] }) },
  { uniSlug: "technical-university-of-munich", name: "Data Engineering and Analytics", degree: "M.Sc.", field: "computer_science", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "31 May — check program page", tuitionPerSemester: 6000, url: TUM, verified: ["Aptitude assessment procedure", "Non-EU tuition applies"],
    requirements: base({ areaMinimums: CS(30, 50), competitiveGrade: 1.9, relatedFields: ["computer_science", "mathematics"] }) },
  { uniSlug: "technical-university-of-munich", name: "Mechanical Engineering", degree: "M.Sc.", field: "mechanical", language: "English/German", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "31 May (winter) · 30 Nov (summer) — check program page", tuitionPerSemester: 6000, url: TUM, verified: ["Aptitude assessment procedure"],
    requirements: base({ minTotalEcts: 210, areaMinimums: [{ area: "mathematics", ects: 25 }, { area: "mechanical", ects: 60 }], competitiveGrade: 2.0, relatedFields: ["mechanical"] }) },
  { uniSlug: "technical-university-of-munich", name: "Electrical and Computer Engineering", degree: "M.Sc.", field: "electrical", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "31 May (winter) · 30 Nov (summer) — check program page", tuitionPerSemester: 6000, url: TUM, verified: ["Aptitude assessment procedure"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 25 }, { area: "electrical", ects: 50 }], competitiveGrade: 2.0, relatedFields: ["electrical", "computer_science"] }) },
  { uniSlug: "technical-university-of-munich", name: "Management", degree: "M.Sc.", field: "business", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "31 May (winter) · 30 Nov (summer) — check program page", tuitionPerSemester: 6000, url: TUM, verified: ["Aptitude assessment procedure"],
    requirements: base({ areaMinimums: [{ area: "business", ects: 30 }, { area: "mathematics", ects: 15 }], competitiveGrade: 2.0, minIelts: 7.0, minToefl: 100, relatedFields: ["business", "economics", "mechanical", "electrical", "computer_science"] }) },

  // ---------------- RWTH Aachen (non-EU deadline 1 March / 1 September — verified)
  { uniSlug: "rwth-aachen-university", name: "Data Science", degree: "M.Sc.", field: "computer_science", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "1 March (winter) · 1 September (summer)", tuitionPerSemester: 0, url: RWTH, verified: ["Non-EU deadlines 1 Mar / 1 Sep", "English B2+ required, no German required"],
    requirements: base({ areaMinimums: CS(30, 40), greRequired: true, competitiveGrade: 2.3, relatedFields: ["computer_science", "mathematics"] }) },
  { uniSlug: "rwth-aachen-university", name: "Software Systems Engineering", degree: "M.Sc.", field: "computer_science", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "1 March (winter) · 1 September (summer)", tuitionPerSemester: 0, url: RWTH, verified: ["Open admission (no NC)", "Formal requirements checked by International Office"],
    requirements: base({ areaMinimums: CS(25, 60), greRequired: true, competitiveGrade: 2.5, relatedFields: ["computer_science"] }) },
  { uniSlug: "rwth-aachen-university", name: "Automotive Engineering", degree: "M.Sc.", field: "mechanical", language: "English", semesters: 3, intakes: "Winter",
    deadlineNonEu: "1 December – 1 March", tuitionPerSemester: 0, url: RWTH, verified: ["Non-EU application 1 Dec – 1 Mar", "No tuition fees"],
    requirements: base({ minTotalEcts: 210, areaMinimums: [{ area: "mathematics", ects: 25 }, { area: "mechanical", ects: 60 }], competitiveGrade: 2.3, relatedFields: ["mechanical"] }) },
  { uniSlug: "rwth-aachen-university", name: "Robotic Systems Engineering (RWTH International Academy)", degree: "M.Sc.", field: "mechanical", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "2 December – 1 March", tuitionPerSemester: 5500, url: "https://www.academy.rwth-aachen.de/en/programs/masters-degree-programs/your-way-to-us", verified: ["Non-EU application 2 Dec – 1 Mar", "Tuition €22,000 total (private-law program)"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 20 }], competitiveGrade: 2.7, minIelts: 6.0, relatedFields: ["mechanical", "electrical", "computer_science"] }) },

  // ---------------- KIT (Baden-Württemberg €1,500 non-EU tuition)
  { uniSlug: "karlsruhe-institute-of-technology", name: "Mathematics", degree: "M.Sc.", field: "mathematics", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "31 March (winter) · 30 September (summer) for unrestricted master's", tuitionPerSemester: 1500, url: KIT, verified: ["KIT deadlines for unrestricted master's", "BW non-EU tuition €1,500"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 70 }], competitiveGrade: 2.5, relatedFields: ["mathematics"] }) },
  { uniSlug: "karlsruhe-institute-of-technology", name: "Mechanical Engineering (International)", degree: "M.Sc.", field: "mechanical", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "15 January (restricted programs) — check program page", tuitionPerSemester: 1500, url: KIT, verified: ["KIT deadline for restricted (NC) master's", "BW non-EU tuition €1,500"],
    requirements: base({ minTotalEcts: 210, areaMinimums: [{ area: "mathematics", ects: 25 }, { area: "mechanical", ects: 60 }], competitiveGrade: 2.3, relatedFields: ["mechanical"] }) },

  // ---------------- University of Stuttgart (BW tuition)
  { uniSlug: "university-of-stuttgart", name: "INFOTECH – Information Technology", degree: "M.Sc.", field: "electrical", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "International programs have special deadlines — check program page", tuitionPerSemester: 1500, url: STU, verified: ["120 ECTS program blending CS and electronics", "BW non-EU tuition €1,500"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 20 }, { area: "electrical", ects: 30 }, { area: "computer_science", ects: 20 }], competitiveGrade: 2.5, relatedFields: ["electrical", "computer_science"] }) },
  { uniSlug: "university-of-stuttgart", name: "Electrical Engineering", degree: "M.Sc.", field: "electrical", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "15 July (summer intake) · check page for winter", tuitionPerSemester: 1500, url: STU, verified: ["Taught entirely in English", "BW non-EU tuition €1,500"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 25 }, { area: "electrical", ects: 50 }], competitiveGrade: 2.5, relatedFields: ["electrical"] }) },
  { uniSlug: "university-of-stuttgart", name: "Materials Science", degree: "M.Sc.", field: "materials", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "Check program page", tuitionPerSemester: 1500, url: STU, verified: ["Requires bachelor's in materials science or similar"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 20 }, { area: "materials", ects: 20 }], competitiveGrade: 2.7, relatedFields: ["materials", "mechanical", "physics", "chemistry"] }) },
  { uniSlug: "university-of-stuttgart", name: "Computational Linguistics", degree: "M.Sc.", field: "computer_science", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "Check program page", tuitionPerSemester: 1500, url: STU, verified: ["Program application page exists"],
    requirements: base({ areaMinimums: [{ area: "computer_science", ects: 20 }], competitiveGrade: 2.5, relatedFields: ["computer_science", "humanities", "mathematics"] }) },

  // ---------------- TU Darmstadt (no tuition)
  { uniSlug: "technical-university-of-darmstadt", name: "Mathematics", degree: "M.Sc.", field: "mathematics", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "31 August (winter) · 1 March (summer)", tuitionPerSemester: 0, url: TUDA, verified: ["Deadlines 31 Aug / 1 Mar", "No tuition fees"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 70 }], competitiveGrade: 2.5, relatedFields: ["mathematics"] }) },
  { uniSlug: "technical-university-of-darmstadt", name: "Materials Science", degree: "M.Sc.", field: "materials", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "31 August (paper documents incl. Online Self Assessment)", tuitionPerSemester: 0, url: TUDA, verified: ["English C1 required", "Online Self Assessment required", "No tuition fees"],
    requirements: base({ minIelts: 7.0, minToefl: 95, areaMinimums: [{ area: "materials", ects: 20 }], competitiveGrade: 2.7, relatedFields: ["materials", "physics", "chemistry", "mechanical"] }) },
  { uniSlug: "technical-university-of-darmstadt", name: "Aerospace Engineering", degree: "M.Sc.", field: "mechanical", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "Application opens 1 March for international applicants", tuitionPerSemester: 0, url: TUDA, verified: ["Early application window for international applicants", "Online Self Assessment"],
    requirements: base({ minTotalEcts: 180, areaMinimums: [{ area: "mathematics", ects: 25 }, { area: "mechanical", ects: 50 }], competitiveGrade: 2.5, relatedFields: ["mechanical"] }) },

  // ---------------- TU Dresden (uni-assist, APS)
  { uniSlug: "tud-dresden-university-of-technology", name: "Distributed Systems Engineering", degree: "M.Sc.", field: "computer_science", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "1 April – 31 May (via uni-assist)", tuitionPerSemester: 0, url: TUD, verified: ["Applications via uni-assist", "APS required for Indian degrees", "Aptitude assessment"],
    requirements: base({ areaMinimums: CS(20, 50), competitiveGrade: 2.5, relatedFields: ["computer_science"] }) },
  { uniSlug: "tud-dresden-university-of-technology", name: "Nanoelectronic Systems", degree: "M.Sc.", field: "electrical", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "1 April – 31 May (via uni-assist)", tuitionPerSemester: 0, url: TUD, verified: ["Applications via uni-assist"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 20 }, { area: "electrical", ects: 40 }], competitiveGrade: 2.5, relatedFields: ["electrical", "physics"] }) },
  { uniSlug: "tud-dresden-university-of-technology", name: "Hydro Science and Engineering", degree: "M.Sc.", field: "civil", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "Via uni-assist — check program page", tuitionPerSemester: 0, url: TUD, verified: ["Foreign degrees apply via uni-assist"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 15 }, { area: "civil", ects: 30 }], competitiveGrade: 2.7, relatedFields: ["civil"] }) },

  // ---------------- TU Chemnitz (no tuition)
  { uniSlug: "chemnitz-university-of-technology", name: "Embedded Systems", degree: "M.Sc.", field: "electrical", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "15 July (via uni-assist)", tuitionPerSemester: 0, url: TUC, verified: ["Deadline 15 July", "No tuition fees", "Taught 100% in English"],
    requirements: base({ minIelts: 6.0, minToefl: 80, areaMinimums: [{ area: "electrical", ects: 30 }, { area: "computer_science", ects: 15 }], competitiveGrade: 2.8, relatedFields: ["electrical", "computer_science"] }) },
  { uniSlug: "chemnitz-university-of-technology", name: "Automotive Software Engineering", degree: "M.Sc.", field: "computer_science", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "Apply via EduApplication portal — check page", tuitionPerSemester: 0, url: TUC, verified: ["Applies via EduApplication portal"],
    requirements: base({ minIelts: 6.0, minToefl: 80, areaMinimums: CS(15, 40), competitiveGrade: 2.8, relatedFields: ["computer_science", "electrical"] }) },
  { uniSlug: "chemnitz-university-of-technology", name: "Web Engineering", degree: "M.Sc.", field: "computer_science", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "Apply via EduApplication portal — check page", tuitionPerSemester: 0, url: TUC, verified: ["Applies via EduApplication portal"],
    requirements: base({ minIelts: 6.0, minToefl: 80, areaMinimums: CS(10, 40), competitiveGrade: 3.0, relatedFields: ["computer_science"] }) },
  { uniSlug: "chemnitz-university-of-technology", name: "Advanced Manufacturing", degree: "M.Sc.", field: "mechanical", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "Apply via EduApplication portal — check page", tuitionPerSemester: 0, url: TUC, verified: ["Applies via EduApplication portal"],
    requirements: base({ minIelts: 6.0, minToefl: 80, areaMinimums: [{ area: "mathematics", ects: 15 }, { area: "mechanical", ects: 40 }], competitiveGrade: 3.0, relatedFields: ["mechanical"] }) },

  // ---------------- BTU Cottbus-Senftenberg
  { uniSlug: "btu-cottbus-senftenberg", name: "Cyber Security", degree: "M.Sc.", field: "computer_science", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "15 May (via uni-assist)", tuitionPerSemester: 0, url: BTU, verified: ["International master's deadline 15 May"],
    requirements: base({ areaMinimums: CS(15, 40), competitiveGrade: 2.8, relatedFields: ["computer_science", "electrical"] }) },
  { uniSlug: "btu-cottbus-senftenberg", name: "Power Engineering", degree: "M.Sc.", field: "electrical", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "15 May (via uni-assist)", tuitionPerSemester: 0, url: BTU, verified: ["International master's deadline 15 May"],
    requirements: base({ areaMinimums: [{ area: "electrical", ects: 30 }], competitiveGrade: 3.0, relatedFields: ["electrical", "mechanical"] }) },
  { uniSlug: "btu-cottbus-senftenberg", name: "Environmental and Resource Management", degree: "M.Sc.", field: "civil", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "15 May (via uni-assist)", tuitionPerSemester: 0, url: BTU, verified: ["International master's deadline 15 May"],
    requirements: base({ competitiveGrade: 3.0, relatedFields: ["civil", "biology", "chemistry", "economics"] }) },

  // ---------------- Leibniz University Hannover (uni-assist VPD)
  { uniSlug: "leibniz-university-hannover", name: "Computer Science", degree: "M.Sc.", field: "computer_science", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "31 May (winter) · 30 November (summer) — VPD via uni-assist", tuitionPerSemester: 0, url: "https://www.uni-hannover.de/en/", verified: ["Non-EU applicants apply with a uni-assist VPD"],
    requirements: base({ areaMinimums: CS(25, 50), competitiveGrade: 2.5, relatedFields: ["computer_science"] }) },
  { uniSlug: "leibniz-university-hannover", name: "Mechanical Engineering", degree: "M.Sc.", field: "mechanical", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "31 May (winter) · 30 November (summer) — VPD via uni-assist", tuitionPerSemester: 0, url: "https://www.uni-hannover.de/en/", verified: ["Non-EU applicants apply with a uni-assist VPD"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 20 }, { area: "mechanical", ects: 50 }], competitiveGrade: 2.7, relatedFields: ["mechanical"] }) },

  // ---------------- University of Duisburg-Essen (ISE programs, direct)
  { uniSlug: "university-of-duisburg-essen", name: "Computational Mechanics (ISE)", degree: "M.Sc.", field: "mechanical", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "Apply directly via UDE portal — check page", tuitionPerSemester: 0, url: UDE, verified: ["ISE master's apply directly, not via uni-assist", "No tuition fees"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 20 }, { area: "mechanical", ects: 30 }], competitiveGrade: 3.0, minIelts: 6.0, relatedFields: ["mechanical", "civil"] }) },
  { uniSlug: "university-of-duisburg-essen", name: "Mechanical Engineering (ISE)", degree: "M.Sc.", field: "mechanical", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "Apply directly via UDE portal — check page", tuitionPerSemester: 0, url: UDE, verified: ["No tuition fees"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 20 }, { area: "mechanical", ects: 40 }], competitiveGrade: 3.0, minIelts: 6.0, relatedFields: ["mechanical"] }) },

  // ---------------- FAU
  { uniSlug: "fau-erlangen-nuernberg", name: "Artificial Intelligence", degree: "M.Sc.", field: "computer_science", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "Check program page (admission test)", tuitionPerSemester: 0, url: FAU, verified: ["APS required for Indian bachelor's", "Admission test"],
    requirements: base({ areaMinimums: CS(30, 50), competitiveGrade: 2.3, relatedFields: ["computer_science", "mathematics"] }) },
  { uniSlug: "fau-erlangen-nuernberg", name: "Physics", degree: "M.Sc.", field: "physics", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "Check program page", tuitionPerSemester: 0, url: FAU, verified: ["Courses held in English"],
    requirements: base({ areaMinimums: [{ area: "physics", ects: 60 }, { area: "mathematics", ects: 20 }], competitiveGrade: 2.5, relatedFields: ["physics"] }) },

  // ---------------- LMU & Heidelberg
  { uniSlug: "lmu-munich", name: "Economics", degree: "M.Sc.", field: "economics", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "Program deadline + International Office registration by 15 July", tuitionPerSemester: 0, url: LMU, verified: ["Apply to program AND International Office"],
    requirements: base({ minIelts: 7.0, minToefl: 95, areaMinimums: [{ area: "economics", ects: 40 }, { area: "mathematics", ects: 15 }], competitiveGrade: 2.0, relatedFields: ["economics", "business", "mathematics"] }) },
  { uniSlug: "heidelberg-university", name: "Scientific Computing", degree: "M.Sc.", field: "mathematics", language: "English", semesters: 4, intakes: "Winter & Summer",
    deadlineNonEu: "Check program page (heiCO)", tuitionPerSemester: 1500, url: HD, verified: ["All Heidelberg master's are access-restricted", "BW non-EU tuition €1,500"],
    requirements: base({ areaMinimums: [{ area: "mathematics", ects: 30 }, { area: "computer_science", ects: 15 }], competitiveGrade: 2.3, relatedFields: ["mathematics", "computer_science", "physics"] }) },

  // ---------------- Universities of applied sciences
  { uniSlug: "darmstadt-university-of-applied-sciences", name: "Media, Technology & Society", degree: "M.A.", field: "humanities", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "Via uni-assist + document-based aptitude test", tuitionPerSemester: 0, url: "https://h-da.de/en/application", verified: ["Two-level application: formal + aptitude test"],
    requirements: base({ competitiveGrade: 2.7, relatedFields: ["humanities", "business", "computer_science"] }) },
  { uniSlug: "tu-bergakademie-freiberg", name: "Technology and Application of Inorganic Engineering Materials (TAIEM)", degree: "M.Sc.", field: "materials", language: "English", semesters: 4, intakes: "Winter",
    deadlineNonEu: "Check program page", tuitionPerSemester: 0, url: "https://tu-freiberg.de/en/apply-master", verified: ["English-taught master's at TUBAF"],
    requirements: base({ minIelts: 6.0, areaMinimums: [{ area: "materials", ects: 15 }], competitiveGrade: 3.0, relatedFields: ["materials", "chemistry", "mechanical"] }) },
];
