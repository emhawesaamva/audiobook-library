// R4-00 item 1 — Open Library search against the 50-title sample.
// Usage: node scripts/spike/01-openlibrary-search.mjs
//
// Two query shapes per title, because the plan doesn't fix one:
//   A  q=<title> <author>         (free text; what the user types into Add Book,
//                                  and what metadata-core's existing OL fallback sends)
//   B  title=<title>&author=<author>  (structured; what an auto-fill by known
//                                  title/author, e.g. Refresh metadata, would send)
// For the first matching work in the top 3 it records pages, cover, ratings,
// whether ratings_count_1…_5 came back, and the genre GENRE_PATTERNS derives
// from the work's subjects (two strategies, compared with the expected genre).
import { loadSample, getJson, titleMatches, authorMatches, loadGenrePatterns, pct, table, save } from "./common.mjs";

const FIELDS = [
  "key", "title", "author_name", "first_publish_year", "cover_i", "isbn",
  "number_of_pages_median", "ratings_average", "ratings_count",
  "ratings_count_1", "ratings_count_2", "ratings_count_3", "ratings_count_4", "ratings_count_5",
  "subject", "language", "edition_count",
].join(",");
const LIMIT = 8;
const PATTERNS = loadGenrePatterns();

// Strategy "priority": the highest-priority GENRE_PATTERNS entry that matches
// any subject (same priority order metadata-core uses for Audible ladders).
function genreByPriority(subjects) {
  const ls = (subjects ?? []).map((s) => s.toLowerCase());
  for (const [re, g] of PATTERNS) if (ls.some((s) => re.test(s))) return g;
  return null;
}
// Strategy "first-subject": walk subjects in Open Library's order, first hit wins.
function genreByFirstSubject(subjects) {
  for (const s of subjects ?? []) {
    const ls = s.toLowerCase();
    for (const [re, g] of PATTERNS) if (re.test(ls)) return g;
  }
  return null;
}

async function run(row, shape) {
  const url = shape === "A"
    ? `https://openlibrary.org/search.json?q=${encodeURIComponent(`${row.title} ${row.author}`)}&limit=${LIMIT}&fields=${FIELDS}`
    : `https://openlibrary.org/search.json?title=${encodeURIComponent(row.title)}&author=${encodeURIComponent(row.author)}&limit=${LIMIT}&fields=${FIELDS}`;
  const data = await getJson(url);
  const docs = data.docs ?? [];
  // Strict: title and author (Latin-script surname) both match.
  const rank = docs.slice(0, 3).findIndex((d) => titleMatches(d.title, row) && authorMatches(d.author_name, row));
  // Title-only: Open Library often files translated works under the author's
  // name in the original script (e.g. "吉本 ばなな"), which the strict matcher
  // can't see. Counted separately, with the script flagged, never merged.
  const rankTitle = docs.slice(0, 3).findIndex((d) => titleMatches(d.title, row));
  const dt = rankTitle >= 0 ? docs[rankTitle] : null;
  const d = rank >= 0 ? docs[rank] : null;
  const dist = d ? [1, 2, 3, 4, 5].map((n) => d[`ratings_count_${n}`]) : null;
  return {
    numFound: data.numFound ?? data.num_found ?? null,
    rank: rank >= 0 ? rank + 1 : null,
    rankTitleOnly: rankTitle >= 0 ? rankTitle + 1 : null,
    titleOnlyAuthor: dt?.author_name?.[0] ?? null,
    titleOnlyAuthorNonLatin: !!dt && !/[A-Za-z]/.test(dt.author_name?.[0] ?? ""),
    titleOnlyPages: dt?.number_of_pages_median ?? null,
    titleOnlyCover: !!dt?.cover_i,
    key: d?.key ?? null,
    olTitle: d?.title ?? docs[0]?.title ?? null,
    pages: d?.number_of_pages_median ?? null,
    cover: d?.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : null,
    isbn: d?.isbn?.[0] ?? null,
    ratingAvg: d?.ratings_average ?? null,
    ratingCount: d?.ratings_count ?? null,
    dist: dist && dist.some((v) => v != null) ? dist : null,
    year: d?.first_publish_year ?? null,
    subjects: d?.subject?.length ?? 0,
    genrePriority: d ? genreByPriority(d.subject) : null,
    genreFirst: d ? genreByFirstSubject(d.subject) : null,
    subjectSample: (d?.subject ?? []).slice(0, 8),
  };
}

