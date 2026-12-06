// R4-00 item 3 — OverDrive Thunder ebook formats and availability.
// Usage: node scripts/spike/03-overdrive-thunder.mjs [libraryKey]   (default lapl)
//
// Step 1 (discovery): search a few known titles with NO format filter and list
//   every format id Thunder reports, grouped by the item's type (ebook /
//   audiobook / …). That is the evidence for the format= list, not a guess.
// Step 2: run the plan's expected ebook list over all 50 sample titles, using
//   the same matching rules as libbyAvailability() in metadata-core.js
//   (normalised title prefix match, English-only), and record
//   owned / available / estimatedWaitDays / holds / copies.
// Step 3: the same 50 with the audiobook list the app uses today, so the two
//   can be compared on the same sample.
import { loadSample, getJson, pct, table, save } from "./common.mjs";

const LIB = process.argv[2] ?? "lapl";
const BASE = `https://thunder.api.overdrive.com/v2/libraries/${encodeURIComponent(LIB)}/media`;
const EBOOK_FORMATS = "ebook-overdrive,ebook-epub-adobe,ebook-kindle,ebook-epub-open,ebook-pdf-adobe";
const AUDIO_FORMATS = "audiobook-overdrive,audiobook-mp3";

// Same matcher as metadata-core.libbyAvailability.
const norm = (s) => (s ?? "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
function pick(items, title) {
  const target = norm(title);
  return (items ?? []).find((i) => {
    const t = norm(i.title);
    if (!(t === target || t.startsWith(target) || target.startsWith(t))) return false;
    const langs = (i.languages ?? []).map((l) => l?.id).filter(Boolean);
    return langs.length === 0 || langs.includes("en");
  });
}

async function availability(row, formats) {
  const q = encodeURIComponent(`${row.title} ${row.author}`.trim());
  const fmt = formats ? `&format=${formats}` : "";
  const data = await getJson(`${BASE}?query=${q}${fmt}&language=en&perPage=10`);
  const hit = pick(data.items, row.title);
  return {
    totalItems: data.totalItems ?? (data.items ?? []).length,
    matched: !!hit,
    type: hit?.type?.id ?? null,
    formats: hit ? (hit.formats ?? []).map((f) => f.id) : [],
    owned: !!hit?.isOwned,
    available: hit ? !!hit.isAvailable : null,
    waitDays: hit?.estimatedWaitDays ?? null,
    holds: hit?.holdsCount ?? null,
    copies: hit?.ownedCopies ?? null,
  };
}

// ---- step 1: discovery ----
const discovery = {};
for (const q of ["Dune Frank Herbert", "Pride and Prejudice Jane Austen", "Fourth Wing Rebecca Yarros", "Atomic Habits James Clear"]) {
  const data = await getJson(`${BASE}?query=${encodeURIComponent(q)}&perPage=24`);
  for (const i of data.items ?? []) {
    const t = i.type?.id ?? "?";
    discovery[t] ??= {};
    for (const f of i.formats ?? []) discovery[t][f.id] = (discovery[t][f.id] ?? 0) + 1;
  }
}
console.log(`Library: ${LIB}\n\nFormat ids seen, by item type (count of items carrying each):`);
console.log(JSON.stringify(discovery, null, 2));

// Does Thunder reject an unknown format id, or ignore it? (Tells us whether a
// wrong guess in the list would fail loudly or silently.)
let unknownFormat;
try {
  const r = await getJson(`${BASE}?query=dune&format=ebook-not-a-format&perPage=5`);
  unknownFormat = { status: 200, totalItems: r.totalItems ?? null, items: (r.items ?? []).length };
} catch (e) { unknownFormat = { error: e.message }; }
console.log("\nUnknown format id behaviour:", JSON.stringify(unknownFormat));

// ---- steps 2 and 3 ----
const sample = loadSample();
const results = [];
for (const row of sample) {
  const out = { id: row.id, title: row.title };
  try { out.ebook = await availability(row, EBOOK_FORMATS); } catch (e) { out.ebook = { error: e.message }; }
  try { out.audio = await availability(row, AUDIO_FORMATS); } catch (e) { out.audio = { error: e.message }; }
  results.push(out);
  console.error(`${row.id} ebook:${out.ebook.owned ? (out.ebook.available ? "avail" : `wait ${out.ebook.waitDays}`) : "absent"}  ${row.title}`);
}

const state = (a) => a.error ? "error" : !a.owned ? "absent" : a.available ? "available" : `wait ${a.waitDays ?? "?"}d`;
const rows = results.map((r) => ({
  id: r.id,
  title: r.title.slice(0, 34),
  "ebook type": r.ebook.type ?? "",
  "ebook state": state(r.ebook),
  holds: r.ebook.holds ?? "",
  copies: r.ebook.copies ?? "",
  "ebook formats": (r.ebook.formats ?? []).join(" "),
  "audiobook state": state(r.audio),
}));
console.log("\n" + table(rows, Object.keys(rows[0])));

const n = results.length;
const owned = results.filter((r) => r.ebook.owned);
const summary = {
  library: LIB,
  formatList: EBOOK_FORMATS,
  ebookMatched: pct(results.filter((r) => r.ebook.matched).length, n),
  ebookOwned: pct(owned.length, n),
  ebookAvailable: pct(owned.filter((r) => r.ebook.available).length, n),
  ebookWait: pct(owned.filter((r) => !r.ebook.available).length, n),
  ebookWaitWithEstimate: pct(owned.filter((r) => !r.ebook.available && r.ebook.waitDays != null).length, owned.filter((r) => !r.ebook.available).length),
  matchedTypeNotEbook: results.filter((r) => r.ebook.matched && r.ebook.type !== "ebook").map((r) => `${r.id}:${r.ebook.type}`),
  audiobookOwned: pct(results.filter((r) => r.audio.owned).length, n),
  errors: results.filter((r) => r.ebook.error || r.audio.error).map((r) => r.id),
};
console.log("\nSummary:");
console.log(JSON.stringify(summary, null, 2));
console.error("saved", save(`03-overdrive-thunder-${LIB}.json`, { ranAt: new Date().toISOString(), discovery, unknownFormat, summary, results }));
