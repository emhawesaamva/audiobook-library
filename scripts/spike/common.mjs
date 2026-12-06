// Shared helpers for the R4-00 ebook data-source spike (throwaway; see
// docs/ebook-sources-spike.md). Every outbound request goes through
// politeFetch: generic User-Agent, at most one request per second per host,
// exponential back-off on 429/503. Nothing here identifies the owner.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const OUT_DIR = join(ROOT, "scripts", "spike", "out");
export const UA = "storylib-spike/0.1";

const realFetch = globalThis.fetch;
const lastHit = new Map();
const MIN_GAP_MS = 1100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function politeFetch(url, init = {}) {
  const host = new URL(url).host;
  for (let attempt = 0; ; attempt++) {
    const wait = (lastHit.get(host) ?? 0) + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastHit.set(host, Date.now());
    const headers = { ...(init.headers ?? {}), "User-Agent": UA };
    const r = await realFetch(url, { ...init, headers });
    if ((r.status === 429 || r.status === 503) && attempt < 5) {
      const retryAfter = Number(r.headers.get("retry-after")) || 0;
      const backoff = Math.max(retryAfter * 1000, 2000 * 2 ** attempt);
      console.error(`  ${r.status} from ${host}; backing off ${backoff} ms`);
      await sleep(backoff);
      continue;
    }
    return r;
  }
}

// Replace global fetch so code imported from api/_lib (metadata-core.js) runs
// unmodified but polite: its own "Mozilla/5.0 (AudiobookLibrary/2.0)" header
// is overwritten with the generic spike UA, and the rate limit applies.
export function installPoliteFetch() {
  globalThis.fetch = (url, init) => politeFetch(String(url), init);
}

export async function getJson(url) {
  const r = await politeFetch(url);
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
}

// Minimal RFC-4180 CSV parser (quoted fields, commas, doubled quotes).
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

export function loadSample() {
  return parseCsv(readFileSync(join(ROOT, "docs", "ebook-sources-sample.csv"), "utf8"));
}

// Title/author matching. Diacritics folded, subtitle dropped, punctuation
// stripped, leading article removed (mirrors bookUtils.titleKey, plus folding).
export function fold(s) {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
}
export function titleKey(t) {
  return fold(t).toLowerCase().split(":")[0].replace(/[^a-z0-9 ]/g, " ")
    .replace(/^(the|a|an) /, "").replace(/\s+/g, " ").trim();
}
// Known alternative titles for the same work (recorded, not guessed per run).
export const TITLE_ALIASES = {
  S04: ["1984"],
  S13: ["Sapiens: A Brief History of Humankind"],
  R11: ["Percy Jackson and the Lightning Thief"],
  R14: ["Three Body Problem"],
};
export function titleMatches(candidate, row) {
  const c = titleKey(candidate);
  const wants = [row.title, ...(TITLE_ALIASES[row.id] ?? [])].map(titleKey);
  return wants.some((w) => c === w || (w.length >= 8 && c.startsWith(w)) || (c.length >= 8 && w.startsWith(c)));
}
const AUTHOR_ALIASES = { R18: ["rowling"] };
export function authorMatches(names, row) {
  const list = (Array.isArray(names) ? names : [names]).filter(Boolean).map((n) => fold(n).toLowerCase());
  const surname = fold(row.author).toLowerCase().split(/\s+/).pop();
  const keys = [surname, ...(AUTHOR_ALIASES[row.id] ?? [])];
  return list.some((n) => keys.some((k) => n.includes(k)));
}

// GENRE_PATTERNS is not exported from metadata-core.js and app code must not
// change, so read the literal out of the source. This keeps the spike on the
// exact patterns the app ships rather than a copy that could drift.
export function loadGenrePatterns() {
  const src = readFileSync(join(ROOT, "api", "_lib", "metadata-core.js"), "utf8");
  const m = src.match(/const GENRE_PATTERNS = (\[[\s\S]*?\n\]);/);
  if (!m) throw new Error("GENRE_PATTERNS not found in metadata-core.js");
  return new Function(`return ${m[1]}`)();
}

export function pct(n, d) {
  return d ? `${((100 * n) / d).toFixed(0)}% (${n}/${d})` : "n/a";
}

export function table(rows, cols) {
  const w = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? "").length)));
  const line = (vals) => "| " + vals.map((v, i) => String(v ?? "").padEnd(w[i])).join(" | ") + " |";
  return [line(cols), "|" + w.map((n) => "-".repeat(n + 2)).join("|") + "|", ...rows.map((r) => line(cols.map((c) => r[c])))].join("\n");
}

export function save(name, data) {
  mkdirSync(OUT_DIR, { recursive: true });
  const p = join(OUT_DIR, name);
  writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
  return p;
}
