import Anthropic from "@anthropic-ai/sdk";
import type { ExtractedData } from "../domain/parsers";

export const aiEnabled = () => !!process.env.ANTHROPIC_API_KEY;
export const MODEL = () => process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

let client: Anthropic | null = null;
export function anthropic() {
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return client;
}

const SCHEMAS: Record<string, string> = {
  ielts: `{"fields":{"ieltsOverall":number,"ieltsListening":number,"ieltsReading":number,"ieltsWriting":number,"ieltsSpeaking":number}}`,
  toefl: `{"fields":{"toeflTotal":number}}`,
  german: `{"fields":{"germanLevel":"A1|A2|B1|B2|C1|C2"}}`,
  gre: `{"fields":{"greTotal":number /* verbal + quantitative */}}`,
  aps: `{"fields":{"apsStatus":"received"}}`,
  transcript: `{"fields":{"gradeValue":number,"gradeMax":number,"gradeMin":number /* minimum passing mark of the scale */,"totalCredits":number,"degreeName":string,"university":string,"degreeYears":number},
"courses":[{"name":string,"credits":number,"grade":string,"semester":number}]}`,
};
SCHEMAS.degree = SCHEMAS.transcript;

/** Uses Claude to read a PDF or image (including scans) into structured data. */
export async function extractWithClaude(type: string, mime: string, data: Buffer): Promise<ExtractedData | null> {
  if (!aiEnabled() || !SCHEMAS[type]) return null;
  const b64 = data.toString("base64");
  const source =
    mime === "application/pdf"
      ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } } as const)
      : ({ type: "image", source: { type: "base64", media_type: mime as "image/png" | "image/jpeg" | "image/webp", data: b64 } } as const);

  const prompt = `You are extracting data from an applicant's ${type} document for a German master's admission check.
Return ONLY a JSON object matching this shape (omit unknown keys, never guess numbers you cannot read):
${SCHEMAS[type]}
Also include "confidence": "high"|"medium"|"low" and "notes": string[] (short, user-facing, e.g. unclear values).
For transcripts: include EVERY course row with its credits; skip summary rows (SGPA/CGPA/total). If the grading scale is a 10-point CGPA, set gradeMax 10 and the university's minimum pass (often 4 or 5) as gradeMin; for percentages use 100 and the pass mark (often 40).`;

  const res = await anthropic().messages.create({
    model: MODEL(),
    max_tokens: 8000,
    messages: [{ role: "user", content: [source, { type: "text", text: prompt }] }],
  });
  const text = res.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as Partial<ExtractedData>;
    return {
      fields: parsed.fields ?? {},
      courses: Array.isArray(parsed.courses) ? parsed.courses.filter((c) => c && typeof c.name === "string" && Number(c.credits) > 0).map((c) => ({ ...c, credits: Number(c.credits) })) : [],
      confidence: parsed.confidence ?? "medium",
      notes: Array.isArray(parsed.notes) ? parsed.notes.slice(0, 6) : [],
    };
  } catch {
    return null;
  }
}
