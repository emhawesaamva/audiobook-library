// The MCP write boundary's column allowlist, snapshotted (plan R0-04, TEST-09).
// Run: npm test
//
// api/_lib/mcp-scope.js calls PostgREST with the service key, so RLS does not
// apply and the columns a token can write are exactly the ones that survive
// cleanBookFields and the scope's own stamping. This file pins that set to
// test/fixtures/mcp-writable-columns.json. Adding a column to BOOK_COLUMNS (the
// ebook work will) fails here until the fixture is edited in the same PR, so
// the change is visible in review.
//
// A column counts as writable when the value the caller sent is the value that
// reaches PostgREST. profile_id on insert is present in the body but stamped
// with the bound library, so it is not writable by the caller.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeScope, TABLES } from "../api/_lib/mcp-scope.js";
import { BOOK_COLUMNS } from "../src/lib/bookUtils.js";

const FIXTURE = new URL("./fixtures/mcp-writable-columns.json", import.meta.url);
const ENV = { supabaseUrl: "https://example.supabase.co", secretKey: "service-key" };
const MINE = "11111111-1111-4111-8111-111111111111";
const THEIRS = "22222222-2222-4222-8222-222222222222";
const ACCOUNT = "33333333-3333-4333-8333-333333333333";
const BOOK = "44444444-4444-4444-8444-444444444444";

// Columns no caller may ever write, whatever the fixture says.
const NEVER_WRITABLE = ["id", "profile_id", "account_id", "created_at", "updated_at"];

// One distinct value per column. rating must be a positive number and
// is_series false, or cleanBookFields would legitimately null them.
function probeRow() {
  const row = {};
  for (const col of [...BOOK_COLUMNS, ...NEVER_WRITABLE, "not_a_column"]) row[col] = `probe:${col}`;
  row.profile_id = THEIRS;
  row.rating = 4.5;
  row.is_series = false;
  return row;
}

function captureBodies() {
  const bodies = [];
  globalThis.fetch = async (_url, init = {}) => {
    if (init.body) bodies.push(JSON.parse(init.body));
    const body = JSON.stringify([{ id: BOOK, profile_id: MINE, title: "x" }]);
    return {
      ok: true, status: 200, headers: new Map([["content-range", "0-0/0"]]),
      text: async () => body, json: async () => JSON.parse(body),
    };
  };
  return bodies;
}

function writable(sent, probe) {
  return Object.keys(sent).filter((k) => sent[k] === probe[k]).sort();
}

async function writableColumns() {
  const scope = makeScope(ENV, { accountId: ACCOUNT, profileId: MINE, tokenId: "tok", canWrite: true });
  const probe = probeRow();
  const bodies = captureBodies();
  await scope.insertBooks([probe]);
  await scope.patchBook(BOOK, probe);
  const [[inserted], patched] = bodies;
  return { insert: writable(inserted, probe), update: writable(patched, probe) };
}

test("R0-04 the MCP's writable book columns match the fixture", async () => {
  const fixture = JSON.parse(readFileSync(FIXTURE, "utf8"));
  assert.deepEqual(
    await writableColumns(),
    { insert: fixture.insert, update: fixture.update },
    "The columns an MCP token can write changed. If that is intended, edit " +
      "test/fixtures/mcp-writable-columns.json in the same PR so review sees it."
  );
});

test("R0-04 id, profile_id, account_id, created_at and updated_at are never writable", async () => {
  const cols = await writableColumns();
  for (const path of ["insert", "update"]) {
    for (const col of NEVER_WRITABLE) {
      assert.ok(!cols[path].includes(col), `${col} is writable on ${path}`);
    }
  }
});

test("R0-04 a patch cannot move a book into another library", async () => {
  const bodies = captureBodies();
  const scope = makeScope(ENV, { accountId: ACCOUNT, profileId: MINE, tokenId: "tok", canWrite: true });
  await scope.patchBook(BOOK, { profile_id: THEIRS, title: "Kept" });
  assert.deepEqual(bodies, [{ title: "Kept" }]);
});

test("R0-04 the MCP can reach exactly five tables", () => {
  assert.deepEqual([...TABLES], ["books", "book_reads", "profiles", "user_settings", "mcp_tokens"]);
});
