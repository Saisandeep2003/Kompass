/* eslint-disable @typescript-eslint/no-explicit-any */
import { Client } from "@notionhq/client";
import { eq, sql } from "drizzle-orm";
import type { DB } from "../db/client";
import { universities, type University } from "../db/schema";

/**
 * Two-way sync with the Notion "German Universities" database.
 *  push: DB → Notion (creates missing rows, refreshes portal monitoring columns)
 *  pull: Notion → DB (editors fix admission links / notes in Notion; the app picks them up)
 *
 * Expected Notion properties: Name (title), Slug, German name, City, State, Type, Sponsor,
 * Website, Admission page, Link status, Application route, Non-EU tuition, Notes,
 * Last verified, Portal status, Last checked.
 */
export function notionConfigured() {
  return !!process.env.NOTION_TOKEN && !!process.env.NOTION_DATA_SOURCE_ID;
}

const rt = (s: string) => [{ type: "text" as const, text: { content: s.slice(0, 1900) } }];
const plain = (p: any): string => (p?.rich_text ?? p?.title ?? []).map((t: any) => t.plain_text).join("");

function portalLabel(u: University) {
  if (u.portalStatus == null) return "Not checked";
  if (u.portalStatus === 0 || u.portalStatus >= 400) return "Unreachable";
  if (u.portalChangedAt && (!u.lastVerified || new Date(u.portalChangedAt) > new Date(u.lastVerified))) return "Changed – review";
  return "OK";
}

function toProps(u: University) {
  return {
    Name: { title: rt(u.englishName) },
    Slug: { rich_text: rt(u.slug) },
    "German name": { rich_text: rt(u.name) },
    City: { rich_text: rt(u.city) },
    State: { select: { name: u.state } },
    Type: { select: { name: u.type } },
    Sponsor: { select: { name: u.sponsor === "private" ? "Private" : "Public" } },
    Website: { url: u.website },
    "Admission page": { url: u.admissionUrl },
    "Link status": { select: { name: u.linkStatus } },
    "Application route": { rich_text: rt(u.applicationRoute) },
    "Non-EU tuition": { rich_text: rt(u.tuitionNonEu) },
    Notes: { rich_text: rt(u.notes || "") },
    "Last verified": u.lastVerified ? { date: { start: u.lastVerified } } : { date: null },
    "Portal status": { select: { name: portalLabel(u) } },
    "Last checked": u.portalCheckedAt ? { date: { start: new Date(u.portalCheckedAt).toISOString().slice(0, 10) } } : { date: null },
  };
}

async function allNotionRows(notion: Client, dataSourceId: string) {
  const rows: any[] = [];
  let cursor: string | undefined;
  do {
    const res: any = await notion.dataSources.query({ data_source_id: dataSourceId, start_cursor: cursor, page_size: 100 });
    rows.push(...res.results);
    cursor = res.has_more ? res.next_cursor : undefined;
  } while (cursor);
  return rows;
}

export async function syncNotion(db: DB, mode: "push" | "pull" | "both" = "both") {
  if (!notionConfigured()) throw new Error("Set NOTION_TOKEN and NOTION_DATA_SOURCE_ID");
  const notion = new Client({ auth: process.env.NOTION_TOKEN });
  const ds = process.env.NOTION_DATA_SOURCE_ID!;
  const rows = await allNotionRows(notion, ds);
  const bySlug = new Map<string, any>();
  for (const r of rows) {
    const slug = plain(r.properties?.Slug);
    if (slug) bySlug.set(slug, r);
  }
  const unis = await db.select().from(universities);
  let pulled = 0,
    created = 0,
    updated = 0;

  if (mode !== "push") {
    for (const u of unis) {
      const r = bySlug.get(u.slug);
      if (!r) continue;
      const p = r.properties;
      const admissionUrl: string | null = p["Admission page"]?.url ?? null;
      const linkStatus: string | null = p["Link status"]?.select?.name ?? null;
      const notes = plain(p.Notes);
      const route = plain(p["Application route"]);
      const lastVerified: string | null = p["Last verified"]?.date?.start ?? null;
      const patch: Partial<University> = {};
      if (admissionUrl && admissionUrl !== u.admissionUrl && /^https?:\/\//.test(admissionUrl)) patch.admissionUrl = admissionUrl;
      if (linkStatus && linkStatus !== u.linkStatus) patch.linkStatus = linkStatus;
      if (notes !== (u.notes ?? "")) patch.notes = notes;
      if (route && route !== u.applicationRoute) patch.applicationRoute = route;
      if (lastVerified && lastVerified !== u.lastVerified) patch.lastVerified = lastVerified;
      if (Object.keys(patch).length) {
        await db.update(universities).set({ ...patch, notionPageId: r.id, updatedAt: sql`now()` }).where(eq(universities.id, u.id));
        pulled++;
      } else if (u.notionPageId !== r.id) {
        await db.update(universities).set({ notionPageId: r.id }).where(eq(universities.id, u.id));
      }
    }
  }

  if (mode !== "pull") {
    const fresh = await db.select().from(universities);
    for (const u of fresh) {
      const existing = bySlug.get(u.slug);
      if (!existing) {
        const page: any = await notion.pages.create({ parent: { data_source_id: ds, type: "data_source_id" }, properties: toProps(u) as any });
        await db.update(universities).set({ notionPageId: page.id }).where(eq(universities.id, u.id));
        created++;
      } else {
        // Only refresh monitoring columns; editorial columns are owned by Notion editors.
        await notion.pages.update({
          page_id: existing.id,
          properties: { "Portal status": toProps(u)["Portal status"], "Last checked": toProps(u)["Last checked"] } as any,
        });
        updated++;
      }
    }
  }
  return { notionRows: rows.length, pulled, created, updated };
}
