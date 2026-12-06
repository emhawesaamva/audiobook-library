# R4-00 spike: ebook data sources

**Run:** 2026-12-06, against live services, from a developer machine.
**Plan:** `PLAN-ebooks-addition.md`, section R4-00 (items 1–8) and decision D-08.
**Sample:** `docs/ebook-sources-sample.csv`, 50 titles (25 standalone, 25 in series), first
published 1813–2025, including 10 that were first published in another language (Spanish,
Italian, Japanese, Hebrew, Swedish, Chinese) and 9 published 2023–2025. The `expected_genre`
column is my own label for each book. It is used only to score the genre mapping, and another
reviewer might label a few books differently.
**Scripts:** `scripts/spike/` (rerunnable; see the run commands in each section). Raw results
are in `scripts/spike/out/` (`*.json` is the full data, `*.txt` the printed tables).

**How the calls were made.** Every request sent `User-Agent: storylib-spike/0.1` (Libby, which
was loaded in a headless browser, got `Mozilla/5.0 (compatible; storylib-spike/0.1)`). Calls
were spaced at least 1.1 s apart per host, with exponential back-off on 429/503. No request
carried a name, email or account. Nothing was written to the production database or any
production dashboard, and `/api/mcp` was not called. Item 6 ran on a throwaway local Supabase
stack that was deleted afterwards.

**Code under test.** Items 2 and 1c call the app's own `searchBooks()` and `seriesVolumes()`
from `api/_lib/metadata-core.js`, unmodified. The script wraps the global `fetch` so those
functions send the spike's User-Agent and respect the rate limit. Item 1 reads `GENRE_PATTERNS`
straight out of `metadata-core.js` rather than a copy.

---

## Results at a glance

| Item | Threshold (R4-00) | Result | Verdict |
|---|---|---|---|
| 1 Open Library search: right work in the top 3 | ≥ 90% | 90% (45/50) structured query; 86% (43/50) free-text | **Pass** (structured query only) |
| 1 page count | ≥ 80% | 84% (42/50) | **Pass** |
| 1 cover | ≥ 90% | 86% (43/50); 88% (44/50) taking the better of the two query shapes | **Fail** |
| 1 ratings | ≥ 50% | 84% (42/50) | **Pass** |
| 1 `ratings_count_1…5` returned | — | Yes, for every work that has ratings (42/42) | Recorded |
| 1 fallback: Google Books | rerun the same tests | **Not tested.** The keyless daily quota was exhausted on the first request; an API key is needed (F-09) | Blocked on Em |
| 2 Series via Audible: right series and volume order | ≥ 80% | Right series 100% (25/25). Right relative order 100% (25/25). Right number shown: 80% (20/25) with today's `sort` index, **92% (23/25)** with Audible's `sequence` field | **Pass** |
| 2 page count per volume, from Open Library | ≥ 70% | 66% (167/253) as-is; **73% (184/253)** after removing audio-only title suffixes | **Pass only with title cleaning** |
| 3 OverDrive Thunder, ebook formats | owned/available/wait come back | 50/50 found and owned at `lapl`; 17 available, 33 waiting (33/33 with an estimate) | **Pass**; add `ebook-kobo` to the list |
| 4 Libby ebook deep link | opens ebook results | The segment is **`books`**, not `ebooks`. Libby silently drops `ebooks` and shows every format | **Pass with a correction** |
| 5 Libby exports | find `cover.format`; any CSV format signal | JSON: `"ebook"` per a third-party parser (not checked against a real export). CSV: no format column | **Partly confirmed** |
| 6 `{{ .Data.signup_brand }}` in auth emails | renders | 12/12 renders correct on the local stack (3 template forms × brand absent/present × confirmation/recovery) | **Pass (local only)** |
| 7 Open Library terms and rate limits | quote the source | 1 req/s unidentified, 3 req/s with User-Agent **and email**; "not intended … as a data backend for third-party services" | Recorded; constrains R4-02 |
| 8 Kindle guide | 20-book paste test | **Not tested** (needs an Amazon login). Steps for Em below | Owner task |

