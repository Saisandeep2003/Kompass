import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { deleteCookie, getCookie } from "hono/cookie";
import { getDb } from "../db/client";
import { applications, chatMessages, courses, documents, profiles, users } from "../db/schema";
import { requireUser, type AppEnv } from "../http/middleware";
import { SESSION_COOKIE, revokeToken } from "../services/auth";
import { removeUserFiles } from "../services/storage";

/** GDPR: GET exports everything stored about the user (Art. 15/20); DELETE erases the account and files (Art. 17). */
export const account = new Hono<AppEnv>();
account.use("*", requireUser);

account.get("/", async (c) => {
  const user = c.get("user");
  const db = await getDb();
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
  const data = {
    exportedAt: new Date().toISOString(),
    account: { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt },
    profile,
    courses: await db.select().from(courses).where(eq(courses.userId, user.id)),
    documents: (await db.select().from(documents).where(eq(documents.userId, user.id))).map(({ storageKey: _k, ...d }) => d),
    applications: await db.select().from(applications).where(eq(applications.userId, user.id)),
    chat: await db.select().from(chatMessages).where(eq(chatMessages.userId, user.id)),
  };
  return new Response(JSON.stringify(data, null, 2), { headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="kompass-export.json"' } });
});

account.delete("/", async (c) => {
  const user = c.get("user");
  const db = await getDb();
  await removeUserFiles(user.id);
  await revokeToken(getCookie(c, SESSION_COOKIE));
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  await db.delete(users).where(eq(users.id, user.id));
  return c.json({ ok: true });
});