const sample = loadSample();
const results = [];
for (const row of sample) {
  const out = { id: row.id, title: row.title, expected_genre: row.expected_genre };
  for (const shape of ["A", "B"]) {
    try { out[shape] = await run(row, shape); }
    catch (e) { out[shape] = { error: e.message }; }
  }
  results.push(out);
  console.error(`${row.id} A:${out.A.rank ?? "-"} B:${out.B.rank ?? "-"}  ${row.title}`);
}

const rows = results.map((r) => ({
  id: r.id,
  title: r.title.slice(0, 34),
  "A rank": r.A.rank ?? "miss",
  "B rank": r.B.rank ?? "miss",
  "B title-only": r.B.rank ? "" : r.B.rankTitleOnly ? `${r.B.rankTitleOnly} (${r.B.titleOnlyAuthor})` : "miss",
  pages: r.A.pages ?? r.B.pages ?? "",
  cover: (r.A.cover ?? r.B.cover) ? "y" : "",
  "rating (n)": (r.A.ratingAvg ?? r.B.ratingAvg) != null ? `${(r.A.ratingAvg ?? r.B.ratingAvg).toFixed(2)} (${r.A.ratingCount ?? r.B.ratingCount})` : "",
  "dist 1-5": (r.A.dist ?? r.B.dist) ? "y" : "",
  expected: r.expected_genre,
  "genre (priority)": r.A.genrePriority ?? r.B.genrePriority ?? "",
  "genre (first subj)": r.A.genreFirst ?? r.B.genreFirst ?? "",
}));
console.log(table(rows, Object.keys(rows[0])));

const n = results.length;
const summary = {};
for (const shape of ["A", "B"]) {
  const hits = results.filter((r) => r[shape].rank);
  summary[shape] = {
    top3: pct(hits.length, n),
    top3TitleOnly: pct(results.filter((r) => r[shape].rankTitleOnly).length, n),
    titleOnlyNonLatinAuthor: results.filter((r) => !r[shape].rank && r[shape].rankTitleOnly && r[shape].titleOnlyAuthorNonLatin).map((r) => r.id),
    rank1: pct(results.filter((r) => r[shape].rank === 1).length, n),
    pages: pct(hits.filter((r) => r[shape].pages).length, n),
    cover: pct(hits.filter((r) => r[shape].cover).length, n),
    ratings: pct(hits.filter((r) => r[shape].ratingAvg != null).length, n),
    ratings200: pct(hits.filter((r) => (r[shape].ratingCount ?? 0) >= 200).length, n),
    dist: pct(hits.filter((r) => r[shape].dist).length, n),
    medianRatingCount: (() => { const c = hits.map((r) => r[shape].ratingCount).filter((x) => x != null).sort((a, b) => a - b); return c.length ? c[Math.floor(c.length / 2)] : null; })(),
    ratingsUnder10: pct(hits.filter((r) => r[shape].ratingCount != null && r[shape].ratingCount < 10).length, n),
    genrePriority: pct(hits.filter((r) => r[shape].genrePriority === r.expected_genre).length, n),
    genreFirst: pct(hits.filter((r) => r[shape].genreFirst === r.expected_genre).length, n),
    genreAny: pct(hits.filter((r) => r[shape].genrePriority).length, n),
  };
}
// Best of A/B per title: what an implementation that tries B then A would see.
const best = results.map((r) => (r.B.rank ? r.B : r.A));
summary.bestOfAB = {
  top3: pct(best.filter((b) => b.rank).length, n),
  pages: pct(best.filter((b) => b.rank && b.pages).length, n),
  cover: pct(best.filter((b) => b.rank && b.cover).length, n),
  ratings: pct(best.filter((b) => b.rank && b.ratingAvg != null).length, n),
  dist: pct(best.filter((b) => b.rank && b.dist).length, n),
};
console.log("\nSummary (denominator = all 50 titles):");
console.log(JSON.stringify(summary, null, 2));
console.log("\nThresholds: top-3 >= 90%, pages >= 80%, cover >= 90%, ratings >= 50%");
console.error("saved", save("01-openlibrary-search.json", { ranAt: new Date().toISOString(), summary, results }));