**What the plan's rules lead to:** item 1 missed the cover threshold, so D-08 says to switch
search to Google Books and rerun. That rerun needs a key Em has to create (F-09). Item 2 passes,
so series stay on Audible and Hardcover isn't needed. See "Decision" below.

---

## Item 1 — Open Library search

Run: `node scripts/spike/01-openlibrary-search.mjs` (≈ 2 min; prints `out/01.txt`).

Two query shapes, because the plan doesn't fix one:
- **A** `search.json?q=<title> <author>`: free text. This is what Add Book sends as the user
  types, and what `metadata-core.js` already sends in its Open Library fallback.
- **B** `search.json?title=<title>&author=<author>`: structured. This is what an auto-fill from a
  known title and author (import enrichment, Refresh metadata, MCP enrich) would send.

A hit means a result in the top 3 whose title matches the sample (folded, subtitle dropped,
known alternative titles such as *1984*) **and** whose author list contains the author's surname.

| Measure (of 50) | A free text | B structured | Better of A/B | Threshold |
|---|---|---|---|---|
| Right work in top 3 | 86% (43) | **90% (45)** | 92% (46) | ≥ 90% |
| Right work at rank 1 | 80% (40) | 88% (44) | — | — |
| Right title in top 3, any author spelling | 94% (47) | 96% (48) | — | — |
| Page count (`number_of_pages_median`) | 84% (42) | 84% (42) | 86% (43) | ≥ 80% |
| Cover (`cover_i`) | 84% (42) | 86% (43) | 88% (44) | **≥ 90% — fail** |
| Rating average present | 82% (41) | 84% (42) | 86% (43) | ≥ 50% |
| `ratings_count_1…5` present | 82% (41) | 84% (42) | 86% (43) | — |
| ≥ 200 ratings (the polarizing rule's minimum) | 32% (16) | 30% (15) | — | — |
| Median number of ratings | 124 | 120 | — | — |

**Every miss is a book first published in another language.** Open Library files a
translation under the original work. The English title then lands either on a thin duplicate
record with no pages, cover or ratings, or on the main record with the author's name in the
original script:

| ID | Book | What came back |
|---|---|---|
| S09 | Kitchen | Main work, rank 2, author `吉本 ばなな`, no page count on the hit |
| S14 | Convenience Store Woman | Rank 1, author `村田沙耶香` (followed by the translators' names) |
| R20 | Before the Coffee Gets Cold | Rank 1, author `川口俊和`, no pages, no ratings |
| R12 | The Girl with the Dragon Tattoo | Only "Man SOM Hatar Kvinnor [The Girl with the Dragon Tattoo] (Korean Edition)": no pages, no cover |
| S06 | One Hundred Years of Solitude | Structured query finds a one-edition duplicate (2 ratings, no pages, no cover); free text misses |
| R10, R14 | Shadow of the Wind, Three-Body Problem | Duplicate records with no pages and (R10) no cover |

A StoryLib user who picks one of the three Japanese results would get an author name in Japanese
script written into the book (`resultToBook` copies `author`). The ebook provider needs a rule
for this (see the R4-02 change below).

### 1b — Fallback: Google Books (not tested)

Run: `node scripts/spike/01b-google-books.mjs` (written and ready to run).

The keyless run got HTTP 429 on its first request and on every retry. Google's reply (saved in
`out/01b-google-books-429.log`, quoted from a direct request):

> "Quota exceeded for quota metric 'Queries' and limit 'Queries per day' of service
> 'books.googleapis.com' for consumer 'project_number:624717413613'." (`RESOURCE_EXHAUSTED`)

Keyless requests share one daily pool, so the fallback can't be measured without a key. **Em
task F-09** (create a Google Books API key) is needed before this item can close. After that,
pass the key to the script (it isn't wired in yet; add `&key=` to the URL) and rerun it on the
same sample.

### 1c — Are Open Library and Audible ratings on the same scale? (no)

Run: `node scripts/spike/01c-rating-scale.mjs`.

AudioLib's crowd thresholds were set against Audible averages. These are the lukewarm note below
3.8 (`BookCard.jsx:184`), the crowd pick at ≥ 4 (`App.jsx:535`), the "Crowd 4.5+" filter
(`App.jsx:698`, `PublicProfile.jsx:74`), and the agree/gem/contrarian cut-offs (`stats.js:65,
80, 96`). On the same titles:

| Measure | Open Library | Audible |
|---|---|---|
| Titles with an average | 43 | 47 |
| Mean difference, Audible − Open Library (40 titles with both) | | **+0.46★** |
| Average below 3.8 (would show "the crowd is lukewarm") | 14% (6/43) | 6% (3/47) |
| Average ≥ 4.5 (would pass "Crowd 4.5+") | **9% (4/43)** | **60% (28/47)** |
| Fewer than 10 ratings | 6 of 43 | — |
| Meets the polarizing rule (≥ 200 ratings and 1–2★ share ≥ 12%) | 1 of 16 eligible (*Atomic Habits*, 19.4%) | — |

Carried over unchanged, StoryLib's "Crowd 4.5+" filter would be nearly empty, the lukewarm note
would fire more than twice as often, and averages built on one rating ("Orbital 3.00 (1)", "The
Name of the Rose 4.00 (1)") would be shown as the crowd's view.

---

## Item 2 — Series via Audible, page counts from Open Library

Runs: `node scripts/spike/02-audible-series.mjs` (≈ 5 min); then
`node scripts/spike/02b-series-rescore.mjs` (title cleaning and noise, Open Library only) and
`node scripts/spike/02c-series-sequence.mjs` (reads Audible's `sequence`).

| Measure (25 series titles) | Result |
|---|---|
| Book found on Audible (title + author match) | 100% (25/25) |
| Series named correctly | 100% (25/25) |
| Book appears in the series' volume list | 100% (25/25) |
| Main volumes in the right relative order (read by hand, all 25 lists) | 100% (25/25) |
| Book shows the right number, using today's `relationship.sort` | 80% (20/25) |
| Book shows the right number, using `relationship.sequence` | **92% (23/25)** |
| Lists containing something that isn't a numbered volume (read by hand) | **13/25** |
| Volumes whose Audible title carries an audio-only suffix | 8% (21/253), in 9 of the 25 series |
| Volumes with a page count from Open Library, titles as Audible gives them | 66% (167/253) |
| … after removing the trailing parenthetical and ", Book N" suffix | **73% (184/253)** |
| … excluding box sets and collections (regex-detected) | 76% (184/241) |

Findings that affect the ebook path:

- **The numbers shown come from a sort index, not the book's number.** `seriesVolumes()` sets
  `position` from `relationship.sort`. A prequel or companion therefore pushes every later volume
  up: *The Fellowship of the Ring* shows as #3 (after *The Silmarillion* and *The Hobbit*), and
  *Murder on the Orient Express* as #11 rather than Poirot #10. Every relationship also carries
  `sequence` (Fellowship `"1"`, Hobbit `"0.5"`, Silmarillion `"0"`), and that field gets the
  number right for 23/25. The two misses (R01, R20) matched a box set whose sequence is a range
  (`"1-8"`, `"1-3"`). AudioLib shows the `sort` numbers today too (a pre-existing issue; this
  spike doesn't propose changing AudioLib).
- **Volumes that aren't volumes.** The lists include box sets ("Anne Of Green Gables -Complete
  8-Book Box Set", "Before the Coffee Gets Cold: A Toshikazu Kawaguchi Book Set"), audio-only
  products ("The Dune Audio Collection", "Prince Caspian - CFX"), companion books, other series
  (Percy Jackson's list continues into *Heroes of Olympus* and *Demigods and Magicians*),
  duplicates (*Prelude to Foundation* twice) and an unreleased placeholder ("Untitled Thursday
  Murder Club…"). The affected lists are R01–R06, R08, R11 and R20–R24. "Add entire series" on
  StoryLib would add all of them as Want to Read.
- **Audio-only titles.** "Harry Potter and the Prisoner of Azkaban (Narrated by Stephen Fry)",
  "Catching Fire (Hunger Games, Book Two)", "My Brilliant Friend: The Neapolitan Novels, Book 1".
  Open Library can't match these (0/7 Harry Potter volumes got pages), and they would be saved
  into StoryLib libraries word for word, breaking the R6-07 leak check on real data. Stripping
  the trailing parenthetical and the ", Book N" suffix recovered 17 of the 18 retried volumes.
- **Translated series stay weak** even after cleaning: Shadow of the Wind 1/5, Millennium 1/9,
  Three-Body 1/4, Neapolitan 1/4, Before the Coffee 0/7 (same cause as item 1).
- **Series size vs time budget.** The longest lists were 46 (Poirot) and 42 (Reacher) volumes.
  At Open Library's 1 req/s (3 req/s identified), one page-count lookup per volume can't finish
  a 46-volume series inside `/api/metadata`'s 30 s `maxDuration`.

---

## Item 3 — OverDrive Thunder ebook formats

Run: `node scripts/spike/03-overdrive-thunder.mjs lapl` (≈ 2 min).

**Format ids actually returned** (no format filter; 4 queries, counts of items carrying each):

| Item type | Format ids |
|---|---|
| `ebook` | `ebook-overdrive` (65), `ebook-epub-adobe` (60), `ebook-kobo` (52), `ebook-kindle` (51), `ebook-epub-open` (6), `ebook-pdf-adobe` (2) |
| `audiobook` | `audiobook-overdrive` (31), `audiobook-mp3` (31) |

An unknown format id gets **HTTP 400** (`format=ebook-not-a-format`). A wrong or retired id in
the list therefore fails every lookup rather than being ignored.

**Availability with the plan's list** (`ebook-overdrive,ebook-epub-adobe,ebook-kindle,ebook-epub-open,ebook-pdf-adobe`,
`language=en`, the same title matcher as `libbyAvailability()`):

| Measure (50 titles, LAPL) | Result |
|---|---|
| Matched an item, type `ebook` | 100% (50/50); no non-ebook matches |
| Owned | 100% (50/50) |
| Available now | 17 |
| Waiting | 33, all with `estimatedWaitDays` (1–116 days) |
| Same titles, audiobook formats (control) | owned 47/50 |

Not tested: libraries other than LAPL, and whether any item carries only `ebook-kobo` (every Kobo
item seen also had `ebook-overdrive`). Add `ebook-kobo` anyway: it is a real ebook format id at
this library, and leaving it out could hide a Kobo-only title.

---

## Item 4 — Libby ebook deep link

Run: `node scripts/spike/04-libby-deeplink.mjs lapl` (headless Chromium via the existing
Playwright devDependency; screenshots in `out/libby-*.png`).

Query "Project Hail Mary Andy Weir", LAPL, `language-en`:

| Segment tried | Final URL after Libby loads | Results |
|---|---|---|
| `scope-auto/audiobooks/` (AudioLib today) | kept | 6 titles, filter chip "audiobooks"; 6 audiobooks, 0 books |
| `scope-auto/ebooks/` (plan's guess) | **segment dropped** | 20 titles, unfiltered (14 books + 6 audiobooks) |
| `scope-auto/ebook/` | segment dropped | same 20, unfiltered |
| `…/format-ebook-overdrive/` | segment dropped | same 20, unfiltered |
| **`scope-auto/books/`** | **kept** | **14 titles, filter chip "books"; 14 books, 0 audiobooks** |
| `scope-auto/magazines/` (control) | kept | magazine filter (no matches) |

So the ebook URL is
`https://libbyapp.com/search/<key>/search/scope-auto/books/query-<q>/language-en/page-1`.
Not confirmed: how the native Libby apps handle the link (only libbyapp.com in a desktop browser
was tested).

---

## Item 5 — Libby exports

No real export file was available, and none was made up. Evidence, by source:

| Question | Evidence | Status |
|---|---|---|
| Export options Libby documents | Libby Help, *Exporting your timeline* (help.libbyapp.com/en-us/6207.htm, "Last updated: September 03 2026"): "To see your timeline on a web page, select **Table**." / "To save your timeline to your device, select **Spreadsheet**." No JSON/Data option is listed. | Confirmed (Libby's own page) |
| JSON timeline `cover.format` value for ebooks | Third-party parser `KevinNavarreteParra/recbook`, `internal/sources/libby/libby.go`: `Format string \`json:"format"\` // "audiobook", "ebook"` (file header says "as of November 2026"). Two other public pages say the JSON export exists (`libbytimeline-all-loans.json`) but don't show its fields. AudioLib's parser already assumes `"audiobook"` (`csv.js:143`). | **`"ebook"` per one third-party source; not verified against a real file** |
| CSV ("Spreadsheet") columns | Third-party parser `drmowinckels/storywell`, `src/storywell/sources/libby.py`: "`Cover, Title, Author, Publisher, ISBN, Timestamp, Activity, Details, Library`". AudioLib's own comment (`csv.js:75`) says the same, "verified against real exports". | Confirmed by two sources: **no format column** |
| Whether `Details` carries a format | No sample seen | Not tested |
| Another source with a format column | storywell also parses OverDrive's website **History** export, which has a `Type` column (`"ebook"` / `"audiobook"` in its tests) | Lead only; not tested |

Also from the recbook header (unverified): "Every entry seen so far is 'Borrowed'. The timeline
records no returns, renewals or holds." If true, AudioLib's Libby JSON import never sees holds or
returns. That is pre-existing and outside this plan, but worth checking with a real export.

What this means for StoryLib: the import guide sends users to **Spreadsheet** (CSV), which can't
tell ebooks from audiobooks. A StoryLib Libby import done the documented way will therefore bring
in borrowed audiobooks too. R4-03's JSON-only filter doesn't cover that path.

---

## Item 6 — Supabase auth email templates (local stack)

Run: `node scripts/spike/06-supabase-email-brand.mjs <workdir>`, where `<workdir>` is a copy of
`supabase/` with three changes. The repo's `supabase/config.toml` was **not** edited. The
changes, in the copy only:
`project_id = "storylib-email-spike"`, `[auth.email] enable_confirmations = true`,
`[db.seed] enabled = false`, plus

```toml
[auth.email.template.confirmation]
subject = "Confirm signup"
content_path = "./supabase/templates/confirmation.html"

[auth.email.template.recovery]
subject = "Reset password"
content_path = "./supabase/templates/recovery.html"
```

Supabase CLI 2.111.0, Docker, mail read from the local Mailpit API. For each template form, the
script signed up one user without `signup_brand` and one with `data: { signup_brand: "storylib" }`,
then requested a password reset for each:

| Template form | Brand absent: confirmation / recovery | `storylib`: confirmation / recovery |
|---|---|---|
| `{{ if eq .Data.signup_brand "storylib" }}…{{ else }}…{{ end }}` | AUDIOLIB / AUDIOLIB | STORYLIB / STORYLIB |
| `{{ if eq (index .Data "signup_brand") "storylib" }}…` | AUDIOLIB / AUDIOLIB | STORYLIB / STORYLIB |
| `{{ if .Data.signup_brand }}…` | AUDIOLIB / AUDIOLIB | STORYLIB / STORYLIB |

`raw=[{{ .Data.signup_brand }}]` rendered `raw=[]` when absent; no template errored. All 12
renders were right.

Caveats:
1. **Hosted Supabase was not tested** (the spike may not touch production dashboards). Its
   mailer could differ from the local stack's.
2. **The brand is fixed at sign-up.** `signup_brand` lives in user metadata. A password reset
   requested on storylib.io by an account first created on AudioLib, or by any Google sign-up
   (OAuth never sends `signup_brand`), gets the AudioLib-branded email, even though its link goes
   to storylib.io (`redirectTo: window.location.origin`, `Login.jsx:49`).
3. **AudioLib's emails stay identical only if the `else` branch is a byte copy of today's hosted
   templates.** Those live in the Supabase dashboard, not in the repo (`config.toml` has no
   custom templates), so F-06 must start by exporting them.

---

## Item 7 — Open Library terms and rate limits

Sources: openlibrary.org/developers/api (page shows "Last edited … November 25, 2026"),
openlibrary.org/dev/docs/api/covers (August 13, 2024), openlibrary.org/developers/licensing
(June 27, 2021).

- Rate limits (API page, "Rate Limits"): default requests get "1 request per second"; identified
  requests get "3 requests per second". Identified means a `User-Agent` with the application name
  **and a contact email or phone** (the page's example: `MyLibraryApp (contact@example.org)`), so
  that they "may contact you when we notice high request volume". "Violations may result in
  aggressive rate limiting or blocking."
- Intended use (API page, "Usage Guidelines"): "These APIs are **not** intended to serve as a bulk
  data backend or high-traffic commercial infrastructure." / "Due to limited resources, they are
  not intended to serve as a data backend for third-party services." Under "Please Do": "Cache
  responses whenever possible". Under "Please Do Not": "Use Open Library as a backend for
  high-traffic commercial services".
- Bulk (API page, "Bulk Access"): "Please **do not** use our APIs to bulk download metadata". Monthly
  data dumps are offered instead.
- Covers (covers page): covers fetched by cover ID or OLID are not rate-limited; ISBN/OCLC/LCCN
  lookups are, at "100 requests/IP … every 5 minutes", answered with 403 over the limit. "The
  covers API is intended for displaying covers on public facing websites". The page asks for a
  courtesy link back to Open Library.
- Licence (licensing page): "The Internet Archive does not assert any new copyright or other
  proprietary rights over any of the material". No licence is stated for cover images.

What this means for StoryLib:
1. **The User-Agent needs a contact address** to get 3 req/s. R4-00 says "a descriptive
   `User-Agent` without personal details", so use a role address Em controls (for example a
   StoryLib contact alias), never a personal one. Em decides which.
2. **Covers by ID are fine.** `metadata-core.js` already builds `covers.openlibrary.org/b/id/<cover_i>-L.jpg`,
   which isn't rate-limited. Never build cover URLs from ISBN.
3. **The client paces work faster than Open Library allows.** Refresh metadata waits 180 ms per
   book (`Settings.jsx:95`), about 5 req/s, and import enrichment loops with no wait at all
   (`importBooks.js:130`). Every request goes out from Vercel's IPs, and per-instance rate
   limiting can't coordinate across function instances. The ebook path needs ≥ 1 s per book on
   the client (or ≥ 0.34 s once identified), plus the existing 1 h edge cache.
4. **"Not a data backend for third-party services".** StoryLib is a small free app, but it does
   earn affiliate fees. Em should decide whether to register the use case (the API page links a
   form) before launch.

---

## Item 8 — Kindle guide (not tested: needs an Amazon login)

Steps for Em, on a desktop browser, signed in to amazon.com:

1. Open **Account & Lists → Manage Your Content and Devices**, tab **Content**, filter
   **Books**. At the time of writing the URL is expected to be
   `https://www.amazon.com/hz/mycd/digital-console/contentlist/booksAll/dateDsc/`. Record the
   actual URL you land on; it is unverified.
2. Set the page to show as many titles as it allows, and note the maximum (it paginates).
3. Select the visible list (drag across it, or Cmd-A inside the list area) and copy it.
4. On a local or preview StoryLib, or on AudioLib, since the paste importer is the same code,
   open **Settings → Import & export → Paste a list**, paste, and press **Identify books**.
5. Record, for a 20-book page: how many of the 20 were identified with the right title (pass
   ≥ 18), how many extra non-books appeared (samples, "Kindle Unlimited", "Prime Reading"
   badges, dates), and the number of characters you pasted.
6. Check what the copied text contains for borrowed **Kindle Unlimited / Prime Reading** titles
   and **samples**, so the StoryLib guide can say whether to untick them.

Two limits to note for the guide:
- `identifyBookList` cuts the paste at **10,000 characters** (`ai.js:129`, `text.slice(0, 10000)`)
  and asks for at most 4,000 output tokens. A copied Kindle page with dates and buttons runs to
  roughly 100+ characters per book, so the guide should tell people to paste **one page at a
  time**. This is an estimate; step 5 measures it.
- The importer can't tell a KU borrow from a purchase. Imported books default to Want to Read
  (`PasteImport.jsx:46`).

---

## What R4 feeds into

**Genre from Open Library subjects, reusing `GENRE_PATTERNS`.** The same patterns, applied to the
`subject` list of the matched work:

| Strategy | Exact match with `expected_genre` (of 50) | Any genre assigned |
|---|---|---|
| Highest-priority pattern matching any subject (metadata-core's order) | 38% (19) | 76–78% |
| First subject (Open Library's order) that matches any pattern | 32% (16) | — |

Typical errors: classics become Romance or Science Fiction (*Pride and Prejudice* → Romance,
*1984* → Science Fiction); Fantasy becomes Science Fiction (the umbrella subject "science fiction
& fantasy" hits the first pattern); "Literary Fiction" is never assigned (Open Library writes
"Fiction, literary", which loses to higher-priority patterns); *Educated* → Children. Reusing
`GENRE_PATTERNS` unchanged is not good enough to auto-fill genre on StoryLib. I didn't tune a
better mapping on this sample, because a mapping tuned on its own test set would look better
than it is (see the proposed R4-02 wording).

**Page-count coverage:** 84% of standalone/first-volume searches (42/50); 73% of series volumes
after title cleaning (184/253). Translated works are the gap (≤ 1 in 4).

**Rating coverage:** 84% of works have a rating, median 120 ratings, 6 of 43 with fewer than 10.
`ratings_count_1…5` come back wherever ratings do, so the polarizing rule (P-56) can be computed,
but only 16 of 43 rated works reach its 200-rating minimum, and 1 qualifies.

---

## Decision under the plan's rules

1. **Search (item 1): the cover threshold failed (86–88% vs 90%).** D-08 says to switch search
   to Google Books and rerun on the same sample. The rerun is blocked on a key (F-09). Until Em
   creates it, **D-08's search source is undecided.** Once the key exists, rerun
   `01b-google-books.mjs`:
   - Google Books passes every item-1 threshold: use it for search as D-08 says.
   - Google Books also fails cover: take the better source per field (it covers one source's
     gaps with the other), and record the per-field numbers.
2. **Series (item 2): passes.** Keep Audible's series graph (D-08), with the three changes below
   (use `sequence`, drop non-volumes, clean titles). Hardcover isn't needed. Had it been, it
   needs an API token, and Part F has no task for one.
3. **Formats, links, emails (items 3, 4, 6): pass**, with the corrections below.
4. **Libby import (item 5) and Kindle guide (item 8)** stay open: one needs a real Libby export,
   the other Em's Amazon login.

---

## Plan sections that must change

Quoted IDs are from `PLAN-ebooks-addition.md`. The proposed wording is for Em to accept or edit.

| Section | Change | Proposed wording |
|---|---|---|
| **R4-00 item 3** | Format list | "…the ebook `format=` list `ebook-overdrive,ebook-epub-adobe,ebook-kindle,ebook-kobo,ebook-epub-open,ebook-pdf-adobe` (measured 2026-12-06 at `lapl`; an unknown id returns HTTP 400, so a unit test pins the list)…" |
| **R4-00 item 4, P-50** | Segment | "…the search URL segment for ebooks is `books` (`/scope-auto/books/`), measured 2026-12-06; `ebooks` is silently ignored by Libby." P-50 StoryLib cell: "`/scope-auto/books/`". |
| **D-08** | Search source pending | Add: "Spike 2026-12-06: Open Library passed top-3 (90%, structured query), pages (84%) and ratings (84%) but failed cover (86–88%); the Google Books rerun needs F-09. Search source is decided when that rerun is recorded." |
| **D-08, R4-02** | Series numbering | "Ebook series volumes take `position` from the Audible relationship's `sequence` (a number; ranges such as `1-8` mark a box set and are dropped), not `sort`. The audiobook path is unchanged." |
| **R4-02** | Non-volumes | "Ebook series lists drop entries whose `sequence` is missing or a range, and entries whose title matches box set / collection / audio collection / dramatisation patterns; duplicates by cleaned title keep the first." Note: that the unreleased placeholder ("Untitled…") is dropped by a missing `sequence` wasn't checked; add a title rule if needed. |
| **R4-02** | Title cleaning | "Ebook titles drawn from Audible strip a trailing parenthetical and a trailing `: <series>, Book N` before display, storage and the Open Library lookup (`cleanAudibleTitle` in `scripts/spike/02b-series-rescore.mjs`; recovered 17 of 18 volumes)." |
| **R4-02** | Translations | "When the matched work's first author has no Latin letters, use the author the user typed (search) or the Audible author (series); never write a non-Latin author name over a Latin one." |
| **R4-02** | Time budget | "Per-volume page lookups for a series run at ≤ 3 req/s (identified) and stop at 20 s; volumes not reached return `page_count: null`. The client fills them later (Refresh metadata)." |
| **R4-02** | Volume identity | "Ebook volumes carry `id` = the Audible product ASIN, used only as a list key (`BookForm.jsx` keys and checks volumes by `asin`), and `asin: null` in the saved row, because an Audible ASIN identifies the audiobook, not the ebook." |
| **R4-00 item 7** | User-Agent | "…set a `User-Agent` naming StoryLib and a role contact address Em chooses (Open Library grants 3 req/s only to identified requests); never a personal address." |
| **P-84, R4-03** | Pace | "On the ebook config, Refresh metadata and import enrichment wait ≥ 1 s between Open Library lookups (≥ 0.34 s once identified)." |
| **P-56 + new row** | Rating scale | "Ebook public rating is stored only when ≥ 10 ratings (`goodreads_rating` null otherwise). Crowd thresholds become per-kind config (`config.crowd`): the ebook values are calibrated from the measured +0.46★ offset (spike 1c) and re-checked on a held-out sample. That covers lukewarm (< 3.8 audiobook), crowd pick (≥ 4), Crowd filter (4.5+, and its label), agree (±0.5), gems (≥ +1) and contrarian (≥ 0.5)." |
| **R4-02 genre** | Mapping | "Genre for ebooks uses an ebook subject mapping, validated on a second 50-title sample (not `docs/ebook-sources-sample.csv`) at ≥ 70% exact. Until then StoryLib leaves genre unset on auto-fill, as AudioLib does when Audible has none." |
| **P-79, P-80, R4-03** | Libby CSV | StoryLib's Libby guide: "Libby's spreadsheet doesn't say which loans were ebooks, so audiobooks you borrowed come in too — untick them in the preview." This needs the CSV path to go through a preview for ebook libraries (it imports directly today). JSON filtering by `cover.format === "ebook"` stays, marked unverified until a real export is checked. |
| **D-14, DIFF-12, F-06** | Email caveats | DIFF-12 StoryLib cell: "Google consent screen names AudioLib; password-reset and email-change emails follow the brand the account signed up on." F-06 step 0: "Export today's hosted AudioLib templates into `supabase/templates/audiolib/`; the `else` branch must equal them byte for byte (test renders the absent-brand case and compares)." |
| **D-11, R6-03** | Kindle guide | Add: "Paste one page of Manage Your Content and Devices at a time (the importer reads the first 10,000 characters)." Guide URL and steps come from Em's item-8 run. |
| **Part F** | Hardcover | Add only if series ever falls back: "F-10 Create a Hardcover API token and add it to Vercel env (`HARDCOVER_TOKEN`)." |

---

## Verdict

**Not yet, but close.** StoryLib's add-book search and auto-fill can't yet be shown to match
AudioLib's. For English-language originals, Open Library does about as well as the plan hoped:
the structured title-and-author query finds the right work in the top 3 for 90% of the sample,
with page counts for 84% and ratings for 84%. Audible's series graph names the right series every
time, and gets the book's number right 92% of the time once it reads `sequence`. OverDrive and
Libby availability and deep links work for ebooks with small corrections.

Three gaps keep it from parity today:
1. **Covers** fall short of the threshold (86–88%), and the plan's fallback can't be measured
   until Em creates a Google Books key.
2. **Translated books** are where every search miss happened. They come back with original-script
   authors or empty duplicate records, and their series volumes rarely get page counts.
3. **Auto-fill doesn't carry over unchanged.** Crowd ratings run 0.46★ lower and much thinner, so
   AudioLib's crowd thresholds would mislabel StoryLib books. Genre mapping is right only 38% of
   the time. Audible's series lists need cleaning (sort-index numbers, box sets, "(Narrated by …)"
   titles) before they belong in an ebook library.

All of these are fixable inside R4 with the wording above. The F-09 rerun of item 1, and Em's
item-8 Kindle paste test, decide whether search parity is reached.
