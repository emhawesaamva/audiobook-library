// R4-00 fallback for item 1 — Google Books search on the same 50 titles.
// Usage: node scripts/spike/01b-google-books.mjs
//
// Runs KEYLESS (D-08's fallback assumes an API key, Em task F-09; keyless use
// is rate-limited per IP but answers the same queries, which is enough to
// measure coverage on 50 titles). Query: intitle:<title> inauthor:<author>,
// English-language restriction, first 5 results. Same matching rules and the
// same GENRE_PATTERNS (applied to volumeInfo.categories) as item 1.
import { loadSample, getJson, titleMatches, authorMatches, loadGenrePatterns, pct, table, save } from "./common.mjs";

const PATTERNS = loadGenrePatterns();
const genreOf = (cats) => {
  const ls = (cats ?? []).map((c) => c.toLowerCase());
  for (const [re, g] of PATTERNS) if (ls.some((c) => re.test(c))) return g;
  return null;
};

const sample = loadSample();
const results = [];
for (const row of sample) {
  const q = `intitle:${row.title} inauthor:${row.author.split(" ").pop()}`;
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=5&langRestrict=en&printType=books`;
  let out = { id: row.id, title: row.title, expected_genre: row.expected_genre };
  try {
    const data = await getJson(url);
    const items = data.items ?? [];
    const rank = items.slice(0, 3).findIndex((i) => titleMatches(i.volumeInfo?.title, row) && authorMatches(i.volumeInfo?.authors ?? [], row));
    const v = rank >= 0 ? items[rank].volumeInfo : null;
    out = {
      ...out,
      totalItems: data.totalItems ?? 0,
      rank: rank >= 0 ? rank + 1 : null,
      pages: v?.pageCount || null,
      cover: !!v?.imageLinks?.thumbnail,
      ratingAvg: v?.averageRating ?? null,
      ratingCount: v?.ratingsCount ?? null,
      categories: v?.categories ?? [],
      genre: v ? genreOf(v.categories) : null,
      year: v?.publishedDate?.slice(0, 4) ?? null,
      isbn: (v?.industryIdentifiers ?? []).find((x) => x.type === "ISBN_13")?.identifier ?? null,
      seriesInfo: !!items[rank]?.volumeInfo?.seriesInfo,
    };
  } catch (e) {
    out.error = e.message;
  }
  results.push(out);
  console.error(`${row.id} ${out.rank ?? "miss"} ${row.title}${out.error ? ` (${out.error})` : ""}`);
}

const rows = results.map((r) => ({
  id: r.id, title: r.title.slice(0, 34), rank: r.rank ?? (r.error ? "error" : "miss"),
  pages: r.pages ?? "", cover: r.cover ? "y" : "",
  "rating (n)": r.ratingAvg != null ? `${r.ratingAvg} (${r.ratingCount})` : "",
  categories: (r.categories ?? []).join("; ").slice(0, 30), expected: r.expected_genre, genre: r.genre ?? "",
}));
console.log(table(rows, Object.keys(rows[0])));
const n = results.length;
const hits = results.filter((r) => r.rank);
const summary = {
  errors: results.filter((r) => r.error).length,
  top3: pct(hits.length, n),
  pages: pct(hits.filter((r) => r.pages).length, n),
  cover: pct(hits.filter((r) => r.cover).length, n),
  ratings: pct(hits.filter((r) => r.ratingAvg != null).length, n),
  genreExact: pct(hits.filter((r) => r.genre === r.expected_genre).length, n),
  genreAny: pct(hits.filter((r) => r.genre).length, n),
  seriesInfoPresent: pct(hits.filter((r) => r.seriesInfo).length, n),
};
console.log("\nSummary (denominator = all 50):\n" + JSON.stringify(summary, null, 2));
console.log("Thresholds: top-3 >= 90%, pages >= 80%, cover >= 90%, ratings >= 50%");
console.error("saved", save("01b-google-books.json", { ranAt: new Date().toISOString(), keyless: true, summary, results }));
