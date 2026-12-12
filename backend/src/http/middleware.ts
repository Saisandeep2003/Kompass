import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { config } from "../config";
import type { User } from "../db/schema";
import { SESSION_COOKIE, userFromToken } from "../services/auth";
import { HttpError } from "./errors";

export type AppEnv = { Variables: { user: User } };

/** Blocks cross-site state-changing requests (defence in depth on top of SameSite cookies). */
export const sameOrigin: MiddlewareHandler = async (c, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const origin = c.req.header("origin");
    if (origin && !config.appOrigins.includes(origin)) throw new HttpError(403, "Cross-origin request blocked");
  }
  await next();
};

/** Requires a valid session; puts the user on the context. */
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await userFromToken(getCookie(c, SESSION_COOKIE));
  if (!user) throw new HttpError(401, "Please sign in");
  c.set("user", user);
  await next();
};

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get("user")?.role !== "admin") throw new HttpError(403, "Admins only");
  await next();
};

// Fixed-window limiter (per process). Back it with Redis when running several instances.
const buckets = new Map<string, { count: number; reset: number }>();
export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) return void buckets.set(key, { count: 1, reset: now + windowMs });
  if (++b.count > limit) throw new HttpError(429, "Too many requests — please wait a moment.");
}

export const clientIp = (c: Context) => c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip") ?? "local";
