// R4-00 item 1, follow-up — are Open Library and Audible crowd ratings on the
// same scale? AudioLib's thresholds (lukewarm < 3.8 in BookCard.jsx, crowd
// pick >= 4 in App.jsx, "Crowd 4.5+" filter, polarizing rule in
// metadata-core.js) were set against Audible averages. Reads item 1's saved
// Open Library numbers and fetches Audible's average for the same titles via
// the app's own searchBooks() (first result matching title + author).
//
// Usage: node scripts/spike/01c-rating-scale.mjs   (needs out/01-openlibrary-search.json)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installPoliteFetch, loadSample, OUT_DIR, titleMatches, authorMatches, pct, table, save } from "./common.mjs";

installPoliteFetch();
const { searchBooks } = await import("../../api/_lib/metadata-core.js");
const ol = new Map(JSON.parse(readFileSync(join(OUT_DIR, "01-openlibrary-search.json"), "utf8")).results
  .map((r) => [r.id, r.B.rank ? r.B : r.A]));

const rows = [];
for (const row of loadSample()) {
  const o = ol.get(row.id);
  let a = null;
  try {
    const { source, results } = await searchBooks(`${row.title} ${row.author}`, 5);
    if (source === "audible") a = results.find((p) => titleMatches(p.title, row) && authorMatches(p.author, row))?.public_rating ?? null;
  } catch { /* leave null */ }
  rows.push({
    id: row.id, title: row.title.slice(0, 30),
    "OL avg": o?.ratingAvg != null ? o.ratingAvg.toFixed(2) : "", "OL n": o?.ratingCount ?? "",
    "Audible avg": a?.average ?? "", "Audible n": a?.count ?? "",
    diff: o?.ratingAvg != null && a?.average != null ? (a.average - o.ratingAvg).toFixed(2) : "",
  });
  console.error(`${row.id} OL ${o?.ratingAvg ?? "-"} Audible ${a?.average ?? "-"}`);
}
console.log(table(rows, Object.keys(rows[0])));
const both = rows.filter((r) => r.diff !== "");
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const olAvgs = rows.filter((r) => r["OL avg"] !== "").map((r) => Number(r["OL avg"]));
const auAvgs = rows.filter((r) => r["Audible avg"] !== "").map((r) => Number(r["Audible avg"]));
const summary = {
  pairs: both.length,
  meanAudibleMinusOL: both.length ? mean(both.map((r) => Number(r.diff))).toFixed(2) : null,
  olBelow3_8: pct(olAvgs.filter((x) => x < 3.8).length, olAvgs.length),
  audibleBelow3_8: pct(auAvgs.filter((x) => x < 3.8).length, auAvgs.length),
  olAtLeast4_5: pct(olAvgs.filter((x) => x >= 4.5).length, olAvgs.length),
  audibleAtLeast4_5: pct(auAvgs.filter((x) => x >= 4.5).length, auAvgs.length),
};
console.log("\nSummary:\n" + JSON.stringify(summary, null, 2));
console.error("saved", save("01c-rating-scale.json", { ranAt: new Date().toISOString(), summary, rows }));
