// R4-00 item 2 — series via Audible, then page counts from Open Library.
// Usage: node scripts/spike/02-audible-series.mjs [--no-pages]
//
// Runs the app's own searchBooks() and seriesVolumes() from
// api/_lib/metadata-core.js, unmodified (fetch is wrapped for UA + rate limit).
// For each of the 25 series titles:
//   1. search Audible with "<title> <author>" and take the first result whose
//      title and author match the sample row;
//   2. read the series the app would pick (normalizeProduct: first entry with
//      a sequence) and check its name and position against the sample;
//   3. load the series' volumes and check the sample title sits at that
//      position in the returned (sorted) list;
//   4. look each volume up on Open Library (title= & author=) and record
//      whether a matching work in the top 3 has number_of_pages_median.
import { installPoliteFetch, loadSample, getJson, titleKey, fold, titleMatches, authorMatches, pct, table, save } from "./common.mjs";

installPoliteFetch();
const { searchBooks, seriesVolumes } = await import("../../api/_lib/metadata-core.js");

const WITH_PAGES = !process.argv.includes("--no-pages");
const seriesKey = (s) => fold(s).toLowerCase().replace(/^the /, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const seriesNameMatches = (got, want) => {
  const g = seriesKey(got), w = seriesKey(want);
  return !!g && (g === w || g.includes(w) || w.includes(g));
};

async function olPages(vol) {
  const fields = "key,title,author_name,number_of_pages_median";
  const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(vol.title)}&author=${encodeURIComponent(vol.author ?? "")}&limit=5&fields=${fields}`;
  const data = await getJson(url);
  const row = { id: "vol", title: vol.title, author: (vol.author ?? "").split(",")[0] };
  const d = (data.docs ?? []).slice(0, 3).find((x) => titleMatches(x.title, row) && authorMatches(x.author_name, row));
  return { matched: !!d, pages: d?.number_of_pages_median ?? null, olTitle: d?.title ?? null };
}

const sample = loadSample().filter((r) => r.kind === "series");
const results = [];
for (const row of sample) {
  const accepted = [row.position, ...row.alt_positions.split("|")].filter(Boolean).map(Number);
  const out = { id: row.id, title: row.title, expectedSeries: row.series, accepted };
  try {
    const s = await searchBooks(`${row.title} ${row.author}`, 10);
    out.source = s.source;
    const hit = s.source === "audible"
      ? s.results.find((p) => titleMatches(p.title, row) && authorMatches(p.author, row))
      : null;
    out.found = !!hit;
    out.audibleTitle = hit?.title ?? s.results[0]?.title ?? null;
    out.series = hit?.series ?? null;
    out.seriesNameOk = !!hit?.series && seriesNameMatches(hit.series.title, row.series);
    out.positionOk = out.seriesNameOk && accepted.includes(hit.series.position);
    if (hit?.series?.asin) {
      const v = await seriesVolumes(hit.series.asin);
      out.volumeCount = v.volumes.length;
      out.seriesTitle = v.series;
      out.volumes = v.volumes.map((x) => ({ position: x.position, title: x.title, author: x.author }));
      const at = v.volumes.find((x) => titleMatches(x.title, row));
      out.listedPosition = at?.position ?? null;
      out.orderOk = out.positionOk && !!at && accepted.includes(at.position);
      if (WITH_PAGES) {
        for (const vol of out.volumes) {
          try { Object.assign(vol, await olPages(vol)); }
          catch (e) { vol.error = e.message; }
        }
      }
    }
  } catch (e) {
    out.error = e.message;
  }
  results.push(out);
  console.error(`${row.id} ${out.orderOk ? "ok " : "-- "} ${row.title} -> ${out.series?.title ?? "no series"} #${out.series?.position ?? "?"} (${out.volumeCount ?? 0} vols)`);
}

const rows = results.map((r) => {
  const vols = r.volumes ?? [];
  return {
    id: r.id,
    title: r.title.slice(0, 30),
    "found": r.found ? "y" : "miss",
    "Audible series": (r.series?.title ?? "").slice(0, 34),
    "#": r.series?.position ?? "",
    "name ok": r.seriesNameOk ? "y" : "",
    "pos ok": r.positionOk ? "y" : "",
    "in list ok": r.orderOk ? "y" : "",
    vols: r.volumeCount ?? "",
    "vols w/ pages": WITH_PAGES && vols.length ? `${vols.filter((v) => v.pages).length}/${vols.length}` : "",
  };
});
console.log(table(rows, Object.keys(rows[0])));

const n = results.length;
const allVols = results.flatMap((r) => r.volumes ?? []);
const passSeries = results.filter((r) => r.orderOk);
const passVols = passSeries.flatMap((r) => r.volumes ?? []);
const summary = {
  foundOnAudible: pct(results.filter((r) => r.found).length, n),
  seriesNameCorrect: pct(results.filter((r) => r.seriesNameOk).length, n),
  seriesAndPositionCorrect: pct(results.filter((r) => r.positionOk).length, n),
  seriesAndOrderCorrect: pct(passSeries.length, n),
  volumesTotal: allVols.length,
  volumesWithPages_all: WITH_PAGES ? pct(allVols.filter((v) => v.pages).length, allVols.length) : "skipped",
  volumesWithPages_correctSeriesOnly: WITH_PAGES ? pct(passVols.filter((v) => v.pages).length, passVols.length) : "skipped",
  volumesMatchedOnOL: WITH_PAGES ? pct(allVols.filter((v) => v.matched).length, allVols.length) : "skipped",
};
console.log("\nSummary:");
console.log(JSON.stringify(summary, null, 2));
console.log("\nThresholds: series + order >= 80% of 25; volumes with page count >= 70%");
console.error("saved", save("02-audible-series.json", { ranAt: new Date().toISOString(), summary, results }));
