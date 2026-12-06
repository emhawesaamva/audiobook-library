// R4-00 item 2, third pass — would the published volume NUMBER be right if the
// ebook path read Audible's relationship `sequence` instead of `sort`?
//
// seriesVolumes() (metadata-core.js) numbers volumes by `relationship.sort`,
// an ordinal sort index, so prequels and companions shift every number
// ("The Fellowship of the Ring" shows as #3). Each relationship also carries
// `sequence` (Fellowship = "1", The Hobbit = "0.5"). For each sample series
// this fetches the series product once and reads the `sequence` of the
// relationship(s) whose `sort` equals the sample title's listed position.
//
// Usage: node scripts/spike/02c-series-sequence.mjs   (needs out/02-audible-series.json)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OUT_DIR, getJson, pct, table, save } from "./common.mjs";

const first = JSON.parse(readFileSync(join(OUT_DIR, "02-audible-series.json"), "utf8"));
const rows = [];
for (const r of first.results) {
  const asin = r.series?.asin;
  const out = { id: r.id, title: r.title.slice(0, 30), accepted: r.accepted.join("|"), "sort (shown today)": r.listedPosition ?? "" };
  if (asin && r.listedPosition != null) {
    const data = await getJson(`https://api.audible.com/1.0/catalog/products/${asin}?response_groups=relationships`);
    const rels = (data.product?.relationships ?? []).filter((x) => x.relationship_type === "series" && x.relationship_to_product === "child");
    const seqs = [...new Set(rels.filter((x) => Number(x.sort) === r.listedPosition).map((x) => x.sequence))];
    out.sequence = seqs.join(", ");
    out["sort ok"] = r.accepted.includes(r.listedPosition) ? "y" : "";
    out["sequence ok"] = seqs.some((s) => r.accepted.includes(Number(s))) ? "y" : "";
  }
  rows.push(out);
  console.error(`${r.id} sort=${out["sort (shown today)"]} sequence=${out.sequence ?? "-"}`);
}
console.log(table(rows, Object.keys(rows[0])));
const summary = {
  positionCorrect_usingSort_today: pct(rows.filter((x) => x["sort ok"]).length, rows.length),
  positionCorrect_usingSequence: pct(rows.filter((x) => x["sequence ok"]).length, rows.length),
};
console.log("\nSummary:\n" + JSON.stringify(summary, null, 2));
console.error("saved", save("02c-series-sequence.json", { ranAt: new Date().toISOString(), summary, rows }));
