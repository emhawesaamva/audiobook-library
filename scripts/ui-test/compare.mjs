// npm run test:invariance — AudioLib must look and read exactly as it did at
// the baseline (plan INV-1, R0-01, R0-02).
//
// 1. Checks out the baseline ref (tag `ebooks-baseline`) into its own git
//    worktree and runs `npm ci` there.
// 2. Starts a dev server for each tree: baseline on :5174, HEAD on :5173. Both
//    use HEAD's .env, so they talk to the same local Supabase stack and the
//    captures differ only in code.
// 3. Runs coverage.mjs and mobile-audit.mjs in capture mode in each tree, one
//    at a time (the suites share their throwaway test accounts).
// 4. Compares the captures by step name (compare-lib.mjs) and writes
//    scripts/ui-test/invariance-out/report.md plus a diff image per differing
//    screenshot.
//
// Exit 0 only when every suite run passed and there are no differences.
//
// Environment:
//   INVARIANCE_BASELINE=<ref>   compare against another ref.
//   INVARIANCE_BASELINE=WORKTREE
//                               use a copy of the working tree, uncommitted
//                               changes included, as the baseline: compares the
//                               code with itself, which is the R0-02
//                               determinism check.
//   INVARIANCE_SUITES=coverage  run only some suites (comma-separated:
//                               coverage, mobile-audit). Default: both.
//   INVARIANCE_REUSE_NODE_MODULES=1
//                               hard-link HEAD's node_modules into the baseline tree
//                               instead of `npm ci` (faster locally; CI never
//                               sets it).
//
// Requires: the local Supabase stack running and .env pointing at it
// (npm run db:start && npm run db:use-local), and Chrome.
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync, openSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compareCaptures, loadTolerances, renderReport } from "./compare-lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const OUT = path.join(HERE, "invariance-out");
const TOLERANCES = path.join(HERE, "invariance-tolerances.json");
const BASELINE_REF = process.env.INVARIANCE_BASELINE || "ebooks-baseline";
const SUITES = (process.env.INVARIANCE_SUITES || "coverage,mobile-audit").split(",").map((s) => s.trim()).filter(Boolean);
const PORTS = { baseline: 5174, head: 5173 };

const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();

function resolveRef(ref) {
  try {
    return git("rev-parse", "--verify", `${ref}^{commit}`);
  } catch {
    console.error(`Baseline ref "${ref}" does not exist. It is created when R0 merges (plan R0, "Done when").`);
    process.exit(2);
  }
}

