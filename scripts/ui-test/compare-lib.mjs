// Comparison of two capture sets (baseline vs HEAD) for the invariance job.
// Pure apart from file I/O, so test/compare.test.js can exercise it without a
// browser. Driven by compare.mjs.
//
// A capture set is a directory tree of <step>.txt and <step>.png pairs (one
// subdirectory per suite). Steps are matched by their path relative to the
// root, e.g. "coverage/sign-in".
//
//   - text: byte-identical, always. No tolerance exists for text.
//   - pixels: pixelmatch at threshold 0, anti-aliased pixels counted. A step
//     may have a tolerance in invariance-tolerances.json, with a reason.
//   - a step in the baseline but not on HEAD fails ("missing").
//   - a step on HEAD but not in the baseline is reported "new — not compared"
//     and never fails (plan R0-02: new steps are appended, not inserted).
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

export function listSteps(root) {
  const steps = new Set();
  if (!existsSync(root)) return steps;
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(txt|png)$/.test(entry)) {
        steps.add(path.relative(root, full).replace(/\.(txt|png)$/, "").split(path.sep).join("/"));
      }
    }
  };
  walk(root);
  return steps;
}

export function loadTolerances(file) {
  if (!file || !existsSync(file)) return {};
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const out = {};
  for (const [step, t] of Object.entries(raw)) {
    if (step.startsWith("_")) continue;
    if (!Number.isInteger(t?.pixels) || t.pixels < 0) throw new Error(`${file}: "${step}" needs a whole-number "pixels"`);
    if (typeof t.reason !== "string" || !t.reason.trim()) throw new Error(`${file}: "${step}" needs a "reason"`);
    out[step] = t;
  }
  return out;
}

function firstTextDifference(a, b) {
  const al = a.split("\n");
  const bl = b.split("\n");
  for (let i = 0; i < Math.max(al.length, bl.length); i++) {
    if (al[i] !== bl[i]) {
      return `line ${i + 1}: baseline ${JSON.stringify(al[i] ?? "(end)")} / HEAD ${JSON.stringify(bl[i] ?? "(end)")}`;
    }
  }
  return "texts differ";
}

export function compareCaptures({ baseDir, headDir, diffDir, tolerances = {} }) {
  const base = listSteps(baseDir);
  const head = listSteps(headDir);
  const failures = [];
  const compared = [];
  const tolerated = [];

  for (const step of [...base].sort()) {
    if (!head.has(step)) {
      failures.push({ step, kind: "missing", detail: "in the baseline, not on HEAD" });
      continue;
    }
    compared.push(step);

    const bt = path.join(baseDir, `${step}.txt`);
    const ht = path.join(headDir, `${step}.txt`);
    if (existsSync(bt) || existsSync(ht)) {
      if (!existsSync(bt) || !existsSync(ht)) {
        failures.push({ step, kind: "missing", detail: "text capture on one side only" });
      } else {
        const a = readFileSync(bt, "utf8");
        const b = readFileSync(ht, "utf8");
        if (a !== b) failures.push({ step, kind: "text", detail: firstTextDifference(a, b) });
      }
    }

    const bp = path.join(baseDir, `${step}.png`);
    const hp = path.join(headDir, `${step}.png`);
    if (existsSync(bp) || existsSync(hp)) {
      if (!existsSync(bp) || !existsSync(hp)) {
        failures.push({ step, kind: "missing", detail: "screenshot on one side only" });
        continue;
      }
      const a = PNG.sync.read(readFileSync(bp));
      const b = PNG.sync.read(readFileSync(hp));
      if (a.width !== b.width || a.height !== b.height) {
        failures.push({ step, kind: "pixels", detail: `size ${a.width}x${a.height} vs ${b.width}x${b.height}` });
        continue;
      }
      const diff = new PNG({ width: a.width, height: a.height });
      const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0, includeAA: true });
      const allowed = tolerances[step]?.pixels ?? 0;
      if (n > 0 && diffDir) {
        const out = path.join(diffDir, `${step}.png`);
        mkdirSync(path.dirname(out), { recursive: true });
        writeFileSync(out, PNG.sync.write(diff));
      }
      if (n > allowed) failures.push({ step, kind: "pixels", detail: `${n} pixels differ (allowed ${allowed})` });
      else if (n > 0) tolerated.push({ step, pixels: n, allowed, reason: tolerances[step].reason });
    }
  }

  const newSteps = [...head].filter((s) => !base.has(s)).sort();
  return { compared, failures, newSteps, tolerated };
}

export function renderReport({ compared, failures, newSteps, tolerated }, { baselineRef, headRef, suiteExits = [] }) {
  const lines = [
    "# AudioLib invariance report",
    "",
    `Baseline: \`${baselineRef}\` · HEAD: \`${headRef}\``,
    "",
    `- Steps compared: ${compared.length}`,
    `- Differences: ${failures.length}`,
    `- New steps (not compared): ${newSteps.length}`,
    "",
  ];
  const badRuns = suiteExits.filter((s) => s.code !== 0);
  if (badRuns.length) {
    lines.push("## Suite runs that failed", "");
    for (const s of badRuns) lines.push(`- ${s.tree} ${s.suite}: exit ${s.code} (log: \`${s.log}\`)`);
    lines.push("");
  }
  if (failures.length) {
    lines.push("## Differences", "", "| Step | Kind | Detail |", "|---|---|---|");
    for (const f of failures) lines.push(`| ${f.step} | ${f.kind} | ${f.detail.replace(/\|/g, "\\|")} |`);
    lines.push("");
  }
  if (tolerated.length) {
    lines.push("## Within tolerance", "");
    for (const t of tolerated) lines.push(`- ${t.step}: ${t.pixels}/${t.allowed} pixels — ${t.reason}`);
    lines.push("");
  }
  if (newSteps.length) {
    lines.push("## New — not compared", "");
    for (const s of newSteps) lines.push(`- ${s}`);
    lines.push("");
  }
  return lines.join("\n");
}
