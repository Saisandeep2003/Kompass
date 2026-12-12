/** Central place for environment configuration (read once at startup). */
const list = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export const config = {
  port: Number(process.env.PORT ?? 4000),
  isProd: process.env.NODE_ENV === "production",
  appOrigins: list(process.env.APP_ORIGINS ?? "http://localhost:3000"),
  cookieSecure: process.env.COOKIE_SECURE === "true",
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB ?? 10),
  adminEmails: list(process.env.ADMIN_EMAILS).map((e) => e.toLowerCase()),
};

export function sessionSecret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) {
    if (config.isProd) throw new Error("SESSION_SECRET must be set (32+ chars) in production");
    return new TextEncoder().encode("dev-only-insecure-secret-change-me-0123456789");
  }
  return new TextEncoder().encode(s);
}
