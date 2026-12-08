// The invariance job's comparison rules (scripts/ui-test/compare-lib.mjs) and
// the capture text normalisation (scripts/ui-test/capture.mjs).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { compareCaptures, loadTolerances, renderReport } from "../scripts/ui-test/compare-lib.mjs";
import { normaliseText } from "../scripts/ui-test/capture.mjs";

function png(width, height, paint = () => [255, 255, 255]) {
  const p = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      const i = (y * width + x) * 4;
      p.data[i] = r; p.data[i + 1] = g; p.data[i + 2] = b; p.data[i + 3] = 255;
    }
  }
  return PNG.sync.write(p);
}

function captureSet(root, steps) {
  for (const [step, { text, image }] of Object.entries(steps)) {
    const base = path.join(root, step);
    mkdirSync(path.dirname(base), { recursive: true });
    if (text !== undefined) writeFileSync(`${base}.txt`, text);
    if (image !== undefined) writeFileSync(`${base}.png`, image);
  }
}

function dirs() {
  const root = mkdtempSync(path.join(tmpdir(), "invariance-"));
  return { baseDir: path.join(root, "base"), headDir: path.join(root, "head"), diffDir: path.join(root, "diffs") };
}

const WHITE = png(4, 4);
const ONE_DOT = png(4, 4, (x, y) => (x === 1 && y === 2 ? [0, 0, 0] : [255, 255, 255]));

test("identical captures compare clean", () => {
  const d = dirs();
  const steps = { "coverage/sign-in": { text: "Hello\n", image: WHITE } };
  captureSet(d.baseDir, steps);
  captureSet(d.headDir, steps);
  const r = compareCaptures(d);
  assert.deepEqual(r.compared, ["coverage/sign-in"]);
  assert.deepEqual(r.failures, []);
  assert.equal(existsSync(d.diffDir), false, "no diff images when nothing differs");
});

test("a single differing pixel fails and writes a diff image", () => {
  const d = dirs();
  captureSet(d.baseDir, { "coverage/a": { text: "x\n", image: WHITE } });
  captureSet(d.headDir, { "coverage/a": { text: "x\n", image: ONE_DOT } });
  const r = compareCaptures(d);
  assert.equal(r.failures.length, 1);
  assert.equal(r.failures[0].kind, "pixels");
  assert.match(r.failures[0].detail, /^1 pixels differ/);
  assert.ok(existsSync(path.join(d.diffDir, "coverage/a.png")));
});

test("any text difference fails, and the report names the first differing line", () => {
  const d = dirs();
  captureSet(d.baseDir, { "mobile-audit/05": { text: "Want to Listen\nOther\n" } });
  captureSet(d.headDir, { "mobile-audit/05": { text: "Want to Listen\nOther \n" } });
  const r = compareCaptures(d);
  assert.equal(r.failures[0].kind, "text");
  assert.match(r.failures[0].detail, /^line 2:/);
});

test("a tolerance allows up to its pixel count, with its reason in the report", () => {
  const d = dirs();
  captureSet(d.baseDir, { "coverage/a": { image: WHITE } });
  captureSet(d.headDir, { "coverage/a": { image: ONE_DOT } });
  const r = compareCaptures({ ...d, tolerances: { "coverage/a": { pixels: 1, reason: "caret blink" } } });
  assert.deepEqual(r.failures, []);
  assert.equal(r.tolerated[0].reason, "caret blink");
});

test("a step missing on HEAD fails; a step only on HEAD is new and does not", () => {
  const d = dirs();
  captureSet(d.baseDir, { "coverage/gone": { text: "a\n" }, "coverage/kept": { text: "b\n" } });
  captureSet(d.headDir, { "coverage/kept": { text: "b\n" }, "coverage/added": { text: "c\n" } });
  const r = compareCaptures(d);
  assert.deepEqual(r.failures.map((f) => [f.step, f.kind]), [["coverage/gone", "missing"]]);
  assert.deepEqual(r.newSteps, ["coverage/added"]);
  assert.match(renderReport(r, { baselineRef: "b", headRef: "h" }), /## New — not compared\n\n- coverage\/added/);
});

test("screenshots of different sizes fail without throwing", () => {
  const d = dirs();
  captureSet(d.baseDir, { "coverage/a": { image: WHITE } });
  captureSet(d.headDir, { "coverage/a": { image: png(4, 5) } });
  assert.match(compareCaptures(d).failures[0].detail, /size 4x4 vs 4x5/);
});

test("tolerances must carry a pixel count and a reason", () => {
  const root = mkdtempSync(path.join(tmpdir(), "tol-"));
  const file = path.join(root, "t.json");
  writeFileSync(file, JSON.stringify({ _note: "ignored", "coverage/a": { pixels: 3 } }));
  assert.throws(() => loadTolerances(file), /needs a "reason"/);
  writeFileSync(file, JSON.stringify({ "coverage/a": { pixels: 3, reason: "font hinting" } }));
  assert.deepEqual(loadTolerances(file), { "coverage/a": { pixels: 3, reason: "font hinting" } });
});

test("capture text is whitespace-normalised and per-run values are replaced", () => {
  const raw = "  Share  link\t\n\n https://audiolib.io/share/0f8fad5b-d9cb-469f-a165-70867728950e \nalib_" + "A".repeat(43) + "  ok ";
  assert.equal(normaliseText(raw), "Share link\nhttps://audiolib.io/share/<uuid>\n<token> ok\n");
});
