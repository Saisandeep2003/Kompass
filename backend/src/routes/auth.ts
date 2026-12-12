import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { config, sessionSecret } from "../config";
import { getDb } from "../db/client";
import { profiles, users } from "../db/schema";
import { HttpError, jsonBody } from "../http/errors";
import { clientIp, rateLimit, requireUser, type AppEnv } from "../http/middleware";
import { SESSION_COOKIE, dummyHash, hashPassword, isAdminEmail, issueSession, publicUser, revokeToken, verifyPassword } from "../services/auth";

const Register = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(80),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  password: z.string().min(10, "Use at least 10 characters").max(200),
  degreeCountry: z.string().trim().min(2).max(60).default("India"),
});
const Login = z.object({ email: z.string().trim().toLowerCase(), password: z.string().min(1).max(200) });

export const auth = new Hono<AppEnv>();

const setSession = (c: Parameters<typeof setCookie>[0], token: string, expires: Date) =>
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure: config.cookieSecure, sameSite: "Lax", path: "/", expires });

auth.post("/register", async (c) => {
  sessionSecret(); // fail fast on misconfiguration before creating rows
  rateLimit(`register:${clientIp(c)}`, 10, 60 * 60 * 1000);
  const body = Register.parse(await jsonBody(c));
  const db = await getDb();
  const exists = await db.select({ id: users.id }).from(users).where(eq(users.email, body.email)).limit(1);
  if (exists.length) throw new HttpError(409, "An account with this email already exists");
  const passwordHash = await hashPassword(body.password);
  const user = await db.transaction(async (tx) => {
    const [u] = await tx.insert(users).values({ name: body.name, email: body.email, passwordHash, role: isAdminEmail(body.email) ? "admin" : "user" }).returning();
    await tx.insert(profiles).values({ userId: u.id, degreeCountry: body.degreeCountry });
    return u;
  });
  const s = await issueSession(user.id, c.req.header("user-agent") ?? null);
  setSession(c, s.token, s.expiresAt);
  return c.json({ user: publicUser(user) }, 201);
});

auth.post("/login", async (c) => {
  const body = Login.parse(await jsonBody(c));
  rateLimit(`login:${clientIp(c)}`, 20, 15 * 60 * 1000);
  rateLimit(`login:${body.email}`, 8, 15 * 60 * 1000);
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.email, body.email)).limit(1);
  const ok = await verifyPassword(body.password, user?.passwordHash ?? (await dummyHash()));
  if (!user || !ok) throw new HttpError(401, "Email or password is incorrect");
  const s = await issueSession(user.id, c.req.header("user-agent") ?? null);
  setSession(c, s.token, s.expiresAt);
  return c.json({ user: publicUser(user) });
});

auth.post("/logout", async (c) => {
  await revokeToken(getCookie(c, SESSION_COOKIE));
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ ok: true });
});

auth.get("/me", requireUser, (c) => c.json({ user: publicUser(c.get("user")) }));
