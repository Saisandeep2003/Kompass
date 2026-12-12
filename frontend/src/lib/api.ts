import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { University, User, Workspace } from "./types";

/** Base URL of the backend API, as reached from the frontend server. */
export const BACKEND_URL = (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");

/** Server-side call to the backend, forwarding the visitor's session cookie. */
export async function backend(path: string, init: RequestInit = {}) {
  const cookie = (await cookies()).toString();
  return fetch(`${BACKEND_URL}${path}`, { ...init, cache: "no-store", headers: { ...(init.headers ?? {}), cookie } });
}

async function json<T>(path: string): Promise<T> {
  const res = await backend(path);
  if (res.status === 401) redirect("/login");
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`Backend ${path} failed with ${res.status}`);
  return res.json() as Promise<T>;
}

/** The signed-in user, or null (also null if the backend is unreachable). */
export const getMe = cache(async (): Promise<User | null> => {
  try {
    const res = await backend("/api/auth/me");
    return res.ok ? ((await res.json()) as { user: User }).user : null;
  } catch {
    return null;
  }
});

export const getWorkspace = cache(() => json<Workspace>("/api/workspace"));
export const getUniversities = cache(async () => (await json<{ universities: University[] }>("/api/universities")).universities);
export const getUniversity = async (slug: string) => (await json<{ university: University }>(`/api/universities/${encodeURIComponent(slug)}`)).university;
export const getChat = () => json<{ messages: { id: string; role: "user" | "assistant"; content: string }[]; ai: boolean }>("/api/assistant");
export const getPortals = () => json<{ universities: University[]; notion: boolean }>("/api/admin/portals");

export async function getStats() {
  try {
    const res = await fetch(`${BACKEND_URL}/api/universities/stats`, { next: { revalidate: 3600 } });
    if (res.ok) return (await res.json()) as { universities: number; programs: number; states: number };
  } catch {}
  return { universities: 213, programs: 38, states: 16 };
}
