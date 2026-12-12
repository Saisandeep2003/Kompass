import { describe, expect, it } from "vitest";
import { areaEcts, ectsFactor, germanGrade, totalEcts, type AcademicProfile } from "../src/domain/academics";
import { classifyCourse } from "../src/domain/areas";
import { evaluate, type ApplicantProfile, type ProgramForMatch } from "../src/domain/matching";
import { parseIelts, parseTranscript } from "../src/domain/parsers";

const academic: AcademicProfile = {
  degreeCountry: "India",
  degreeName: "B.Tech",
  degreeField: "computer_science",
  degreeYears: 4,
  totalCredits: 160,
  creditSystem: "proportional",
  gradeValue: 8.4,
  gradeMax: 10,
  gradeMin: 4,
  courses: [
    { name: "Engineering Mathematics I", credits: 4 },
    { name: "Engineering Mathematics II", credits: 4 },
    { name: "Probability and Statistics", credits: 4 },
    { name: "Data Structures", credits: 4 },
    { name: "Design and Analysis of Algorithms", credits: 4 },
    { name: "Operating Systems", credits: 4 },
    { name: "Database Management Systems", credits: 4 },
    { name: "Computer Networks", credits: 4 },
    { name: "Digital Logic Design", credits: 3 },
    { name: "Major Project", credits: 8 },
  ],
};

const applicant: ApplicantProfile = {
  ...academic,
  ieltsOverall: 7,
  ieltsMinBand: 6.5,
  toeflTotal: null,
  germanLevel: "A2",
  englishMediumDegree: true,
  apsStatus: "received",
  greTotal: null,
  workExperienceMonths: 0,
};

describe("ECTS conversion", () => {
  it("uses 60 ECTS per year proportionally", () => {
    expect(ectsFactor(academic)).toBe(1.5);
    expect(totalEcts(academic)).toBe(240);
  });
  it("buckets course credits into subject areas", () => {
    const a = areaEcts(academic);
    expect(a.mathematics).toBe(18); // 12 credits × 1.5
    expect(a.computer_science).toBe(30); // 20 credits × 1.5
    expect(a.electrical).toBe(4.5);
    expect(a.project).toBe(12);
  });
  it("handles ECTS and US semester credit systems", () => {
    expect(totalEcts({ ...academic, creditSystem: "ects", totalCredits: 180 })).toBe(180);
    expect(totalEcts({ ...academic, creditSystem: "us_semester", totalCredits: 120 })).toBe(240);
  });
});

describe("Modified Bavarian formula", () => {
  it("converts a 10-point CGPA", () => {
    // 1 + 3 × (10 − 8.4) / (10 − 4) = 1.8
    expect(germanGrade(8.4, 10, 4)).toBe(1.8);
  });
  it("converts percentages and truncates to one decimal", () => {
    // 1 + 3 × (100 − 72) / 60 = 2.4
    expect(germanGrade(72, 100, 40)).toBe(2.4);
    expect(germanGrade(100, 100, 40)).toBe(1);
  });
});

describe("Course classifier", () => {
  it.each([
    ["Linear Algebra and Calculus", "mathematics"],
    ["Machine Learning", "computer_science"],
    ["Signals and Systems", "electrical"],
    ["Thermodynamics", "mechanical"],
    ["Technical Communication Skills", "humanities"],
    ["Capstone Project", "project"],
  ])("%s → %s", (name, area) => expect(classifyCourse(name)).toBe(area));
});

describe("Matching engine", () => {
  const program: ProgramForMatch = {
    id: "p1",
    language: "English",
    tuitionPerSemester: 0,
    requirements: {
      minTotalEcts: 180,
      areaMinimums: [
        { area: "mathematics", ects: 30 },
        { area: "computer_science", ects: 25 },
      ],
      maxGermanGrade: 2.5,
      competitiveGrade: 2.0,
      minIelts: 6.5,
      minIeltsBand: 6.0,
      minToefl: 88,
      minGerman: null,
      greRequired: false,
      minWorkMonths: 0,
      relatedFields: ["computer_science"],
    },
  };

  it("flags the mathematics ECTS gap as a blocker and keeps others met", () => {
    const r = evaluate(applicant, program);
    const math = r.checks.find((c) => c.key === "area_mathematics")!;
    expect(math.met).toBe(false);
    expect(math.severity).toBe("blocker"); // 12 ECTS short of 30 (>25%)
    expect(r.checks.find((c) => c.key === "english")!.met).toBe(true);
    expect(r.checks.find((c) => c.key === "grade")!.met).toBe(true);
    expect(r.status).toBe("unlikely");
  });

  it("is a strong match once the gap is closed", () => {
    const better = { ...applicant, courses: [...applicant.courses, { name: "Numerical Methods", credits: 4 }, { name: "Discrete Mathematics", credits: 4 }] };
    const r = evaluate(better, program);
    expect(r.blockers).toBe(0);
    expect(r.status).toBe("strong");
  });

  it("treats a missing APS certificate as fixable for Indian degrees", () => {
    const r = evaluate({ ...applicant, apsStatus: "none" }, { ...program, requirements: { ...program.requirements, areaMinimums: [] } });
    const aps = r.checks.find((c) => c.key === "aps")!;
    expect(aps.met).toBe(false);
    expect(aps.severity).toBe("fixable");
    expect(r.status).toBe("gaps");
  });

  it("requires German for German-taught programs", () => {
    const r = evaluate(applicant, { ...program, language: "German", requirements: { ...program.requirements, areaMinimums: [], minGerman: "C1" } });
    expect(r.checks.find((c) => c.key === "german")!.met).toBe(false);
  });
});

describe("Parsers", () => {
  it("reads an IELTS TRF text", () => {
    const r = parseIelts("Test Report Form Listening 7.5 Reading 8.0 Writing 6.5 Speaking 7.0 Overall Band Score 7.5 CEFR C1");
    expect(r.fields).toMatchObject({ ieltsOverall: 7.5, ieltsListening: 7.5, ieltsReading: 8, ieltsWriting: 6.5, ieltsSpeaking: 7 });
  });
  it("reads course rows and CGPA from a transcript", () => {
    const text = `Bachelor of Technology in Computer Science
Semester I
MA101 Engineering Mathematics I 4 A
CS101 Programming in C 3 A+
Semester II
CS201 Data Structures 4 B+
Total Credits: 160
CGPA: 8.42`;
    const r = parseTranscript(text);
    expect(r.fields.gradeValue).toBe(8.42);
    expect(r.fields.totalCredits).toBe(160);
    expect(r.courses).toHaveLength(3);
    expect(r.courses[0]).toMatchObject({ name: "Engineering Mathematics I", credits: 4, grade: "A", semester: 1 });
    expect(r.courses[2].semester).toBe(2);
  });
});
