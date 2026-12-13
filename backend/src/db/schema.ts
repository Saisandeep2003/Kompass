import { boolean, index, integer, jsonb, pgTable, real, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { ProgramRequirements } from "../domain/matching";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["user", "admin"] }).notNull().default("user"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email)],
).enableRLS();

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // random token id (jti)
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
).enableRLS();

export const profiles = pgTable("profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  degreeCountry: text("degree_country").notNull().default("India"),
  degreeName: text("degree_name").notNull().default(""),
  degreeField: text("degree_field"),
  university: text("university").notNull().default(""),
  degreeYears: integer("degree_years").notNull().default(4),
  totalCredits: real("total_credits"),
  creditSystem: text("credit_system", { enum: ["proportional", "ects", "us_semester"] }).notNull().default("proportional"),
  gradeValue: real("grade_value"),
  gradeMax: real("grade_max").default(10),
  gradeMin: real("grade_min").default(4),
  ieltsOverall: real("ielts_overall"),
  ieltsListening: real("ielts_listening"),
  ieltsReading: real("ielts_reading"),
  ieltsWriting: real("ielts_writing"),
  ieltsSpeaking: real("ielts_speaking"),
  toeflTotal: integer("toefl_total"),
  germanLevel: text("german_level"),
  englishMediumDegree: boolean("english_medium_degree").notNull().default(false),
  apsStatus: text("aps_status", { enum: ["none", "applied", "received"] }).notNull().default("none"),
  greTotal: integer("gre_total"),
  workExperienceMonths: integer("work_experience_months").notNull().default(0),
  targetIntake: text("target_intake").notNull().default("Winter 2027/28"),
  preferredFields: jsonb("preferred_fields").$type<string[]>().notNull().default([]),
  updatedAt: updatedAt(),
}).enableRLS();

export const courses = pgTable(
  "courses",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    credits: real("credits").notNull(),
    grade: text("grade"),
    area: text("area"),
    semester: integer("semester"),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("courses_user_idx").on(t.userId)],
).enableRLS();

export const documents = pgTable(
  "documents",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull(),
    status: text("status", { enum: ["uploaded", "processing", "extracted", "needs_review", "failed", "applied"] }).notNull().default("uploaded"),
    extracted: jsonb("extracted").$type<Record<string, unknown> | null>(),
    extractionMethod: text("extraction_method"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("documents_user_idx").on(t.userId)],
).enableRLS();

export const universities = pgTable(
  "universities",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    englishName: text("english_name").notNull(),
    city: text("city").notNull(),
    state: text("state").notNull(),
    stateCode: text("state_code").notNull(),
    type: text("type").notNull(),
    sponsor: text("sponsor").notNull(),
    website: text("website").notNull(),
    admissionUrl: text("admission_url").notNull(),
    linkStatus: text("link_status").notNull(),
    applicationRoute: text("application_route").notNull(),
    tuitionNonEu: text("tuition_non_eu").notNull(),
    notes: text("notes").notNull().default(""),
    lastVerified: text("last_verified"),
    // Portal monitoring
    portalHash: text("portal_hash"),
    portalStatus: integer("portal_status"),
    portalCheckedAt: timestamp("portal_checked_at", { withTimezone: true }),
    portalChangedAt: timestamp("portal_changed_at", { withTimezone: true }),
    notionPageId: text("notion_page_id"),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("universities_slug_idx").on(t.slug), index("universities_state_idx").on(t.stateCode)],
).enableRLS();

export const programs = pgTable(
  "programs",
  {
    id: id(),
    universityId: uuid("university_id").notNull().references(() => universities.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    degree: text("degree").notNull(),
    field: text("field").notNull(),
    language: text("language").notNull(),
    semesters: integer("semesters").notNull(),
    intakes: text("intakes").notNull(),
    deadlineNonEu: text("deadline_non_eu").notNull(),
    tuitionPerSemester: integer("tuition_per_semester").notNull().default(0),
    url: text("url").notNull(),
    verified: jsonb("verified").$type<string[]>().notNull().default([]),
    requirements: jsonb("requirements").$type<ProgramRequirements>().notNull(),
    // Where the row came from: the curated seed (data/programs.ts) or the data agent's verified ingest store.
    source: text("source", { enum: ["seed", "agent"] }).notNull().default("seed"),
    ingestProgrammeId: uuid("ingest_programme_id"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("programs_uni_idx").on(t.universityId),
    uniqueIndex("programs_uni_name_idx").on(t.universityId, t.name),
    uniqueIndex("programs_ingest_idx").on(t.ingestProgrammeId),
  ],
).enableRLS();

export const applications = pgTable(
  "applications",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
    stage: text("stage", { enum: ["shortlisted", "preparing", "submitted", "admitted", "rejected"] }).notNull().default("shortlisted"),
    notes: text("notes").notNull().default(""),
    checklist: jsonb("checklist").$type<Record<string, boolean>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("applications_user_program_idx").on(t.userId, t.programId)],
).enableRLS();

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: text("content").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("chat_user_idx").on(t.userId, t.createdAt)],
).enableRLS();

export type User = typeof users.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type CourseRow = typeof courses.$inferSelect;
export type DocumentRow = typeof documents.$inferSelect;
export type University = typeof universities.$inferSelect;
export type Program = typeof programs.$inferSelect;
export type Application = typeof applications.$inferSelect;
