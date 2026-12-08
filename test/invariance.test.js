// AudioLib's contracts, snapshotted before the ebook work touches them (plan
// R0-03). Run: npm test
//
// Each test captures something AudioLib sends or shows to the outside world —
// the MCP server's handshake and catalogue, the URLs it calls upstream, the
// prompts it sends the model, the CSV it exports — and compares it byte for
// byte with test/fixtures/audiobook/. The StoryLib releases route all of these
// through a kind config; for an audiobook library none of them may change.
// test/helpers/snapshot.js explains how to update a snapshot on purpose.
//
// Offline: globalThis.fetch is stubbed throughout.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildServer } from "../api/_lib/mcp-core.js";
import { makeScope } from "../api/_lib/mcp-scope.js";
import { searchBooks, seriesVolumes, libbyAvailability } from "../api/_lib/metadata-core.js";
import {
  fetchRecommendations, autoRecommendQuery, identifyBookList, inferImportMapping,
  repairImportRows, identifyBook,
} from "../src/lib/ai.js";
import { booksToCSV } from "../src/lib/csv.js";
import { matchSnapshot } from "./helpers/snapshot.js";

const DIR = fileURLToPath(new URL("./fixtures/audiobook/", import.meta.url));
const snap = (name, value) => matchSnapshot(DIR, name, value);

const ENV = { supabaseUrl: "https://example.supabase.co", secretKey: "service-key" };
const PROFILE = "11111111-1111-4111-8111-111111111111";
const ACCOUNT = "33333333-3333-4333-8333-333333333333";

// A small audiobook library that exercises every branch the prompts and the
// CSV export take: loved and five-star books, one in progress, a series with
// volumes, and values that need CSV quoting.
const LIBRARY = [
  { title: "Project Hail Mary", author: "Andy Weir", narrator: "Ray Porter", genre: "Science Fiction",
    subgenre: "Hard SF", status: "read", rating: 5, loved: true, year: 2021, duration_minutes: 970,
    date_finished: "2026-03-02", tags: ["space", "favourites"], asin: "B08G9PRS1K" },
  { title: "The Thursday Murder Club", author: "Richard Osman", genre: "Mystery", status: "read",
    rating: 5, loved: false, notes: 'Funny, "cosy", and sharp\nWould re-listen' },
  { title: "Piranesi", author: "Susanna Clarke", genre: "Fantasy", status: "reading", rating: null },
  { title: "Dune", author: "Frank Herbert", genre: "Science Fiction", status: "dnf", rating: 2,
    dnf_reason: "Slow, in the middle" },
  { title: "The Expanse", author: "James S. A. Corey", is_series: true, genre: "Science Fiction",
    books: [
      { title: "Leviathan Wakes", author: "James S. A. Corey", status: "read", rating: 4, series_position: 1 },
      { title: "Caliban's War", author: "James S. A. Corey", status: "wanttoread", series_position: 2 },
    ] },
];

// ---- fetch capture ----------------------------------------------------------

function captureFetch(reply = () => ({})) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const r = reply(String(url));
    if (r instanceof Error) throw r;
    const body = JSON.stringify(r);
    return { ok: true, status: 200, headers: new Map(), text: async () => body, json: async () => JSON.parse(body) };
  };
  return calls;
}

// A model request as readable text: settings, then the system prompt and the
// user message verbatim.
function renderRequest(call) {
  const b = JSON.parse(call.init.body);
  return [
    `POST ${call.url}`,
    `model: ${b.model}`,
    `max_tokens: ${b.max_tokens}`,
    "--- system ---",
    b.system,
    ...b.messages.map((m) => `--- ${m.role} ---\n${m.content}`),
    "",
  ].join("\n");
}

const MODEL_REPLY = () => ({ content: [{ type: "text", text: '{"recommendations":[],"books":[],"mapping":{"title":"Title"},"rows":[]}' }] });

// ---- MCP ----------------------------------------------------------------------

