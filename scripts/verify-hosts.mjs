// Route baseline for INV-1(i): what each public path on a host answers with.
//
// Requests a fixed list of paths the way `curl -sI` does (HEAD, redirects not
// followed) and records the status code and Content-Type of each. /v1/messages
// is requested with GET, as the plan specifies, since that is the method a
// stray browser visit uses.
//
// Usage:
//   node scripts/verify-hosts.mjs                 check audiolib.io against the baseline
//   node scripts/verify-hosts.mjs --record        (re)write the baseline
//   node scripts/verify-hosts.mjs --host <url>    another host, e.g. a preview
//   node scripts/verify-hosts.mjs --file <path>   another baseline file
//
// The baseline is docs/baselines/audiolib-routes.json, recorded once in R0
// against production before any StoryLib change shipped. Re-record it only in a
// PR that says why (plan R0-02, "Re-baselining"). R8 extends this script to
// storylib.io.
//
// Exit code: 0 when every route matches, 1 on any difference or request error.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// A syntactically valid id that belongs to no library. /share/* is a static
// rewrite to index.html (vercel.json), so the answer doesn't depend on the id.
const SHARE_ID = "00000000-0000-4000-8000-000000000000";

export const ROUTES = [
  { path: "/" },
  { path: "/signin" },
  { path: "/login" },
  { path: `/share/${SHARE_ID}` },
  { path: "/no-such-page-xyz" },
  { path: "/robots.txt" },
  { path: "/sitemap.xml" },
  { path: "/favicon.svg" },
  { path: "/favicon.ico" },
  { path: "/apple-touch-icon.png" },
  { path: "/icon-512.png" },
  { path: "/api/metadata?q=dune" },
  { path: "/v1/messages", method: "GET" },
];

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

export async function probe(host, { path, method = "HEAD" }) {
  const res = await fetch(new URL(path, host), {
    method,
    redirect: "manual",
    headers: { "User-Agent": "route-baseline/1.0" },
    signal: AbortSignal.timeout(20_000),
  });
  // A body is never needed; release the connection.
  await res.body?.cancel().catch(() => {});
  return {
    path,
    method,
    status: res.status,
    content_type: res.headers.get("content-type"),
    ...(res.status >= 300 && res.status < 400 ? { location: res.headers.get("location") } : {}),
  };
}

async function main() {
  const host = arg("--host") ?? "https://audiolib.io";
  const file = resolve(root, arg("--file") ?? "docs/baselines/audiolib-routes.json");
  const record = process.argv.includes("--record");

  const results = [];
  let failed = false;
  for (const route of ROUTES) {
    try {
      results.push(await probe(host, route));
    } catch (e) {
      failed = true;
      results.push({ path: route.path, method: route.method ?? "HEAD", error: e.message });
    }
  }

  if (record) {
    if (failed) {
      console.error("Not recording: some requests failed.");
      for (const r of results.filter((r) => r.error)) console.error(`  ${r.method} ${r.path}: ${r.error}`);
      process.exit(1);
    }
    mkdirSync(dirname(file), { recursive: true });
    const body = { host, recorded: new Date().toISOString().slice(0, 10), routes: results };
    writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
    console.log(`Recorded ${results.length} routes from ${host} to ${file}`);
    for (const r of results) console.log(`  ${String(r.status).padEnd(4)} ${r.method.padEnd(4)} ${r.path}  ${r.content_type ?? "-"}`);
    return;
  }

  const baseline = JSON.parse(readFileSync(file, "utf8"));
  const expected = new Map(baseline.routes.map((r) => [`${r.method} ${r.path}`, r]));
  let diffs = 0;
  for (const r of results) {
    const key = `${r.method} ${r.path}`;
    const want = expected.get(key);
    const same = want && !r.error &&
      want.status === r.status && want.content_type === r.content_type && want.location === r.location;
    if (!same) {
      diffs++;
      console.log(`DIFF ${key}`);
      console.log(`  baseline: ${want ? `${want.status} ${want.content_type}${want.location ? ` -> ${want.location}` : ""}` : "(not in baseline)"}`);
      console.log(`  now:      ${r.error ? `error: ${r.error}` : `${r.status} ${r.content_type}${r.location ? ` -> ${r.location}` : ""}`}`);
    } else {
      console.log(`ok   ${key}  ${r.status} ${r.content_type}`);
    }
  }
  console.log(`\n${results.length - diffs}/${results.length} routes match ${file} on ${host}`);
  process.exit(diffs ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
