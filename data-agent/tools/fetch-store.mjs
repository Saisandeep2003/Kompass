#!/usr/bin/env node
// Fetch one official source politely, snapshot it, extract its text and register it.
//
//   node tools/fetch-store.mjs --run <run_id> --kind <kind> --url <url>
//        [--institution <slug>] [--title "..."] [--language de|en]
//        [--document-date YYYY-MM-DD] [--valid-from YYYY-MM-DD]
//   node tools/fetch-store.mjs --run <run_id> --reuse <sha256> [--institution <slug>]
//        link a page this university already saved (no network request) and print the same output
//
// What it guarantees (so the agent doesn't have to):
//   • robots.txt is checked for "KompassDataAgent" (falls back to "*"); disallowed → exit 3
//   • at most one request per host per MIN_INTERVAL_MS (default 1000), or Crawl-delay if larger,
//     enforced across processes with a lock in AGENT_STATE_DIR
//   • User-Agent: KompassDataAgent/1.0, plus (+<KOMPASS_CONTACT>) when set (an email or a URL)
//   • raw bytes → sources/<sha256>.<ext>, plain text → sources/<sha256>.txt
//     (Supabase Storage in DB mode, plus a local copy the agent can read in both modes)
//   • one row in ingest.sources (or local-ingest/sources.json)
// Exit codes: 0 ok · 2 bad usage · 3 robots disallow · 4 fetch failed · 5 unsupported content
//             · 6 --reuse refused (unknown, other university, missing text, or older than REUSE_MAX_DAYS: fetch it again)
import fs from "node:fs";
import path from "node:path";
import {
  env, dbMode, die, out, sha256, sleep, putObject, q, closeDb, localUpsert, localRead, institutionIdBySlug,
  cacheDir, getSourceText,
} from "./lib.mjs";

const KINDS = ["statute", "statute_amendment", "programme_page", "application_page", "international_office", "aggregator", "uni_assist", "other"];
const AGENT_TOKEN = "KompassDataAgent";

function args() {
  const a = process.argv.slice(2);
  const o = {};
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith("--")) die(`unexpected argument ${a[i]}`, 2);
    o[a[i].slice(2)] = a[i + 1];
    i++;
  }
  if (o.run && o.reuse) {
    if (!/^[0-9a-f]{64}$/.test(o.reuse)) die("--reuse needs a full 64-character sha256", 2);
    return o;
  }
  if (!o.run || !o.kind || !o.url) die("usage: fetch-store.mjs --run <run_id> --kind <kind> --url <url> [--institution slug] ...", 2);
  if (!KINDS.includes(o.kind)) die(`--kind must be one of ${KINDS.join(", ")}`, 2);
  try { new URL(o.url); } catch { die(`invalid url ${o.url}`, 2); }
  return o;
}

function userAgent() {
  // A contact lets a site's admins reach you instead of blocking an unknown bot. Optional, but recommended.
  const c = env.contact;
  if (!c) return `${AGENT_TOKEN}/1.0`;
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) return `${AGENT_TOKEN}/1.0 (+mailto:${c})`;
  if (/^https?:\/\/\S+$/.test(c)) return `${AGENT_TOKEN}/1.0 (+${c})`;
  die(`KOMPASS_CONTACT must be an email address or an http(s) URL, got "${c}"`, 2);
}

// ---------- per-host throttle (cross-process) ----------
async function withHostLock(host, fn) {
  const lockDir = path.join(env.stateDir, "locks", `${host}.lock`);
  fs.mkdirSync(path.dirname(lockDir), { recursive: true });
  const started = Date.now();
  for (;;) {
    try { fs.mkdirSync(lockDir); break; } catch {
      // stale lock (crashed process) after 2 minutes
      try { if (Date.now() - fs.statSync(lockDir).mtimeMs > 120_000) fs.rmdirSync(lockDir); } catch {}
      if (Date.now() - started > 300_000) die(`timed out waiting for host lock ${host}`, 4);
      await sleep(100);
    }
  }
  try { return await fn(); } finally { try { fs.rmdirSync(lockDir); } catch {} }
}
async function throttle(host, intervalMs) {
  const file = path.join(env.stateDir, "hosts.json");
  const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  const wait = (state[host] ?? 0) + intervalMs + 50 - Date.now(); // 50 ms margin for connection setup
  if (wait > 0) await sleep(wait);
  state[host] = Date.now();
  fs.writeFileSync(file, JSON.stringify(state));
}