async function waitForHttp(url, ms = 90_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} did not come up within ${ms / 1000}s`);
}

function startServer(tree, port, log) {
  const fd = openSync(log, "w");
  const child = spawn("npx", ["vite", "--port", String(port), "--strictPort"], {
    cwd: tree, stdio: ["ignore", fd, fd], detached: true,
  });
  return child;
}

function stopServer(child) {
  if (!child?.pid) return;
  try { process.kill(-child.pid, "SIGTERM"); } catch { /* already gone */ }
}

function runSuite(tree, suite, base, captureDir, log) {
  return new Promise((resolve) => {
    const fd = openSync(log, "w");
    const child = spawn("node", [path.join("scripts", "ui-test", `${suite}.mjs`)], {
      cwd: tree,
      stdio: ["ignore", fd, fd],
      env: { ...process.env, UI_TEST_BASE: base, UI_TEST_CAPTURE: captureDir },
    });
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

const FROM_WORKTREE = BASELINE_REF === "WORKTREE";
const baselineSha = FROM_WORKTREE ? git("rev-parse", "HEAD") : resolveRef(BASELINE_REF);
const headSha = git("rev-parse", "HEAD");
const dirty = git("status", "--porcelain").length > 0;

rmSync(OUT, { recursive: true, force: true });
mkdirSync(path.join(OUT, "logs"), { recursive: true });
const baselineTree = path.join(OUT, "baseline-tree");

if (!existsSync(path.join(ROOT, ".env"))) {
  console.error("No .env. Start the local stack and run: npm run db:use-local");
  process.exit(2);
}

console.log(`Baseline ${BASELINE_REF} (${baselineSha.slice(0, 8)}) vs HEAD (${headSha.slice(0, 8)}${dirty ? ", with uncommitted changes" : ""})`);
if (FROM_WORKTREE) {
  // Tracked and untracked files, minus anything .gitignore excludes.
  const files = git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0").filter(Boolean);
  for (const f of files) {
    if (!existsSync(path.join(ROOT, f))) continue; // deleted but not staged
    mkdirSync(path.dirname(path.join(baselineTree, f)), { recursive: true });
    cpSync(path.join(ROOT, f), path.join(baselineTree, f), { verbatimSymlinks: true });
  }
} else {
  git("worktree", "add", "--detach", baselineTree, baselineSha);
}

const servers = [];
let exitCode = 1;
try {
  cpSync(path.join(ROOT, ".env"), path.join(baselineTree, ".env"));
  if (process.env.INVARIANCE_REUSE_NODE_MODULES === "1") {
    // A hard-linked copy, not a symlink: the two dev servers must not share
    // node_modules/.vite, or each rewrites the other's pre-bundled React and
    // the page fails with "Invalid hook call".
    execFileSync("cp", ["-al", `${path.join(ROOT, "node_modules")}/.`, path.join(baselineTree, "node_modules")]);
    rmSync(path.join(baselineTree, "node_modules", ".vite"), { recursive: true, force: true });
  } else {
    console.log("npm ci in the baseline tree…");
    execFileSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: baselineTree, stdio: "inherit" });
  }

  const trees = { baseline: baselineTree, head: ROOT };
  for (const [name, tree] of Object.entries(trees)) {
    servers.push(startServer(tree, PORTS[name], path.join(OUT, "logs", `${name}-vite.log`)));
  }
  await Promise.all(Object.keys(trees).map((name) => waitForHttp(`http://localhost:${PORTS[name]}/`)));

  const suiteExits = [];
  for (const suite of SUITES) {
    for (const [name, tree] of Object.entries(trees)) {
      const log = path.join(OUT, "logs", `${name}-${suite}.log`);
      console.log(`${suite} on ${name}…`);
      const code = await runSuite(tree, suite, `http://localhost:${PORTS[name]}`,
        path.join(OUT, "captures", name, suite), log);
      suiteExits.push({ tree: name, suite, code, log: path.relative(ROOT, log) });
      console.log(`  exit ${code}`);
    }
  }

  const result = compareCaptures({
    baseDir: path.join(OUT, "captures", "baseline"),
    headDir: path.join(OUT, "captures", "head"),
    diffDir: path.join(OUT, "diffs"),
    tolerances: loadTolerances(TOLERANCES),
  });
  const report = renderReport(result, {
    baselineRef: FROM_WORKTREE ? "working tree" : `${BASELINE_REF} ${baselineSha.slice(0, 8)}`,
    headRef: `${headSha.slice(0, 8)}${dirty ? "+changes" : ""}`,
    suiteExits,
  });
  writeFileSync(path.join(OUT, "report.md"), report);
  console.log(`\n${report}`);

  const ranClean = suiteExits.every((s) => s.code === 0);
  const nothingCompared = result.compared.length === 0;
  if (nothingCompared) console.log("FAILED: no steps were compared.");
  exitCode = ranClean && !nothingCompared && result.failures.length === 0 ? 0 : 1;
} catch (e) {
  console.error(`FAILED: ${e.message}`);
} finally {
  for (const s of servers) stopServer(s);
  if (FROM_WORKTREE) rmSync(baselineTree, { recursive: true, force: true });
  else try { git("worktree", "remove", "--force", baselineTree); } catch { /* best effort */ }
}
process.exit(exitCode);
