import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt } from "drizzle-orm";
import { SignJWT, jwtVerify } from "jose";
import { config, sessionSecret } from "../config";
import { getDb } from "../db/client";
import { sessions, users, type User } from "../db/schema";

export const SESSION_COOKIE = "kompass_session";
export const SESSION_DAYS = 14;

export const hashPassword = (pw: string) => bcrypt.hash(pw, 12);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

let dummy: string | null = null;
/** Hash used when the email does not exist, so login timing doesn't reveal accounts. */
export async function dummyHash() {
  dummy ??= await hashPassword("timing-equaliser");
  return dummy;
}

export const isAdminEmail = (email: string) => config.adminEmails.includes(email.toLowerCase());

/** Creates a DB-backed session and returns a signed token for the cookie. */
export async function issueSession(userId: string, userAgent: string | null) {
  const db = await getDb();
  const jti = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.insert(sessions).values({ id: jti, userId, expiresAt, userAgent: userAgent?.slice(0, 300) ?? null });
  const token = await new SignJWT({ sub: userId }).setProtectedHeader({ alg: "HS256" }).setJti(jti).setIssuedAt().setExpirationTime(expiresAt).sign(sessionSecret());
  return { token, expiresAt };
}

export async function readToken(token: string | undefined) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionSecret(), { algorithms: ["HS256"] });
    return payload.sub && payload.jti ? { userId: payload.sub, jti: payload.jti } : null;
  } catch {
    return null;
  }
}

/** Resolves the user for a token, checking the session row so logout/revocation is immediate. */
export async function userFromToken(token: string | undefined): Promise<User | null> {
  const t = await readToken(token);
  if (!t) return null;
  const db = await getDb();
  const rows = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, t.jti), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return rows[0]?.user ?? null;
}

export async function revokeToken(token: string | undefined) {
  const t = await readToken(token);
  if (!t) return;
  const db = await getDb();
  await db.delete(sessions).where(eq(sessions.id, t.jti));
}

export const publicUser = (u: User) => ({ id: u.id, name: u.name, email: u.email, role: u.role });
