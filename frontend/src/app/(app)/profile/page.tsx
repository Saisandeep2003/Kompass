import { ProfileForm, type CourseState, type ProfileState } from "@/components/profile-form";
import { PageHeader } from "@/components/ui";
import { getWorkspace } from "@/lib/api";

export const metadata = { title: "Academic profile" };

export default async function ProfilePage() {
  const ws = await getWorkspace();
  const p = ws.profile;
  const initial: ProfileState = {
    degreeCountry: p.degreeCountry,
    degreeName: p.degreeName,
    degreeField: ws.applicant.degreeField,
    university: p.university,
    degreeYears: p.degreeYears,
    totalCredits: p.totalCredits,
    creditSystem: p.creditSystem,
    gradeValue: p.gradeValue,
    gradeMax: p.gradeMax,
    gradeMin: p.gradeMin,
    ieltsOverall: p.ieltsOverall,
    ieltsListening: p.ieltsListening,
    ieltsReading: p.ieltsReading,
    ieltsWriting: p.ieltsWriting,
    ieltsSpeaking: p.ieltsSpeaking,
    toeflTotal: p.toeflTotal,
    germanLevel: ws.applicant.germanLevel,
    englishMediumDegree: p.englishMediumDegree,
    apsStatus: p.apsStatus,
    greTotal: p.greTotal,
    workExperienceMonths: p.workExperienceMonths,
    targetIntake: p.targetIntake,
  };
  const courses: CourseState[] = ws.applicant.courses.map((c) => ({ name: c.name, credits: c.credits, grade: c.grade ?? null, area: c.area ?? null, semester: c.semester ?? null }));
  return (
    <>
      <PageHeader
        eyebrow="Academic profile"
        title="Your file, in German terms."
        description="Edit anything the extractor got wrong. Grade, ECTS and subject totals recalculate live; matches update when you save."
      />
      <ProfileForm initial={initial} initialCourses={courses} />
    </>
  );
}
