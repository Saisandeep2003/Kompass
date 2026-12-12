import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Local-disk storage. Swap this module for S3 / GCS / R2 in multi-instance deployments —
 * the rest of the app only uses put/get/remove with opaque keys.
 */
const ROOT = path.resolve(process.env.UPLOAD_DIR ?? "./storage/uploads");

export const ALLOWED = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
} as const;
export type AllowedMime = keyof typeof ALLOWED;

export function sniffMime(buf: Buffer): AllowedMime | null {
  if (buf.subarray(0, 4).toString("latin1") === "%PDF") return "application/pdf";
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString("latin1") === "PNG") return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

function resolveKey(key: string) {
  const p = path.resolve(ROOT, key);
  if (!p.startsWith(ROOT + path.sep)) throw new Error("Invalid storage key");
  return p;
}

export async function putFile(userId: string, mime: AllowedMime, data: Buffer) {
  const key = `${userId}/${randomUUID()}.${ALLOWED[mime]}`;
  const p = resolveKey(key);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, data, { mode: 0o600 });
  return key;
}

export async function getFile(key: string) {
  return readFile(resolveKey(key));
}

export async function removeFile(key: string) {
  await rm(resolveKey(key), { force: true });
}

export async function removeUserFiles(userId: string) {
  await rm(resolveKey(`${userId}/x`).replace(/[/\\]x$/, ""), { recursive: true, force: true });
}
