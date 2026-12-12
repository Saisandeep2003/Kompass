import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { documents, type DocumentRow } from "../db/schema";
import { parseByType, type ExtractedData } from "../domain/parsers";
import { extractWithClaude } from "./ai";
import { getFile } from "./storage";

async function pdfText(buf: Buffer) {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: false });
  return (Array.isArray(text) ? text : [text]).join("\n");
}

/** Runs extraction for a stored document and persists the result. */
export async function runExtraction(doc: DocumentRow): Promise<DocumentRow> {
  const db = await getDb();
  await db.update(documents).set({ status: "processing", error: null }).where(eq(documents.id, doc.id));
  try {
    const buf = await getFile(doc.storageKey);
    let result: ExtractedData | null = null;
    let method = "parser";
    // 1) AI extraction handles scans, photos and unusual layouts.
    try {
      result = await extractWithClaude(doc.type, doc.mimeType, buf);
      if (result) method = "ai";
    } catch (e) {
      console.warn("[extract] AI extraction failed, falling back to parser", e);
    }
    // 2) Deterministic parser for digital PDFs.
    if (!result) {
      if (doc.mimeType === "application/pdf") {
        const text = await pdfText(buf);
        result = text.trim().length > 20 ? parseByType(doc.type, text) : { fields: {}, courses: [], confidence: "low", notes: ["This PDF has no text layer (scanned). Add an ANTHROPIC_API_KEY to enable AI reading of scans, or enter values manually."] };
      } else {
        result = { fields: {}, courses: [], confidence: "low", notes: ["Images need the AI extractor (ANTHROPIC_API_KEY). You can still keep the file for your checklist and enter values manually."] };
      }
    }
    const hasData = Object.keys(result.fields).length > 0 || result.courses.length > 0;
    const status = hasData ? (result.confidence === "high" ? "extracted" : "needs_review") : ["cv", "sop", "lor", "passport", "module_handbook", "other"].includes(doc.type) ? "extracted" : "needs_review";
    const [row] = await db.update(documents).set({ status, extracted: result as unknown as Record<string, unknown>, extractionMethod: method }).where(eq(documents.id, doc.id)).returning();
    return row;
  } catch (e) {
    console.error("[extract]", e);
    const [row] = await db.update(documents).set({ status: "failed", error: "Could not read this file. Try a clearer PDF or enter details manually." }).where(eq(documents.id, doc.id)).returning();
    return row;
  }
}