// ---------- robots.txt (RFC 9309) ----------
function parseRobots(text) {
  const groups = [];
  let cur = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [], crawlDelay: null }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (key === "allow" || key === "disallow") cur.rules.push({ allow: key === "allow", path: val });
    if (key === "crawl-delay" && !Number.isNaN(Number(val))) cur.crawlDelay = Number(val);
  }
  const token = AGENT_TOKEN.toLowerCase();
  let chosen = groups.filter((g) => g.agents.some((a) => a !== "*" && token.includes(a)));
  if (chosen.length === 0) chosen = groups.filter((g) => g.agents.includes("*"));
  return {
    rules: chosen.flatMap((g) => g.rules),
    crawlDelay: Math.max(0, ...chosen.map((g) => g.crawlDelay ?? 0)),
  };
}
function robotsAllows(rules, pathAndQuery) {
  let best = null;
  for (const r of rules) {
    if (!r.path) continue; // empty Disallow = allow everything
    const anchored = r.path.endsWith("$");
    const pattern = (anchored ? r.path.slice(0, -1) : r.path)
      .split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    const re = new RegExp("^" + pattern + (anchored ? "$" : ""));
    let target = pathAndQuery;
    try { target = decodeURIComponent(pathAndQuery); } catch {}
    if (re.test(pathAndQuery) || re.test(target)) {
      const len = r.path.length;
      if (!best || len > best.len || (len === best.len && r.allow)) best = { len, allow: r.allow };
    }
  }
  return best ? best.allow : true;
}
async function robotsFor(origin, ua) {
  const host = new URL(origin).host;
  const file = path.join(env.stateDir, "robots", `${host}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) {
    const cached = JSON.parse(fs.readFileSync(file, "utf8"));
    // A real robots.txt answer is kept for 24 h; "unreachable" (network error or 5xx) only for 10 min,
    // so a short outage does not lock a site out for a day.
    const failed = cached.status === 0 || cached.status >= 500;
    if (Date.now() - cached.fetchedAt < (failed ? 10 * 60_000 : 24 * 3600_000)) return cached;
  }
  let result;
  await withHostLock(host, async () => {
    await throttle(host, env.minIntervalMs);
    try {
      const res = await fetch(`${origin}/robots.txt`, { headers: { "User-Agent": ua }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) result = { ...parseRobots(await res.text()), status: res.status };
      else if (res.status >= 400 && res.status < 500) result = { rules: [], crawlDelay: 0, status: res.status }; // unavailable → allowed
      else result = { rules: [{ allow: false, path: "/" }], crawlDelay: 0, status: res.status }; // unreachable → disallow all
    } catch (e) {
      result = { rules: [{ allow: false, path: "/" }], crawlDelay: 0, status: 0, error: String(e) };
    }
  });
  result.fetchedAt = Date.now();
  fs.writeFileSync(file, JSON.stringify(result));
  return result;
}

// ---------- text extraction ----------
async function pdfToText(buf) {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const doc = await getDocumentProxy(new Uint8Array(buf));
  const { totalPages, text } = await extractText(doc, { mergePages: false });
  const pages = Array.isArray(text) ? text : [text];
  return { pages: totalPages, text: pages.map((t, i) => `[page ${i + 1}]\n${t}`).join("\n\n") };
}
async function htmlToText(buf, charset) {
  const { convert } = await import("html-to-text");
  let html;
  try { html = new TextDecoder(charset || "utf-8").decode(buf); } catch { html = new TextDecoder("utf-8").decode(buf); }
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const text = convert(html, {
    wordwrap: false,
    selectors: [
      { selector: "a", options: { ignoreHref: true } },
      { selector: "img", format: "skip" },
      { selector: "script", format: "skip" },
      { selector: "style", format: "skip" },
      { selector: "noscript", format: "skip" },
    ],
  });
  return { pages: null, text, title };
}

// ---------- main ----------
// ---------- reuse a saved page (no network) ----------
const REUSE_MAX_DAYS = Number(process.env.REUSE_MAX_DAYS || 30);

async function reuse(o) {
  const refuse = (why) => { out({ ok: false, reason: "reuse_refused", sha256: o.reuse, why }); process.exit(6); };
  let src;
  if (dbMode()) {
    src = (await q(
      `select s.id, s.url, s.final_url, s.kind, s.title, s.fetched_at, s.http_status, s.institution_id, i.slug as institution_slug
       from ingest.sources s left join ingest.institutions i on i.id = s.institution_id
       where s.sha256 = $1 order by s.fetched_at desc limit 1`, [o.reuse]))[0];
  } else {
    src = localRead("sources").filter((x) => x.sha256 === o.reuse).sort((a, b) => (a.fetched_at < b.fetched_at ? 1 : -1))[0];
    if (src) src.institution_slug = localRead("institutions").find((i) => i.id === src.institution_id)?.slug ?? null;
  }
  if (!src) refuse("no saved source has this sha256; fetch it with --url instead");
  if (o.institution && src.institution_slug && src.institution_slug !== o.institution) refuse(`saved for ${src.institution_slug}, not ${o.institution}`);
  const ageDays = (Date.now() - new Date(src.fetched_at).getTime()) / 86_400_000;
  if (ageDays > REUSE_MAX_DAYS) refuse(`fetched ${Math.floor(ageDays)} days ago (limit ${REUSE_MAX_DAYS}); fetch it again with --url`);
  const text = await getSourceText(o.reuse);
  if (text == null) refuse("its text file is missing; fetch it again with --url");

  if (dbMode()) await q("insert into ingest.run_sources (run_id, source_id) values ($1, $2) on conflict do nothing", [o.run, src.id]);
  else localUpsert("run_sources", { run_id: o.run, source_id: src.id, linked_at: new Date().toISOString() }, ["run_id", "source_id"]);

  const chars = text.replace(/\[page \d+\]/g, "").trim().length;
  out({
    ok: true,
    reused: true,
    source_id: src.id,
    sha256: o.reuse,
    kind: src.kind,
    url: src.url,
    final_url: src.final_url,
    fetched_at: src.fetched_at,
    chars,
    title: src.title,
    text_file: path.join(cacheDir(), `${o.reuse}.txt`), // read this file; quote only from it
    warnings: chars < 200 ? ["little_or_no_text: scanned PDF or JS-rendered page; do not quote from it, find another official source or mark ambiguous"] : [],
  });
}

async function main() {
  const o = args();
  if (o.reuse) return reuse(o);
  const ua = userAgent();
  const url = new URL(o.url);
  const robots = await robotsFor(url.origin, ua);
  if (!robotsAllows(robots.rules, url.pathname + url.search)) {
    out({ ok: false, reason: "robots_disallow", url: o.url, robots_status: robots.status });
    process.exit(3);
  }
  const interval = Math.max(env.minIntervalMs, robots.crawlDelay * 1000);

  let res, buf, lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      res = await withHostLock(url.host, async () => {
        await throttle(url.host, interval);
        return fetch(o.url, {
          headers: { "User-Agent": ua, Accept: "text/html,application/pdf;q=0.9,text/plain;q=0.8,*/*;q=0.1", "Accept-Language": "de,en;q=0.8" },
          redirect: "follow",
          signal: AbortSignal.timeout(45_000),
        });
      });
      if (res.status === 429 || res.status >= 500) { lastErr = `HTTP ${res.status}`; await sleep(2000 * 2 ** attempt); continue; }
      buf = Buffer.from(await res.arrayBuffer());
      break;
    } catch (e) { lastErr = String(e); await sleep(2000 * 2 ** attempt); }
  }
  if (!res || !buf) { out({ ok: false, reason: "fetch_failed", url: o.url, error: lastErr }); process.exit(4); }
  if (!res.ok) { out({ ok: false, reason: "http_error", url: o.url, http_status: res.status }); process.exit(4); }

  // Redirects may leave the original host: re-check robots for the final URL.
  const finalUrl = res.url || o.url;
  const fu = new URL(finalUrl);
  if (fu.origin !== url.origin) {
    const r2 = await robotsFor(fu.origin, ua);
    if (!robotsAllows(r2.rules, fu.pathname + fu.search)) { out({ ok: false, reason: "robots_disallow_after_redirect", url: finalUrl }); process.exit(3); }
  }

  const ctype = (res.headers.get("content-type") || "").toLowerCase();
  const charset = ctype.match(/charset=([^;]+)/)?.[1]?.trim();
  const isPdf = ctype.includes("pdf") || buf.subarray(0, 5).toString("latin1") === "%PDF-";
  const isHtml = !isPdf && (ctype.includes("html") || /^\s*<(!doctype|html)/i.test(buf.subarray(0, 200).toString("latin1")));
  const isText = !isPdf && !isHtml && ctype.startsWith("text/");
  if (!isPdf && !isHtml && !isText) { out({ ok: false, reason: "unsupported_content", url: finalUrl, content_type: ctype }); process.exit(5); }

  const extracted = isPdf ? await pdfToText(buf) : isHtml ? await htmlToText(buf, charset) : { pages: null, text: buf.toString("utf8") };
  const hash = sha256(buf);
  const ext = isPdf ? "pdf" : isHtml ? "html" : "txt";
  const raw = await putObject(`${hash}.${ext}`, buf, isPdf ? "application/pdf" : isHtml ? "text/html" : "text/plain");
  const txt = await putObject(`${hash}.txt`, Buffer.from(extracted.text, "utf8"), "text/plain; charset=utf-8");

  const row = {
    url: o.url,
    final_url: finalUrl,
    kind: o.kind,
    institution_id: await institutionIdBySlug(o.institution),
    title: o.title || extracted.title || null,
    language: o.language || null,
    document_date: o["document-date"] || null,
    valid_from: o["valid-from"] || null,
    fetched_at: new Date().toISOString(),
    http_status: res.status,
    sha256: hash,
    storage_path: `sources/${hash}.${ext}`,
    text_path: `sources/${hash}.txt`,
    run_id: o.run,
  };
  let id;
  if (dbMode()) {
    // One row per (url, content); the run that first saved it keeps run_id. Every run that uses it is linked
    // in ingest.run_sources, so a page shared by many programmes stays attached to all of them.
    const r = await q(
      `insert into ingest.sources (url, final_url, kind, institution_id, title, language, document_date, valid_from, fetched_at, http_status, sha256, storage_path, text_path, run_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       on conflict (url, sha256) do update set fetched_at = excluded.fetched_at, http_status = excluded.http_status, final_url = excluded.final_url
       returning id`,
      [row.url, row.final_url, row.kind, row.institution_id, row.title, row.language, row.document_date, row.valid_from, row.fetched_at, row.http_status, row.sha256, row.storage_path, row.text_path, row.run_id],
    );
    id = r[0].id;
    await q("insert into ingest.run_sources (run_id, source_id) values ($1, $2) on conflict do nothing", [row.run_id, id]);
  } else {
    const existing = localRead("sources").find((x) => x.url === row.url && x.sha256 === row.sha256);
    id = existing
      ? localUpsert("sources", { url: row.url, sha256: row.sha256, fetched_at: row.fetched_at, http_status: row.http_status, final_url: row.final_url }, ["url", "sha256"]).id
      : localUpsert("sources", row, ["url", "sha256"]).id;
    localUpsert("run_sources", { run_id: row.run_id, source_id: id, linked_at: existing?.linked_at ?? new Date().toISOString() }, ["run_id", "source_id"]);
  }

  const chars = extracted.text.replace(/\[page \d+\]/g, "").trim().length;
  out({
    ok: true,
    source_id: id,
    sha256: hash,
    kind: o.kind,
    url: o.url,
    final_url: finalUrl,
    http_status: res.status,
    content_type: ctype,
    pages: extracted.pages,
    chars,
    title: row.title,
    text_file: txt.local, // read this file; quote only from it
    storage: { raw: raw.remote, text: txt.remote },
    warnings: chars < 200 ? ["little_or_no_text: scanned PDF or JS-rendered page; do not quote from it, find another official source or mark ambiguous"] : [],
  });
}

main().then(closeDb, async (e) => { await closeDb(); die(String(e?.stack || e)); });
