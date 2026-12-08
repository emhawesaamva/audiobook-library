// File snapshots for the invariance tests. Node 20 (CI) has no built-in
// snapshot assertion, so this is a small one.
//
//   matchSnapshot(dir, name, value)
//
// A string is stored as <name>.txt, anything else as <name>.json, so prompts
// and CSV diff readably in review. A missing or different snapshot fails.
// To write or rewrite them on purpose:
//
//   UPDATE_SNAPSHOTS=1 npm test
//
// and commit the changed files with the change that caused them.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function matchSnapshot(dir, name, value) {
  const isText = typeof value === "string";
  const file = join(dir, `${name}.${isText ? "txt" : "json"}`);
  const actual = isText ? value : `${JSON.stringify(value, null, 2)}\n`;

  if (process.env.UPDATE_SNAPSHOTS === "1") {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, actual);
    return;
  }
  assert.ok(existsSync(file), `No snapshot at ${file}. Run UPDATE_SNAPSHOTS=1 npm test to create it.`);
  assert.equal(
    actual,
    readFileSync(file, "utf8"),
    `${file} no longer matches. If the change is intended, run UPDATE_SNAPSHOTS=1 npm test and commit the file.`
  );
}
