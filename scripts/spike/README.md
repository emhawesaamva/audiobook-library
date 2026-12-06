# R4-00 spike scripts (throwaway)

Measurements behind `docs/ebook-sources-spike.md`. Not app code; nothing imports these.
Every request uses `User-Agent: storylib-spike/0.1`, at most one per second per host, with
back-off on 429/503 (`common.mjs`). Sample: `docs/ebook-sources-sample.csv`.

| Script | Item | Hosts | Time |
|---|---|---|---|
| `01-openlibrary-search.mjs` | 1 Open Library search (two query shapes) | openlibrary.org | ~2 min |
| `01b-google-books.mjs` | 1 fallback (needs a key; see the doc) | googleapis.com | ~1 min |
| `01c-rating-scale.mjs` | 1 Audible vs Open Library rating scale | api.audible.com | ~1 min |
| `02-audible-series.mjs` | 2 series via Audible + page counts | api.audible.com, openlibrary.org | ~5 min |
| `02b-series-rescore.mjs` | 2 title cleaning, noise (reads 02's output) | openlibrary.org | <1 min |
| `02c-series-sequence.mjs` | 2 numbering by `sequence` (reads 02's output) | api.audible.com | <1 min |
| `03-overdrive-thunder.mjs [lib]` | 3 Thunder ebook formats | thunder.api.overdrive.com | ~2 min |
| `04-libby-deeplink.mjs [lib]` | 4 Libby ebook deep link (headless Chromium) | libbyapp.com | ~2 min |
| `06-supabase-email-brand.mjs <dir>` | 6 auth email templates — **local stack only** | 127.0.0.1 | ~5 min |

Run from the repo root, e.g. `node scripts/spike/01-openlibrary-search.mjs`. Each prints a
table and saves full results to `out/`. Don't run two scripts that hit the same host at once:
the rate limit is per process.