test("R0-03 MCP initialize result, tools/list and prompts/list", async () => {
  captureFetch(() => []);
  const scope = makeScope(ENV, { accountId: ACCOUNT, profileId: PROFILE, tokenId: "tok", canWrite: true });
  const server = buildServer(scope);
  const client = new Client({ name: "invariance-test", version: "0.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
  try {
    snap("mcp-initialize", {
      serverInfo: client.getServerVersion(),
      capabilities: client.getServerCapabilities(),
    });
    snap("mcp-instructions", client.getInstructions());
    snap("mcp-tools-list", await client.listTools());
    snap("mcp-prompts-list", await client.listPrompts());
  } finally {
    await client.close();
    await server.close();
  }
});

// ---- upstream URLs -------------------------------------------------------------

const asRequest = ({ url, init }) => ({ url, headers: init.headers ?? null });

test("R0-03 metadata search URLs, primary and both fallbacks", async () => {
  // Every upstream fails, so searchBooks walks Audible -> Open Library -> iTunes.
  const calls = captureFetch(() => new Error("offline"));
  await searchBooks("dune frank herbert", 8);
  snap("url-search", calls.map(asRequest));
});

test("R0-03 series volume URLs", async () => {
  const calls = captureFetch((url) =>
    url.includes("asins=")
      ? { products: [] }
      : { product: { title: "The Expanse", relationships: [
          { relationship_type: "series", relationship_to_product: "child", asin: "B0ASIN0001", sort: "1" },
          { relationship_type: "series", relationship_to_product: "child", asin: "B0ASIN0002", sort: "2" },
        ] } }
  );
  await seriesVolumes("B0SERIES01");
  snap("url-series", calls.map(asRequest));
});

test("R0-03 Libby availability URL", async () => {
  const calls = captureFetch(() => ({ items: [] }));
  await libbyAvailability("fairfax", "The Thursday Murder Club", "Richard Osman");
  snap("url-libby-availability", calls.map(asRequest));
});

// ---- AI prompts ----------------------------------------------------------------

test("R0-03 recommender prompt, adult, teen and child libraries", async () => {
  for (const ageGroup of ["adult", "teens", "children"]) {
    const calls = captureFetch(MODEL_REPLY);
    await fetchRecommendations({ books: LIBRARY, profileName: "Sam", ageGroup, query: "Something like Project Hail Mary" });
    snap(`prompt-recommend-${ageGroup}`, renderRequest(calls[0]));
  }
});

test("R0-03 recommender prompt for an empty library, with the auto-recommender's settings", async () => {
  const calls = captureFetch(MODEL_REPLY);
  await fetchRecommendations({
    books: [], profileName: "Sam", ageGroup: "adult", model: "claude-test-model", maxTokens: 2000,
    query: autoRecommendQuery({ isEmpty: true, recGenres: [], lovedAuthors: [], excludeTitles: [] }),
  });
  snap("prompt-recommend-empty-library", renderRequest(calls[0]));
});

test("R0-03 auto-recommender queries", () => {
  snap("auto-recommend-queries", {
    coldStart: autoRecommendQuery({ isEmpty: true, recGenres: [], lovedAuthors: [], excludeTitles: [] }),
    coldStartSecondPick: autoRecommendQuery({
      isEmpty: true, recGenres: ["Fantasy"], lovedAuthors: [], excludeTitles: ["The Hobbit"],
    }),
    withLovedAuthors: autoRecommendQuery({
      isEmpty: false, recGenres: [], lovedAuthors: ["Andy Weir", "Richard Osman"],
      excludeTitles: ["Project Hail Mary", "The Thursday Murder Club"],
    }),
    noLovedAuthors: autoRecommendQuery({ isEmpty: false, recGenres: [], lovedAuthors: [], excludeTitles: [] }),
  });
});

test("R0-03 paste-a-list prompt", async () => {
  const calls = captureFetch(MODEL_REPLY);
  await identifyBookList("1. project hail mary - finished\n2. piranesi (reading)\n- the expanse??");
  snap("prompt-identify-list", renderRequest(calls[0]));
});

test("R0-03 import column-mapping prompt", async () => {
  const calls = captureFetch(MODEL_REPLY);
  await inferImportMapping({
    header: ["Book", "Writer", "Shelf", "Stars"],
    sampleRows: [["Project Hail Mary", "Andy Weir", "Done", "5"], ["Piranesi", "Susanna Clarke", "Now", ""]],
  });
  snap("prompt-import-mapping", renderRequest(calls[0]));
});

test("R0-03 import row-repair prompt", async () => {
  const calls = captureFetch(MODEL_REPLY);
  const books = [{ title: "Weir, Andy", author: "Project Hail Mary", date_finished: null, _unparsed: { date_finished: "13/05/2024" } }];
  await repairImportRows(books, [{ index: 0, book: books[0], reasons: ["unparseable date_finished"] }]);
  snap("prompt-import-repair", renderRequest(calls[0]));
});

test("R0-03 identify-a-book prompt", async () => {
  const calls = captureFetch(MODEL_REPLY);
  await identifyBook("the one where the astronaut wakes up alone and befriends a spider alien", "Sam").catch(() => {});
  snap("prompt-identify-book", renderRequest(calls[0]));
});

// ---- CSV export -----------------------------------------------------------------

test("R0-03 CSV export", () => {
  const csv = booksToCSV(LIBRARY);
  assert.ok(csv.includes("\r\n"), "rows are CRLF-separated");
  snap("export", csv);
});
