import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";

// In-memory embedded Postgres + temp uploads, so the API test touches nothing on disk.
process.env.PGLITE_DIR = "memory://";
process.env.UPLOAD_DIR = `/tmp/kompass-test-${process.pid}`;
process.env.NODE_ENV = "test";

const { createApp } = await import("../src/app");
const app = createApp();
let cookie = "";

async function call(path: string, init: RequestInit = {}) {
  const res = await app.request(path, { ...init, headers: { ...(init.headers ?? {}), cookie } });
  const set = res.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  return res;
}
const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("Kompass API", () => {
  beforeAll(async () => {
    const res = await call("/api/health");
    expect(res.status).toBe(200);
  });

  it("serves the public catalogue", async () => {
    const stats = await (await call("/api/universities/stats")).json();
    expect(stats.universities).toBeGreaterThan(200);
    expect(stats.programs).toBeGreaterThan(30);
    expect(stats.states).toBe(16);
  });

  it("rejects unauthenticated workspace access and cross-site writes", async () => {
    expect((await call("/api/workspace")).status).toBe(401);
    const res = await app.request("/api/auth/login", { ...json({ email: "a", password: "b" }), headers: { "Content-Type": "application/json", origin: "https://evil.example" } });
    expect(res.status).toBe(403);
  });

  it("registers, uploads a transcript, applies it and gets matches", async () => {
    const reg = await call("/api/auth/register", json({ name: "Sai", email: "sai@example.com", password: "correct-horse-battery" }));
    expect(reg.status).toBe(201);
    expect((await (await call("/api/auth/me")).json()).user.name).toBe("Sai");

    const fd = new FormData();
    fd.set("type", "transcript");
    fd.set("file", new File([await readFile("tests/fixtures/sample-transcript.pdf")], "sample-transcript.pdf", { type: "application/pdf" }));
    const up = await call("/api/documents", { method: "POST", body: fd });
    expect(up.status).toBe(201);
    const { document } = await up.json();
    expect(document.extracted.courses.length).toBeGreaterThan(25);
    expect(document.storageKey).toBeUndefined();

    const ap = await call(`/api/documents/${document.id}/apply`, json({ fields: document.extracted.fields, courses: document.extracted.courses }));
    expect(ap.status).toBe(200);
    await call("/api/profile", { ...json({ profile: { degreeField: "computer_science", ieltsOverall: 7, apsStatus: "received" } }), method: "PUT" });

    const ws = await (await call("/api/workspace")).json();
    expect(ws.totals.ects).toBe(240);
    expect(ws.totals.germanGrade).toBe(1.7);
    expect(ws.matches.length).toBeGreaterThan(30);
    expect(ws.insights.gaps).toBeInstanceOf(Array);

    const add = await call("/api/applications", json({ programId: ws.matches[0].program.id }));
    expect(add.status).toBe(201);
    const chat = await call("/api/assistant", json({ message: "What is my German grade?" }));
    expect(await chat.text()).toContain("1.7");
  });

  it("logs out and revokes the session", async () => {
    await call("/api/auth/logout", { method: "POST" });
    expect((await call("/api/workspace")).status).toBe(401);
  });
});
