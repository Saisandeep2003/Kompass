import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { DB } from "../db/client";
import { universities, type University } from "../db/schema";

export interface PortalCheck {
  slug: string;
  url: string;
  status: number | null;
  changed: boolean;
  firstCheck: boolean;
  error?: string;
}

/** Normalises a page to its visible text so cosmetic markup changes don't count as updates. */
export function normalizeHtml(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\b(csrf|nonce|token)[^\s]*/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export async function checkOne(db: DB, u: University, timeoutMs = 15000): Promise<PortalCheck> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(u.admissionUrl, {
      redirect: "follow",
      signal: ctrl.signal,
      headers: { "User-Agent": "KompassPortalMonitor/1.0 (+admissions change detection)", Accept: "text/html" },
    });
    const text = normalizeHtml(await res.text());
    const hash = createHash("sha256").update(text).digest("hex");
    const firstCheck = !u.portalHash;
    const changed = !firstCheck && hash !== u.portalHash;
    await db
      .update(universities)
      .set({
        portalHash: hash,
        portalStatus: res.status,
        portalCheckedAt: sql`now()`,
        ...(changed ? { portalChangedAt: sql`now()` } : {}),
      })
      .where(eq(universities.id, u.id));
    return { slug: u.slug, url: u.admissionUrl, status: res.status, changed, firstCheck };
  } catch (e) {
    await db.update(universities).set({ portalStatus: 0, portalCheckedAt: sql`now()` }).where(eq(universities.id, u.id));
    return { slug: u.slug, url: u.admissionUrl, status: null, changed: false, firstCheck: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

/** Checks many portals with bounded concurrency. */
export async function checkMany(db: DB, list: University[], concurrency = 4) {
  const out: PortalCheck[] = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, list.length) }, async () => {
      while (i < list.length) {
        const u = list[i++];
        out.push(await checkOne(db, u));
      }
    }),
  );
  return out;
}
