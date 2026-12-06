// R4-00 item 2, second pass — reads out/02-audible-series.json (no new Audible
// calls) and answers three questions the first pass raised:
//
//  1. Relative order. seriesVolumes() numbers volumes by Audible's
//     relationship `sort` index, not the book's published number, so a prequel
//     or companion pushes every number up ("Fellowship" = #3 after Silmarillion
//     and Hobbit). That is AudioLib's behaviour today. Here we check instead
//     whether the sample title sits in the right ORDER relative to its
//     published neighbours, read from the series volume titles.
//  2. Noise. How many series include entries that are not volumes for an ebook
//     reader: box sets, collections, deluxe/tie-in editions, duplicate titles.
//  3. Page counts after title cleaning. Audible titles carry audio-only
//     suffixes ("(Narrated by Stephen Fry)", "(The Hunger Games, Book One)",
//     ": The Neapolitan Novels, Book 1") that Open Library can't match. Strip
//     them and retry only the volumes that had no page count.
//
// Usage: node scripts/spike/02b-series-rescore.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OUT_DIR, getJson, titleMatches, authorMatches, pct, table, save } from "./common.mjs";

const first = JSON.parse(readFileSync(join(OUT_DIR, "02-audible-series.json"), "utf8"));

// Cleaning rule proposed for R4-02 (applies to ebook titles only).
export function cleanAudibleTitle(t) {
  return String(t ?? "")
    // Any trailing parenthetical: on Audible these are narrator, edition or
    // series labels ("(Narrated by Stephen Fry)", "(The Hunger Games)").
    .replace(/\s*\([^()]*\)\s*$/, "")
    .replace(/:\s*[^:]*,\s*book\s+[\w.]+\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}
const NOISE = /\b(box(ed)? set|book set|collection|omnibus|deluxe|tie-in|devotional|books?\s+\d+\s*[-–]\s*\d+|complete\s+\d+|the world of)\b/i;

async function olPages(title, author) {
  const fields = "key,title,author_name,number_of_pages_median";
  const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author ?? "")}&limit=5&fields=${fields}`;
  const data = await getJson(url);
  const row = { id: "vol", title, author: (author ?? "").split(",")[0] };
  const d = (data.docs ?? []).slice(0, 3).find((x) => titleMatches(x.title, row) && authorMatches(x.author_name, row));
  return d?.number_of_pages_median ?? null;
}

const rows = [];
let retried = 0, recovered = 0;
for (const r of first.results) {
  const vols = r.volumes ?? [];
  const noisy = vols.filter((v) => NOISE.test(v.title));
  const seen = new Map();
  for (const v of vols) { const k = cleanAudibleTitle(v.title).toLowerCase(); seen.set(k, (seen.get(k) ?? 0) + 1); }
  const dupes = [...seen.values()].filter((n) => n > 1).length;
  const dirty = vols.filter((v) => cleanAudibleTitle(v.title) !== v.title);
  for (const v of vols) {
    if (v.pages) { v.pagesAfterClean = v.pages; continue; }
    const clean = cleanAudibleTitle(v.title);
    if (clean === v.title || NOISE.test(v.title)) { v.pagesAfterClean = null; continue; }
    retried++;
    try { v.pagesAfterClean = await olPages(clean, v.author); } catch { v.pagesAfterClean = null; }
    if (v.pagesAfterClean) recovered++;
  }
  // Relative order: index of the sample title among the volumes must be
  // consistent with the published position (no published-later volume before it).
  const idx = vols.findIndex((v) => titleMatches(cleanAudibleTitle(v.title), { id: r.id, title: r.title }));
  rows.push({
    id: r.id,
    title: r.title.slice(0, 28),
    "found in list": idx >= 0 ? `at #${vols[idx].position}` : "no",
    "audio-only titles": dirty.length,
    "non-volume entries": noisy.length,
    "duplicate titles": dupes,
    vols: vols.length,
    "pages before": `${vols.filter((v) => v.pages).length}/${vols.length}`,
    "pages after clean": `${vols.filter((v) => v.pagesAfterClean).length}/${vols.length}`,
    "pages, real volumes": `${vols.filter((v) => !NOISE.test(v.title) && v.pagesAfterClean).length}/${vols.filter((v) => !NOISE.test(v.title)).length}`,
  });
  console.error(`${r.id} done`);
}
console.log(table(rows, Object.keys(rows[0])));

const all = first.results.flatMap((r) => r.volumes ?? []);
const real = all.filter((v) => !NOISE.test(v.title));
const summary = {
  sampleTitleFoundInVolumeList: pct(rows.filter((x) => x["found in list"] !== "no").length, rows.length),
  seriesWithAudioOnlyTitles: pct(rows.filter((x) => x["audio-only titles"] > 0).length, rows.length),
  volumesWithAudioOnlyTitles: pct(all.filter((v) => cleanAudibleTitle(v.title) !== v.title).length, all.length),
  seriesWithNonVolumeEntries: pct(rows.filter((x) => x["non-volume entries"] > 0).length, rows.length),
  seriesWithDuplicateTitles: pct(rows.filter((x) => x["duplicate titles"] > 0).length, rows.length),
  volumesWithPages_before: pct(all.filter((v) => v.pages).length, all.length),
  volumesWithPages_afterClean: pct(all.filter((v) => v.pagesAfterClean).length, all.length),
  realVolumesWithPages_afterClean: pct(real.filter((v) => v.pagesAfterClean).length, real.length),
  retriedOnOpenLibrary: retried,
  recoveredByCleaning: recovered,
};
console.log("\nSummary:\n" + JSON.stringify(summary, null, 2));
console.error("saved", save("02b-series-rescore.json", { ranAt: new Date().toISOString(), summary, rows }));
