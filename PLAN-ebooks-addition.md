# Adding ebooks: StoryLib at parity with AudioLib

**Status:** final plan, self-reviewed 2026-12-06, then revised the same day with
the R4 spike results (`docs/ebook-sources-spike.md`) and an independent review
(`docs/plan-review-2026-12.md`). Every finding from both is applied; see Part G,
pass 6. Reviewed again 2026-12-07 against Wiegers' *Checklist for Requirements
Specification Reviews*; corrections applied, see Part G, pass 8. Em decided
the ebook catalogue the same day: Google Books alone, if it meets the targets
(D-08; Part G, pass 9).
**Audience:** an AI coding agent carrying it out release by release, and Em, who
owns the tasks that need dashboard access (Part F).

**How to read it**
- **Part A** — the goal, in Em's words, and the rules that never bend
- **Part B** — decisions (each one final, with its reason)
- **Part C** — the parity matrix: every screen, display, function, option and
  mechanism, and what it does in AudioLib vs StoryLib
- **Part D** — architecture
- **Part E** — releases R0–R9: requirements, acceptance criteria, verification,
  rollback
- **Part F** — owner tasks (Em)
- **Part G** — how "done" is measured, and the audit log

The earlier full-core-extraction plan and its review are in git history at
`f26b291`. This plan replaces them and the "lighter" revision.

---

# Part A — Goal and invariants

## A.1 What Em asked for

> "Our ebook functionality will match that of audiobooks … There must be no change
> or degradation to the audiobook application. I expect the two formats to be
> nearly identical in appearance and functionality, except that the ebook
> interface will use blue instead of orange. … phases and releases that can move
> forward and go into production while the audiobook system remains live and 100%
> functional."

Restated as five expectations the plan is audited against (Part G):

| ID | Expectation |
|---|---|
| **E1** | Every audiobook feature has a working ebook counterpart, except details that only make sense for one format |
| **E2** | AudioLib does not change and does not degrade, in any release |
| **E3** | StoryLib looks and behaves nearly identically to AudioLib |
| **E4** | StoryLib uses blue where AudioLib uses orange (amber) |
| **E5** | Work ships in releases that each go to production while AudioLib stays live and fully working |

## A.2 Invariants (hold in every release)

**INV-1 — AudioLib is unchanged.** "Unchanged" means, for every page reachable on
audiolib.io (signed out, signed in, `/share/*`), and for `audiolib.io/api/*`:
- (a) the visible text of every page is identical to the R0 baseline;
- (b) screenshots are identical to the R0 baseline within the per-shot tolerance
  set in R0 (default 0 pixels);
- (c) every existing automated test passes without edits beyond import paths,
  added arguments that pass the audiobook config, and e2e copy assertions that
  read their expected text from the audiobook strings file (the expected values
  themselves do not change);
- (d) the outbound URLs `/api/metadata` builds for an audiobook request are
  byte-identical;
- (e) the MCP server at `audiolib.io/api/mcp` returns byte-identical
  `initialize`, `tools/list` and `prompts/list` responses and byte-identical
  server instructions;
- (f) the set of columns any audiobook write path can write is identical
  (TEST-09);
- (g) existing database rows keep every value they had. Schema changes are
  additive only, except the two constraint replacements in A.3-1;
- (h) auth emails (confirmation, password reset, email change, magic link,
  invite) for an account with no `signup_brand` render byte-identical to
  today's hosted templates, exported in R0-08;
- (i) every path on audiolib.io returns the same HTTP status it returned in the
  R0-01 route baseline (unknown paths stay 404).

The only permitted exceptions are listed in **A.3** and nowhere else.

**INV-2 — Every release is deployable on its own** with the full suite green, and
can be rolled back by reverting its PR. Migrations are additive and are never
reverted; their code can be.

**INV-3 — StoryLib is invisible in production until R8.** Before R8 no
production custom domain serves it; it is reachable only with `?app=storylib` on
localhost and on `*.vercel.app` deployment URLs, which are linked from nowhere.
Those deployments use the production database, so manual testing there uses a
dedicated test account, never a real user's, and its ebook libraries are deleted
after each release by whoever ran the manual tests (the agent, or Em for F-07
and F-12), with the deletion noted in that release's PR.

**INV-4 — One codebase, one database, one Vercel project.** No second repo,
project or database, including as a fallback (see memory: one host, many
domains).

**INV-5 — The MCP server's authorization boundary does not widen.**
`api/_lib/mcp-scope.js` keeps its table allowlist and `profile_id` pinning; a
token still reaches exactly one library.

## A.3 Permitted AudioLib-side differences (the complete list)

None of these is visible to an AudioLib user who is not an admin; item 5 is
visible to admins only.

1. New columns and constraints (R5). Existing rows are untouched. Two existing
   constraints are replaced: the library name constraint
   `unique (account_id, name)` becomes `unique (account_id, kind, name)`
   (every existing row is already unique under the new key, and an AudioLib
   user still gets today's "A library with that name exists" message for a
   duplicate among their audiobook libraries); and the goal-type check on
   `reading_goals` widens from `('books','hours')` to
   `('books','hours','pages')`, which every existing row still satisfies.
2. The HTML entry file is renamed and served through a host rewrite (R8). The
   HTML served on audiolib.io stays byte-identical apart from asset hashes (the
   brand meta tag goes only in StoryLib's entry).
3. `robots.txt`, `sitemap.xml`, `favicon.svg`, `favicon.ico`,
   `apple-touch-icon.png` and `icon-512.png` move to `public/hosts/audiolib/`
   and are served through rewrites (R8), because Vercel serves real files before
   rewrites. The bytes served at those audiolib.io URLs stay identical.
4. Write requests carry the new data: `createProfile` sends `kind`; the
   metadata client may send `kind=audiobook` (R4/R5). No visible effect.
5. Admin's user list is account-level, and accounts are shared, so it includes
   accounts first created on StoryLib. Admin's book and library counts and
   feedback list are filtered to the brand's kind, so every existing figure is
   unchanged. Admin is visible only to admins. Admin's settings (sign-ups,
   affiliate tag, default model, AI-credit banner) are global rows shared by
   both apps, and deleting a user deletes the whole account; AudioLib's Admin
   copy for both stays as it is, and StoryLib's copy says so (P-96).

---

# Part B — Decisions

Each decision is final for this plan. "Verify in R4 spike" means the agent must
confirm a fact against the live service and record the result; each has a
fallback written in already. One choice is waiting on data, not on a decision:
D-08's search source, which the Google Books rerun settles (F-09) by the rule
written into D-08.

| ID | Decision | Reason |
|---|---|---|
| **D-01** | StoryLib lives at **storylib.io**, served by the same Vercel project. The web address picks the brand. | Chosen architecture (one host, many domains) |
| **D-02** | Each library (`profiles` row) has a **kind**: `audiobook` or `ebook`. audiolib.io shows only audiobook libraries; storylib.io only ebook libraries. One account works on both. | Kind belongs to the library; the domain is the product |
| **D-03** | The blue palette is Tailwind's blue scale mapped onto the existing `accent-*` tokens (50 `#eff6ff`, 100 `#dbeafe`, 200 `#bfdbfe`, 300 `#93c5fd`, 400 `#60a5fa`, 500 `#3b82f6`, 600 `#2563eb`, 700 `#1d4ed8`). Text on `accent-500` stays `zinc-900` (contrast 4.8:1, passes WCAG AA) | Same token structure → same look; only the hue moves |
| **D-04** | AudioLib's secondary "info" hue (Tailwind **sky**: Reading chip, Libby wait chip, "LIBBY ↗" button, landing Libby tile) becomes a token, every shade in use. AudioLib keeps sky; StoryLib uses the same shade numbers from Tailwind's **cyan** scale. Measured CIEDE2000 distance (100 / 700 shades): sky vs blue is 4 / 14, too close; teal vs emerald is 4 / 9, too close; **cyan** is ≥ 9.9 / ≥ 20 against blue, emerald, violet, zinc and red, the best of the cool hues. | Sky next to a blue accent makes the REC and NOW chips nearly the same colour, which would degrade StoryLib |
| **D-05** | The audiobook store link (**Audible**) has a counterpart: **Kindle**, an Amazon search limited to Kindle Store (`https://www.amazon.com/s?k=<q>&i=digital-text`), with the same affiliate tag. | Same affiliate account; Kindle is the ebook store |
| **D-06** | The Audible upsell modal has a counterpart: a **Kindle** modal that links the book on Kindle and mentions the Kindle Unlimited free trial **without claiming the book is in Kindle Unlimited**. Subscriber opt-out: "I'm a Kindle Unlimited subscriber" (`prefs.kindle_unlimited_subscriber`), throttled with its own `localStorage` key `kindle_promo_day`. | Audible credits buy any title; KU covers only part of the catalogue, so the Audible wording would be false for ebooks |
| **D-07** | The Libby "absent" badge reads **"Kindle only"** on StoryLib (AudioLib: "Audible only"). | Same meaning: the library doesn't lend it, buy it |
| **D-08** | **Em's decision, 2026-12-07: the ebook catalogue is Google Books alone** (Books API with a key, F-09): search, title, author, cover, year, ISBN, page count, categories → genre, `averageRating`/`ratingsCount`. **Series** come from Audible's series graph matched by title and author (no catalogue has Audible's series data), then each volume gets its page count and cover from Google Books. "Alone" holds if the R4-00 rerun of Google Books on the same 50-title sample meets **every** target: right work in the top 3 ≥ 90%, page count ≥ 80%, cover ≥ 90%, ratings ≥ 50%, and series-volume page counts ≥ 70%. For each target it misses, Open Library is added **for that field only**, to fill Google Books' gaps; the per-field numbers are recorded and Em is told which fields needed it. If Google Books misses the top-3 search target itself, the agent stops and asks Em. **Spike 2026-12-06** (Open Library, for reference): top-3 90%, pages 84%, ratings 84%, covers 86–88% (failed). Series via Audible passed (series 100%, book number 92% from `sequence`). Ebook series volumes take `position` from the Audible relationship's `sequence`, not `sort`; the audiobook path is unchanged. Catalogue ratings and Audible ratings are on different scales (Open Library averaged 0.46★ below Audible; Google Books' offset is measured in the rerun), so the absolute crowd thresholds are per kind (P-113). | One keyed API built for apps, rather than a free service whose terms say it is "not intended to serve as a data backend for third-party services"; Google Books also fills the cover gap that failed Open Library |
| **D-09** | Ebooks have a **page count** (`books.page_count`) where audiobooks have a length in minutes. It drives the card, sort, stats, goals and series panels. Goal type `pages`. | Pages are the ebook measure of length |
| **D-10** | **Narrator** has no ebook counterpart. On StoryLib it is not shown, searched, edited, exported or tallied, and the "Top narrators" panel is omitted. | Narrator is audiobook-only (permitted by E1) |
| **D-11** | The Audible import (Audible Library Extractor CSV/JSON) has no ebook counterpart. StoryLib accepts Goodreads, StoryGraph, Libby, any CSV via AI mapping, and paste. An Audible file uploaded on StoryLib is refused, nothing is imported, and the import dialog shows: "This looks like an Audible library export. StoryLib holds ebooks — import audiobooks into AudioLib at audiolib.io." Kindle owners get a "How to bring in Kindle books" guide: copy the title list from Amazon's *Manage Your Content and Devices* page and use **Paste a list** (the AI paste importer handles messy text). The guide says to paste **one page of the list at a time**, because the paste importer reads the first 10,000 characters; the importer tells the user when it truncated (P-89). Verify the page and steps in the R4 spike (item 8, run by Em because it needs an Amazon login). | Amazon offers no Kindle library export; the paste importer already exists for exactly this |
| **D-12** | MCP: one server code path. `storylib.io/api/mcp` presents StoryLib's identity and instructions; tools keep their **names** but their descriptions, field names and links follow the bound library's kind. A token whose library kind doesn't match the host's brand is refused with an error naming the right URL. Tokens keep the `alib_` prefix on both apps: it is part of the public token format, and changing it would touch `TOKEN_RE` on the AudioLib path. StoryLib's token list shows it, and the R6-07 leak check allow-lists it for that reason. | Tool names are a public contract; mismatched identity would confuse clients |
| **D-13** | Google sign-in keeps the existing consent screen, which names AudioLib. StoryLib's sign-in page says the account is shared with AudioLib. | Changing the consent screen would change what AudioLib users see (INV-1) |
| **D-14** | Auth emails branch on `{{ .Data.signup_brand }}`, which StoryLib sends as user metadata at email sign-up. AudioLib's emails render exactly as today when the value is absent. Spike item 6 (2026-12-06, local stack) confirmed the mechanism works. Its limit: `signup_brand` is fixed at sign-up, so password-reset and email-change emails follow the brand the account signed up on (an AudioLib or Google account resetting on storylib.io gets an AudioLib-branded email whose link returns to storylib.io); documented as DIFF-12. Fallback if the hosted project behaves differently: StoryLib users receive the existing AudioLib-branded emails. | Keeps AudioLib emails byte-identical |
| **D-15** | Account-wide settings shared by both apps: Libby library code, theme, view, text size. Per-brand: the subscriber opt-out (D-06), the MCP promo dismissal (`mcp_promo_dismissed_at` for AudioLib, unchanged; `mcp_promo_dismissed_at_ebook` for StoryLib). The default library: nothing in the app writes `default_profile_id` today (it is only read), so it is not user-settable; AudioLib uses it as today, and StoryLib ignores it and selects the first ebook library. | One library card; separate products |
| **D-16** | Share links use the brand of the library's kind. A share link opened on the other brand's domain redirects (production hosts only) to the right one. On non-production hosts (localhost, `*.vercel.app`) the share page takes its brand from the library's kind, so a preview share link renders correctly without `?app=`. "Add to my library" on a shared page offers only the viewer's libraries of the same kind; a signed-in viewer with none is told "Create a StoryLib library to add books" (or "an AudioLib library") with a link to that app. AudioLib's existing behaviour for its own case (no audiobook library: nothing happens) is unchanged. | A shared ebook shelf must look like StoryLib |
| **D-17** | `feedback` gains a nullable `brand` column; StoryLib writes `storylib`, AudioLib writes nothing (NULL reads as AudioLib). Each app's Admin lists only its own feedback (AudioLib: `brand is null or brand = 'audiolib'`). | Feedback must say which app it came from without changing AudioLib's Admin |
| **D-18** | One Google Analytics tag for both; reports split by hostname. | No new property to manage; owner may change later |
| **D-19** | Cross-app features (seeing your ebook libraries inside AudioLib) are **out of scope**. They are not part of parity. | Scope control |
| **D-20** | Icons: the brand mark and drawer icon `Headphones` → `BookOpenText`; queue icon `ListMusic` → `ListOrdered`; store link icon `Headphones` → `Tablet`. AudioLib icons unchanged. Verify each exists in the installed `lucide-react`; substitute the nearest equivalent if not and record it. | Audio imagery doesn't fit ebooks |
| **D-21** | Wording swaps follow one rule: "listen/listening/listened" → "read/reading/read", "audiobook(s)" → "ebook(s)", "Want to Listen" → "Want to Read", "Re-listen" → "Re-read", "Young Listeners" → "Young Readers", "AudioLib(.io)" → "StoryLib(.io)", "Audible" → "Kindle". The full list is in the ebook strings file, and the R6 leak check enforces it. | Predictable, testable copy |

### Deliberate differences between the two apps (the complete list)

Everything not on this list must match (E3). The R6 tests assert each one.

| ID | AudioLib | StoryLib | Why |
|---|---|---|---|
| DIFF-01 | Amber accent, sky info hue | Blue accent, cyan info hue | E4, D-04 |
| DIFF-02 | Narrator field, display, search, stats | None | D-10 |
| DIFF-03 | Length in hours/minutes | Length in pages | D-09 |
| DIFF-04 | Hours goal, hours stats | Pages goal, pages stats | D-09 |
| DIFF-05 | Audible links | Kindle links | D-05 |
| DIFF-06 | Audible upsell modal | Kindle modal (honest KU wording) | D-06 |
| DIFF-07 | "Audible only" Libby badge | "Kindle only" | D-07 |
| DIFF-08 | Audible import + guide | Kindle-via-paste guide; Audible files refused | D-11 |
| DIFF-09 | Audiobook catalogue (Audible) | Ebook catalogue (Google Books + Audible series) | D-08 |
| DIFF-10 | Audio icons | Book icons | D-20 |
| DIFF-11 | Listening vocabulary | Reading vocabulary | D-21 |
| DIFF-12 | — | Google consent screen names AudioLib; password-reset and email-change emails follow the brand the account signed up on | D-13, D-14 |
| DIFF-13 | Libby search and availability for audiobook formats | For ebook formats | D-08 |

---

# Part C — Parity matrix

Every surface in the app, from a full read of `src/`, `api/` and `public/` on
2026-12-06. **Every row is a requirement.** "Same" means StoryLib behaves
identically, with ebook wording (D-21) and blue styling (D-03). The **Check**
column names the automated check that proves the StoryLib side (R6 unless noted);
AudioLib's side is proven by INV-1. **Release ownership:** a row is delivered,
and its check created, in R6 unless the row or a Part E requirement names an
earlier release (for example P-24/P-45 in R1, P-17/P-113 in R3, P-97 in R4,
P-33/P-112 in R5, P-99…P-104 in R7). R0-06 records the owning release for each
row in `docs/parity-checklist.md`.

### C.1 Shell and navigation (`src/main.jsx`, `src/App.jsx`)

| ID | Surface | AudioLib | StoryLib | Check |
|---|---|---|---|---|
| P-01 | Routing: `/`, `/signin`, `/login`, `/share/:id` | `/` and `/share/:id` served on a direct load; `/signin` and `/login` reachable in-app only (a direct load is a 404, as is any unknown path; INV-1(i)) | storylib.io serves the app for every path (it has no prior behaviour to keep); in-app routes the same | e2e `landing-page`, `sign-in`, `share-*` (both brands) |
| P-02 | Loading / load-failed screens | "Couldn't load your libraries… Your books are safe" | same text | unit render test |
| P-03 | Create-first-library screen | shown when the account has no libraries | shown when the account has no **ebook** libraries; creates `kind='ebook'` | e2e `create-library` (storylib) |
| P-04 | Top bar brand mark | `Headphones`, amber | `BookOpenText`, blue | e2e screenshot + leak check |
| P-05 | Library switcher, "+ new" | lists all libraries | lists ebook libraries; new ones are ebook | e2e `library-switcher-kind` |
| P-06 | Toolbar: theme, share, size, contact, settings, "+ Add" | as today | same | e2e |
| P-07 | Header stats: finished, listening, wanted, loved | "listening" | "reading" | copy check |
| P-08 | Tabs: Library, Recommend, Libby Holds, Stats, Admin | as today | same | e2e |
| P-09 | `document.title` | "<name> · AudioLib.io" | "<name> · StoryLib.io" | unit test |
| P-10 | Affiliate footer | "As an Amazon Associate, AudioLib.io earns…" | "…StoryLib.io earns…" | copy check |
| P-11 | Banners (recommendation progress, errors, admin AI-credit alert) | as today | same | e2e |
| P-12 | Toasts | as today | same with ebook wording | e2e |

### C.2 Library view (`App.jsx`, `BookCard.jsx`, `shared.jsx`)

| ID | Surface | AudioLib | StoryLib | Check |
|---|---|---|---|---|
| P-13 | Filter pills (All…Crowd 4.5+) | as today | same | e2e `filter-pills` |
| P-14 | Search box | placeholder "Search title, author, narrator…"; matches title, author, narrator, tags | "Search title, author, tags…"; matches title, author, tags | e2e `search-box` |
| P-15 | Genre and rating selects, search clear (×), "Clear filters" | as today | same | e2e |
| P-16 | Sort options | incl. "Length" by minutes | "Length" by pages | e2e `sort-and-rating-filter` |
| P-17 | Sort section headings | "Length: under 5h / 5–10h / 10–15h / 15–20h / 20h+ / unknown / series" | "Length: under 200 pages / 200–350 / 350–500 / 500–750 / 750+ pages / unknown / series" | unit `sortGroupLabel` (moved to `src/lib/sorting.js` in R3-03) |
| P-18 | View toggle: covers / cards / list | as today | same | e2e `view-toggles` |
| P-19 | Entry count line, infinite scroll | as today | same | e2e |
| P-20 | Empty states (10 strings: seven per filter, plus "library is empty", "no results for …" and the genre/rating fallback) | listening wording; Crowd empty state mentions "the metadata refresh script" | reading wording; Crowd empty state points to Settings → Refresh metadata (the operator scripts stay audiobook-only, see Part E "Not in scope") | unit render test |
| P-21 | Card view: cover, loved heart, title, series link, author, narrator line (Mic), status chip, stars, length, Libby chip, subgenre, lukewarm note | as today | no narrator line; length "320 pages"; heart and chips blue | e2e screenshot; unit card test |
| P-22 | Cover tile view | as today | same | e2e |
| P-23 | List row view: narrator column (md+), length column | as today | no narrator column or line; length column in pages ("320 p") | unit list-row test |
| P-24 | Status chips READ/NOW/WANT/REC/DNF | colours: emerald, sky, violet, accent, zinc | emerald, **cyan**, violet, **blue**, zinc | `theme-check.mjs` chip colours, both brands (R1-01) |
| P-25 | Libby chip: hold / available / wait / absent | "Libby on hold", "Libby", "Libby · ~Nd wait", "Audible only" | …, "Kindle only" | unit `libbyBadge` |
| P-26 | Card action menu: Borrowed it, Edit, Add/Remove Up Next, Audible, Libby (+wait on phones), Put on/Edit hold, Goodreads, Delete (confirm) | as today | "Audible" → "Kindle" (Kindle URL, `Tablet` icon) | e2e `card-menu-*` |
| P-27 | Read-only menu (shared page): Add to my library, Audible, Libby, Goodreads | as today | Kindle in place of Audible | e2e share steps |
| P-28 | Up Next / Now Reading drawer (desktop) and accordion (phone): titles "Listening" / "Now Reading" / "Up Next", row length, reorder, start ("Start listening" tooltip and "Start listening to <title>" label), remove | `Headphones`, `ListMusic`, length in h/m | title "Reading" when both lists show; "Start reading"; `BookOpenText`, `ListOrdered`; length in pages | e2e `up-next-*` (both viewports) |
| P-29 | Crowd-pick nudge when the queue is empty | "Your queue is empty — the crowd says start with…" | same | e2e |
| P-30 | Starter explainer card (3 views) | "…recommended for you by AudioLib…" | "…by StoryLib…" | unit render test |
| P-31 | "Use your library with Claude" promo (3 views), thresholds 5 / +20, dismissal | "ask it what to listen to next"; `mcp_promo_dismissed_at` | "read next"; `mcp_promo_dismissed_at_ebook` | unit + e2e |
| P-32 | Share modal: link, copy, preview | `audiolib.io/share/<id>` | `storylib.io/share/<id>` (`window.location.origin`) | e2e |
| P-33 | Contact modal → `feedback` | brand column NULL | brand `storylib` | `scripts/test-integration.js` — "feedback brand" (R5-02) |

### C.3 Add / edit (`BookForm.jsx`, `SeriesModal.jsx`)

| ID | Surface | AudioLib | StoryLib | Check |
|---|---|---|---|---|
| P-34 | Dialog titles: Add Book / Edit Book / New Series / Edit Series | as today | same | e2e |
| P-35 | Catalogue search-as-you-type | label "Search Audible"; results show narrator · year · series | label "Search ebooks"; results show year · pages · series | e2e `add-book-search` (stubbed ebook metadata) |
| P-36 | Picking a result prefills fields | narrator, duration, cover, year, ASIN, ISBN, description, series position, genre, public rating | page count, cover, year, ISBN, description, series position, genre, public rating | unit `resultToBook(ebook)` |
| P-37 | "Part of <series> — Add entire series" banner and bulk series panel | volumes show narrator · hours; "all marked Want to Listen"; volumes keyed by `asin` | volumes show pages; "Want to Read"; volumes keyed and selected by `id` (Audible product ASIN, a list key only), saved with `asin: null`; numbered from `sequence`; box sets and other non-volumes dropped (R4-02) | e2e `add-entire-series` (stub) |
| P-38 | Manual "Create a new series" | as today | same | e2e |
| P-39 | Fields: title, author, genre (grouped select), subgenre, status, **narrator**, rating, DNF reason + % reached, loved, add-to-existing-series | narrator input beside status | no narrator input; status takes the full row | unit form test |
| P-40 | Status select labels | Read, Reading, **Want to Listen**, Recommended, DNF | …, **Want to Read**, … | unit |
| P-41 | Genre groups | …, "Young Listeners" | …, "Young Readers" | unit |
| P-42 | More details: started, finished, **Length (h + m)**, year, recommended by, tags, notes, cover URL | h/m inputs | **Pages** single number input | unit form test |
| P-43 | Save / Add / Done / Create Series; "add another" reset | as today | same | e2e |
| P-44 | Series modal: header, rating, loved, genre, count, edit/delete series | as today | same | e2e |
| P-45 | Crowd-ratings sparkline across volumes | stroke and point fill `#f59e0b` | stroke and point fill = `accent-500` (blue) | `theme-check.mjs` sparkline, both brands (R1-01) |
| P-46 | Series volume rows: menu, Libby chip, edit sub-book | as today | same; Kindle link | e2e |
| P-47 | "Fetch missing volumes" | "Series not found on Audible"; dedupes by `asin` | ebook series source (D-08); "Series not found"; dedupes by `id` and cleaned title | e2e (stub) |

### C.4 Holds (`Holds.jsx`, `HoldModal.jsx`, `libbyStatus.js`)

| ID | Surface | AudioLib | StoryLib | Check |
|---|---|---|---|---|
| P-48 | Holds tab: grouping, countdown, "may be ready", Borrowed, Open in Libby, Edit hold, empty state | Borrowed tooltip "…start listening…" | "…start reading…" | e2e `holds-*` |
| P-49 | Hold modal: three framings, live wait, prefill, save/clear, "Open it in Libby" | "…as **Want to Listen**." | "…as **Want to Read**." | e2e `hold-*` |
| P-50 | Libby links (deep link with library code; OverDrive fallback) | `/scope-auto/audiobooks/` | `/scope-auto/books/` (spike item 4: Libby silently ignores `ebooks`) | unit `libbySearchUrl` |
| P-51 | Background availability refresh (24 h, 40/visit, 3 at a time) | audiobook formats; same 24 h cache and 40-per-visit cap | ebook formats (R4-00 item 3); the same cache and cap, since both apps share OverDrive's endpoint from the same servers (RA-5) | unit metadata-core URL test |
| P-52 | Borrowed action | as today | same | e2e `borrowed-*` |

### C.5 Recommend (`Recommend.jsx`, `ai.js`, auto-recommender in `App.jsx`)

| ID | Surface | AudioLib | StoryLib | Check |
|---|---|---|---|---|
| P-53 | Prompt box, Find, headline, note, errors with "Try again" | as today | same | e2e (stubbed AI) |
| P-54 | Recommendation engine system prompt | "audiobook recommendation engine… listen exclusively on Audible… real, well-known audiobooks" | "ebook recommendation engine… read ebooks on Kindle and Libby… real, well-known books available as ebooks" | unit prompt snapshot (both) |
| P-55 | Audience guardrails (adult / teens / children) | audiobook wording | ebook wording | unit |
| P-56 | Public rating + "polarizing" per pick | Audible ratings | Google Books ratings (D-08), stored only when ≥ 10 ratings (`goodreads_rating` null otherwise); polarizing when the 1–2★ share ≥ 12% of ≥ 200 ratings (if the distribution is available, else never); tooltip "Readers either love this or hate it…" | unit |
| P-57 | Pick badges: Libby status / "LIBBY ↗" setup / AUDIBLE ↗ | as today | KINDLE ↗ | e2e |
| P-58 | Libby setup dialog | as today | same | e2e |
| P-59 | Add button | "Want to Listen" | "Want to Read" | e2e |
| P-60 | Added rows: enriched, `recommended_by` | "AudioLib" | "StoryLib" | unit `recommendationFields` |
| P-61 | More recommendations | as today | same | e2e |
| P-62 | Loved authors panel | as today | same | e2e |
| P-63 | Auto-recommender (keeps 2 recommended per library; cold-start query) | audiobook queries; "AudioLib" | ebook queries; "StoryLib"; ebook enrichment | unit query snapshot |

### C.6 Stats (`Stats.jsx`, `stats.js`)

| ID | Surface | AudioLib | StoryLib | Check |
|---|---|---|---|---|
| P-64 | Title | "Your year in audiobooks" / shared "My year in audiobooks" | "Your year in ebooks" / "My year in ebooks" | copy check |
| P-65 | Year selector | as today | same | e2e |
| P-66 | Goals: books ring/setter; **hours** ring/setter ("listening goal", "e.g. 200") | as today | **pages** ring/setter ("pages goal", "e.g. 10000") | e2e `goal-set` |
| P-67 | Headline cards | Finished in Y; **"Nh" Listened in Y**; Finished all-time "Nh total"; Average | Finished in Y; **"N" Pages read in Y**; "N pages total"; Average | unit `computeStats(ebook)` |
| P-68 | Top lists | authors, **narrators**, genres (3 columns) | authors, genres (2 columns) | unit render |
| P-69 | Rating distribution | as today | same | e2e |
| P-70 | Superlatives | "Longest listen", "Re-listens", DNF, crowd, hottest take, "Add durations to books…" | "Longest read" (pages), "Re-reads", …, "Add page counts to books…" | unit |
| P-71 | Crowd prompt | "…pull public Audible ratings…" | "…pull public ratings…" | copy check |
| P-72 | Hidden gems, contrarian takes | as today | same | unit |

### C.7 Settings, onboarding, import/export

| ID | Surface | AudioLib | StoryLib | Check |
|---|---|---|---|---|
| P-73 | Library select, rename, profile type | lists all (audiobook) libraries | lists ebook libraries | e2e |
| P-74 | Libby code ("applies to your whole account") | as today | same value, shared | e2e |
| P-75 | Subscriber toggle | "I'm an Audible subscriber" | "I'm a Kindle Unlimited subscriber" (D-06) | e2e |
| P-76 | Import (file), Paste a list, Export CSV, Export JSON | as today | same; CSV columns per kind (no narrator/duration; `page_count`) | unit `booksToCSV(ebook)` |
| P-77 | Import help text | "Accepts Audible Library Extractor (CSV or JSON), Goodreads, StoryGraph, or Libby…" | "Accepts Goodreads, StoryGraph, or Libby…" | copy check |
| P-78 | Enrich checkbox | "…covers, narrators & durations…" | "…covers, page counts & series…" | copy check |
| P-79 | Import guides | Audible, Goodreads, Libby, StoryGraph | Kindle (copy from Amazon → Paste a list, one page at a time), Goodreads, Libby, StoryGraph; Libby note: "Libby's spreadsheet doesn't say which loans were ebooks, so audiobooks you borrowed come in too — untick them in the preview." | e2e |
| P-80 | Format detection and parsers | as today | Goodreads also reads "Number of Pages" → `page_count`; Libby JSON keeps **ebook** entries (`cover.format === "ebook"`, unverified until a real export is checked, F-13); a Libby CSV into an ebook library always goes through the import preview so audiobooks can be unticked; an Audible file is refused (D-11) | unit csv tests (ebook) |
| P-81 | AI column mapping (field list) and row repair | includes narrator, duration_minutes | includes page_count, not narrator/duration | unit prompt snapshot |
| P-82 | Import confirm / update confirm / triage ("haven't listened to yet") | as today | "…haven't read yet" | e2e (fixture CSV) |
| P-83 | Smart-merge fill fields | narrator, duration_minutes, … | page_count, … | unit `mergeBook(ebook)` |
| P-84 | Refresh metadata | "Searches Audible… narrators, durations…"; fills narrator, duration, year, cover, ASIN, rating | "Searches the ebook catalogue… page counts…"; fills page_count, year, cover, ISBN, rating; paced to the Google Books quota (R4-00 item 7) | unit + e2e (stub) |
| P-85 | Connect an AI assistant (tokens) | URL `audiolib.io/api/mcp`, CLI name `audiolib`, "listen" | `storylib.io/api/mcp`, `storylib`, "read" | unit render |
| P-86 | Delete library (blocked for the last one) | counts audiobook libraries | counts ebook libraries | e2e |
| P-87 | Account: email, sign out, OK | as today | same | e2e |
| P-88 | Onboarding wizard (3 steps) | placeholder "e.g. Sam's Audiobooks"; "from Audible, Goodreads, StoryGraph, or Libby" | "e.g. Sam's Ebooks"; "from Goodreads, StoryGraph, or Libby" | e2e `onboarding-wizard-walk` |
| P-89 | Paste import default status; long pastes | "Want to Listen"; reads the first 10,000 characters silently | "Want to Read"; reads the first 10,000 characters and says so when it truncated ("Only the first part was read — paste the rest separately") | unit |

### C.8 Public pages

| ID | Surface | AudioLib | StoryLib | Check |
|---|---|---|---|---|
| P-90 | Landing page (nav, hero, mockup, integrations, borrow-or-buy, bring-your-own-AI, features, how it works, CTA, footer) | as today | same sections, ebook copy, Kindle, catalogue cover art in the mockup, blue | e2e `landing-page` + leak check |
| P-91 | Login: email/password, sign-up (or "sign-ups disabled"), reset, Google | audiobook tagline; sign-up sends no redirect, so confirmation links go to the Site URL (audiolib.io) | "An ebook bookshelf and recommendation librarian"; shared-account note (D-13); sign-up sends `emailRedirectTo` = storylib origin and `signup_brand` (R8-04) | e2e `signup-form-renders`; R8 manual sign-up |
| P-92 | Password recovery dialog | as today | same | e2e |
| P-93 | Shared library page: header brand, Library/Stats tabs, filters, views, book detail ("Narrated by", length, Audible), add to my library (library picker), affiliate footer | as today | StoryLib chrome; no narrator; pages; Kindle; picker lists ebook libraries only; cross-domain redirect (D-16) | e2e `share-*` |
| P-94 | `index.html` meta: title, description, canonical, og:*, JSON-LD, favicon, icons | as today | StoryLib equivalents | R8 curl checks |
| P-95 | `robots.txt`, `sitemap.xml` | as today | StoryLib's own | R8 curl checks |

### C.9 Admin (`Admin.jsx`, `api/_lib/admin-core.js`)

| ID | Surface | AudioLib | StoryLib | Check |
|---|---|---|---|---|
| P-96 | Users, delete user, settings (model, affiliate tag, sign-ups), feedback list | as today; counts and feedback filtered to audiobook/AudioLib, which equals today's figures (A.3-5) | same; counts and feedback filtered to ebook/StoryLib; affiliate note names Kindle links; the settings are shared with AudioLib, and StoryLib's copy says "applies to AudioLib and StoryLib"; StoryLib's delete-user confirmation says "deletes their AudioLib and StoryLib libraries" | e2e `admin-tab` (local admin flag set in setup) |

### C.10 Server and MCP

| ID | Surface | AudioLib | StoryLib | Check |
|---|---|---|---|---|
| P-97 | `/api/metadata` search / series / libby | audiobook sources | `kind=ebook` → ebook sources and formats | unit metadata-core |
| P-98 | `/v1/messages` AI proxy, Gemini fallback | as today | same | existing tests |
| P-99 | MCP identity (`initialize`): name, title, websiteUrl, description, icons | AudioLib | StoryLib (host-based) | unit snapshot |
| P-100 | MCP server instructions | audiobook | ebook | unit snapshot |
| P-101 | MCP tools (21) and prompt (1): names | unchanged | unchanged | unit |
| P-102 | MCP tool descriptions, input schemas, outputs | audiobook (narrator, duration_minutes, hours_listened, listened_minutes, top_narrators, audible_url, `share_url` on audiolib.io) | ebook (page_count, pages_read, kindle_url, share_url on storylib.io; no narrator fields; the R7-02 surface list) | unit snapshot (ebook) + byte-identical audiobook snapshot |
| P-103 | MCP catalogue enrichment on add | Audible; stamps `source:"audible"` | ebook catalogue; no source stamp | unit |
| P-104 | Token/library kind mismatch | n/a | refused with the right URL (D-12) | unit |

### C.11 Mechanisms with no visible surface

| ID | Mechanism | Ebook behaviour | Check |
|---|---|---|---|
| P-105 | Status side effects (`withStatusEffects`) | same | existing tests |
| P-106 | Re-read logging, `book_reads` | same | existing tests |
| P-107 | Library snapshots | same | existing tests |
| P-108 | Rejected recommendations | same | existing tests |
| P-109 | Series grouping on import (`_series`) | uses ebook series ids | unit |
| P-110 | Stale-response guard on library switch | same | e2e `rapid-library-switch` (R0) |
| P-111 | Theme and size before first paint | same; brand class too (no flash of amber) | e2e `first-paint-brand` (R1-02) |
| P-112 | Library names unique per account **and kind** | a duplicate audiobook library name is refused with today's message | an ebook library may share a name with an audiobook library; a duplicate ebook name is refused with the same message | `scripts/test-integration.js` — "library name unique per kind" (R5-01) |
| P-113 | Crowd thresholds (`config.crowd`): absolute (lukewarm note, crowd pick and nudge, Crowd filter and its label) and relative (agree, gems, contrarian: limits on *your rating − crowd rating*) | today's values (lukewarm < 3.8, crowd pick ≥ 4, Crowd 4.5+, agree ±0.5, gems ≥ +1, contrarian ≥ 0.5) | absolute values lowered by the measured offset of the catalogue's ratings below Audible's (D-08) and re-checked on a held-out sample (R4-00); the filter label shows the ebook value (e.g. "Crowd 4.0+"); relative limits unchanged **(call)** | `test/crowd.test.js` (R3-05) |

---

# Part D — Architecture

```
src/brand/                 per-domain chrome (data only, Node-safe)
  index.js                 resolveBrandId(), brandConfig(id)
  audiolib.js  storylib.js name, domain, titleSuffix, recommenderName,
                           affiliateDisclosure, defaultKind, mcp identity
src/kinds/                 per-kind contents (data only, Node-safe)
  index.js                 kindConfig(kind)  — throws on unknown
  audiobook.js  ebook.js   strings, fields, effort, links, libby, metadata, prompts
  audiobook.strings.js  ebook.strings.js   flat objects of whole sentences
  KindContext.jsx          <KindProvider>, useKind() → { kind, config, t, tRich }
  BrandContext.jsx         <BrandProvider>, useBrand()
  icons.jsx                client-only icon map per kind (lucide components)
src/index.css              accent + info tokens; .brand-storylib overrides them
```

- **Brand** is resolved once at startup (`main.jsx`): `?app=` override (localhost,
  127.0.0.1, `*.vercel.app` only, persisted in `sessionStorage`) → `<meta
  name="app-brand">` in the served HTML entry → `VITE_DEFAULT_BRAND` →
  `"audiolib"`. `main.jsx` adds `brand-<id>` to `<html>` before first paint.
- **Kind** comes from the active library (`profile.kind`). The app lists only
  libraries whose kind equals `brand.defaultKind`, so in practice kind and brand
  agree; the shared page uses the shared library's kind.
- **Theme**: `index.css` defines `--color-accent-*` (amber, unchanged) and new
  `--color-info-*` (sky values, unchanged) in `@theme` (not `@theme inline`, so
  utilities reference the variables); `.brand-storylib` overrides both sets
  (blue, cyan). Components use `accent-*` and `info-*` classes only. The project
  is on Tailwind v4, whose built-in palette (sky, cyan, emerald…) is defined in
  `oklch()`, not hex: `--color-info-*` MUST copy the sky values exactly as the
  installed `node_modules/tailwindcss/theme.css` defines them, or AudioLib's
  pixels change. The accent tokens are hex today and stay hex.
- **Strings**: `t(key, vars)` returns whole sentences; `tRich` handles inline
  `<strong>`. The audiobook file is the reference key set; the ebook file must have
  exactly the same keys (TEST-03).
- **Fields**: each kind config has `fields` (plain data: key, type, label,
  form control, card slot, csv aliases, export flag, MCP-writable flag). Shared
  columns live in `src/kinds/sharedFields.js`. Every field list in the code
  derives from these (R3-01).
- **Server**: `api/_lib/metadata-core.js` takes `kind` and reads
  `kindConfig(kind).metadata` / `.libby`. The MCP server reads `profiles.kind` for
  the bound token and `brandConfig` from the request host.

---

# Part E — Releases

Every release: one or more PRs into master, each passing CI (unit, e2e, mobile,
and from R0 the AudioLib invariance job), each deployed to production on merge.
After each production deploy, run the **AudioLib smoke check** (E.0) on
audiolib.io. A failed smoke check means revert the PR and redeploy.

## E.0 Shared procedures

**AudioLib smoke check (manual, 5 minutes, after every production deploy):** sign
in on audiolib.io; open a library; add, edit and delete a book; open the series
modal; run a recommendation; open Stats, Holds, Settings; open a `/share/` link
signed out; call `get_library` through a connected MCP client. Every step must
behave as before.

**Requirement format.** Each requirement has an ID, a MUST statement, and an
acceptance criterion as Given / When / Then with the named test that proves it.
The agent writes the test first, sees it fail (or, for invariance tests, pass
against the untouched code), then implements.

**Per-release definition of done.** All of the release's acceptance criteria
pass; INV-1 checks pass; the PR description lists the requirement IDs it closes;
the parity-matrix rows it touches are ticked in `docs/parity-checklist.md`
(created in R0).

## R0 — Safety net (no app changes)

**R0-01 AudioLib text and screenshot baseline.** `coverage.mjs` and
`mobile-audit.mjs` MUST gain a capture mode (`UI_TEST_CAPTURE=<dir>`): after each
step passes, write `<step>.txt` (`document.body.innerText`, whitespace-normalised)
and `<step>.png` (viewport). `scripts/ui-test/compare.mjs` (`npm run
test:invariance`) checks out tag `ebooks-baseline` into a git worktree, captures
there and on `HEAD` in the same run, and compares: text byte-identical; PNGs via
`pixelmatch` (devDependency, with `pngjs`) at threshold 0. Each tree gets its
own `npm ci` and its own dev server on its own port (baseline 5174, `HEAD`
5173), both against the same seeded local Supabase stack, so the two captures
differ only in code.

R0-01 also records the **route baseline** (INV-1(i)): `scripts/verify-hosts.mjs`
(created here, extended in R8) requests a fixed list of paths on
`https://audiolib.io` with `curl -sI` semantics and saves status code and
content type to `docs/baselines/audiolib-routes.json`. The list: `/`, `/signin`,
`/login`, `/share/<seed id>`, `/no-such-page-xyz`, `/robots.txt`,
`/sitemap.xml`, each icon URL, `/api/metadata?q=dune`, `/v1/messages` (GET).
Today `/signin`, `/login` and unknown paths are 404 `text/plain`.

**R0-02 Determinism.** Before the first navigation: fixed clock
(`page.clock.install({ time: "2026-06-15T12:00:00Z" })`, seed dates relative to
it); every cover host routed to `scripts/ui-test/fixtures/cover.png`; Google Fonts
routed to vendored Inter files and `document.fonts.ready` awaited; reduced motion
and `animations: "disabled"`. Two captures of the untouched baseline MUST compare
identical. A shot that can't be made stable gets a written reason and a per-shot
pixel tolerance in `compare.mjs`; its text comparison stays exact.

> Given tag `ebooks-baseline` and an unchanged `HEAD`
> When `npm run test:invariance` runs twice
> Then both runs report 0 text differences and 0 differing pixels
> Test: CI job `invariance`

Captures are matched **by step name**. A step present on `HEAD` but not in the
baseline is reported as "new — not compared" and never fails the job. To keep
later screenshots comparable, new e2e steps are **appended** after the existing
ones (or gated to `UI_TEST_BRAND=storylib`), never inserted between them.

**Re-baselining.** If Em ships an intended AudioLib change outside this plan
while it is under way, the tag moves to that merge commit, in a PR that says so
and that Em approves. Nothing in this plan may move it.

**R0-03 Contract snapshots.** Add `test/invariance.test.js`, which snapshots into
`test/fixtures/audiobook/`:
- the MCP `initialize` result, `tools/list`, `prompts/list` and instructions
  (built from a fake audiobook profile);
- the outbound URLs `metadata-core` builds for audiobook search, series and Libby
  availability (stubbed `fetch`);
- the AI system prompts built by `fetchRecommendations`, `identifyBookList`,
  `inferImportMapping`, and the auto-recommender queries;
- `booksToCSV` output for the seed library.

**R0-04 MCP writable-column snapshot (TEST-09).** `test/mcp-scope-columns.test.js`
snapshots the columns `cleanBookFields` lets through for insert and update into
`test/fixtures/mcp-writable-columns.json`; fails on any change without a fixture
edit, and always fails if `id`, `profile_id`, `account_id`, `created_at` or
`updated_at` becomes writable. Asserts `TABLES` in `mcp-scope.js` equals
`["books","book_reads","profiles","user_settings","mcp_tokens"]`.

**R0-05 `rapid-library-switch` e2e step.** Create three libraries with distinct
books, switch A→B→C with no waits, assert only C's books show.

**R0-06 Parity checklist.** Create `docs/parity-checklist.md` listing P-01…P-113
and DIFF-01…13 with an owning-release column (Part C, "Release ownership") and an
empty status column, to be ticked as releases land. Every
row gets a **concrete check**: a file plus a test name, or an e2e step name.
Where Part C's Check column names a kind of check ("e2e", "unit", "copy check",
"existing tests", "unit render test") rather than a specific one, the checklist
assigns the name now, following these rules, and the release that owns the row
creates it:
- "e2e" → an existing step in `scripts/ui-test/` that exercises the surface, or
  a new step named `<surface>-<action>` appended in R6-06;
- "unit" / "unit render test" → `test/<module>.test.js` — "<row id> <surface>"
  (component tests under `test/components/`, R1-05);
- "copy check" → `test/kinds.test.js` — "<row id> copy", asserting the ebook
  string's value;
- "existing tests" → the named existing test, plus the ebook-library
  integration run in R5-04 (P-105…P-108).
R6-09 then resolves every name against the suite.

**R0-07 CI.** Add the `invariance` job (PRs into master) running
`test:invariance` and uploading diff images; add every new `node --test` file to
`npm test`.

**R0-08 Auth email baseline.** Em exports today's hosted auth email templates
(confirmation, password reset, email change, magic link, invite) from Supabase →
Auth → Email templates into `supabase/templates/audiolib/` (Em task F-06 step
0). These are the INV-1(h) reference; F-06's branching templates must render
them byte for byte when `signup_brand` is absent.

*Done when:* tag `ebooks-baseline` exists on the merge commit; the route
baseline and email templates are committed; the invariance job
is green and required by branch protection (Em task F-01).

## R1 — Brand and theme tokens (AudioLib looks identical)

**R1-01 Tokens.** Replace every hard-coded amber and sky colour in `src/` with
tokens: `sky-*` → `info-*` (new `--color-info-*` = Tailwind sky values, every
shade in use, copied verbatim in `oklch()` from the installed Tailwind theme;
the cyan overrides are copied the same way); `#f59e0b` in `SeriesModal.jsx` → `var(--color-accent-500)`;
`accent-amber-500` in `PublicProfile.jsx` → `accent-accent-500`. `amber-*` used
as a *warning* (lukewarm note) and the landing mockup's window dots stay literal.
`index.css` gains `.brand-storylib { --color-accent-*: blue; --color-info-*:
cyan }` (D-03, D-04).

> Given the audiolib brand
> When `npm run test:invariance` runs
> Then 0 text and 0 pixel differences
> Test: CI `invariance`

> Given the dev server and `/?app=storylib`
> When the computed background of the primary "Sign in" button is read
> Then it is `rgb(59, 130, 246)`; with `/` it is `rgb(245, 158, 11)`
> Test: `scripts/ui-test/theme-check.mjs` (Playwright; Tailwind CSS isn't built
> under jsdom, so this can't be a jsdom test)

`theme-check.mjs` also renders the seed library and the series modal on both
brands and reads the computed colours of the READ / NOW / WANT / REC / DNF
chips and the sparkline's stroke and point fill:

> Given each brand
> When the chips and sparkline are rendered
> Then audiolib shows emerald / sky / violet / amber / zinc and an amber
> sparkline; storylib shows emerald / cyan / violet / blue / zinc and a blue one
> Test: `theme-check.mjs` — "chip colours", "sparkline colour" (P-24, P-45).
> Expected values are read from a reference element styled with the Tailwind
> class itself (e.g. `bg-sky-500`) on the same page, because Chrome reports
> Tailwind v4 palette colours as `oklch(…)`, not `rgb(…)`; only the hex accent
> tokens are compared as `rgb(…)` literals.

These two tests use `?app=storylib`, so they pass only once R1-02 is in; R1
ships as one release.

**R1-02 Brand resolution.** `src/brand/index.js` exports `resolveBrandId()`
(rules in Part D) and `brandConfig(id)`. `main.jsx` resolves once, sets the
`brand-<id>` class before first paint, and wraps the tree in `BrandProvider`.

> Given hostname `audiolib.io` and `?app=storylib`
> When `resolveBrandId()` runs
> Then it returns `"audiolib"`
> Test: `test/brand.test.js` — also localhost override, sessionStorage
> persistence, `*.vercel.app` override, meta tag, default

> Given `/?app=storylib`
> When the page loads, with an `addInitScript` hook that records
> `document.documentElement.className` at the first `requestAnimationFrame`
> Then the recorded class list contains `brand-storylib` (and `/` records no
> brand class other than `brand-audiolib`)
> Test: e2e step `first-paint-brand`, appended (P-111)

**R1-03 Brand values.** `src/brand/audiolib.js` holds: `name` "AudioLib",
`domain` "audiolib.io", `titleSuffix` "AudioLib.io", `recommenderName`
"AudioLib", `affiliateDisclosure`, `defaultKind` "audiobook", MCP identity
(today's `SERVER_INFO`). Replace the literals at `App.jsx:294, 349, 597, 1198,
1355, 1363, 1371`, `Recommend.jsx:169`, `PublicProfile.jsx` (header brand,
footer), `Login.jsx` brand, `McpTokens.jsx:16`, `api/_lib/mcp-core.js:30–40`.
All three `recommended_by` writes go through `recommendationFields(brand)`.

> Given the audiolib brand
> When each of the three recommendation insert paths runs
> Then `recommended_by` is `"AudioLib"`
> Test: `test/brand.test.js` — "recommendationFields"; invariance job

**R1-04 Test harness brand switch.** `coverage.mjs` and `mobile-audit.mjs`
honour `UI_TEST_BRAND` by adding `?app=<brand>` to the first navigation.

**R1-05 Component test stack.** Add `vitest`, `jsdom` and
`@testing-library/react` (devDependencies) and `npm run test:components` (in CI's
`test` job). The "unit render test" checks in Part C use it from R2 on.

*Rollback:* revert; no data touched.

## R2 — Kind config, strings and icons (AudioLib reads identical)

**R2-01** Add `src/kinds/` (Part D) with `audiobook.js` and
`audiobook.strings.js`, and `KindProvider` around the signed-in app and the
shared page. Until R5 the kind is always `audiobook`.

**R2-02 Strings.** Every user-visible string that names the format, the store,
the brand or listening, including `aria-label`, `title`, `placeholder` and `alt`
attributes, moves into `audiobook.strings.js` as a whole sentence and renders
through `t()`/`tRich()`. Working list: `grep -niE
"listen|audiobook|narrat|audible|headphone|AudioLib|hours?|runtime|duration"`
over `src/` (rendered strings only), plus every string named in Part C. Include
`STATUS_LABEL.wanttoread`, `GENRE_GROUPS` "Young Listeners", the ten
empty-state strings (P-20), wizard placeholder, paste default status, import help, enrich
label, refresh help, Holds tooltip, HoldModal sentence, UpNext titles, Stats
titles/labels, Settings subscriber toggle, Landing, Login, PublicProfile,
McpTokens, MCP promo, Admin affiliate note, AudiblePromo, ImportGuides. Also,
named by the review: the shared page's "Want to Listen" filter and "Add all as
Want to Listen" (`PublicProfile.jsx:62`, `SeriesModal.jsx:143`), the polarizing
tooltip "Listeners either love this or hate it…" (`Recommend.jsx:232`), the
subscriber toggle's help "Hides 'grab it free on Audible' prompts across the
site" (`Settings.jsx:281`), and the wizard's own copy of the enrich label
(`OnboardingWizard.jsx:193`).

**R2-03 Prompts.** The AI prompt sentences in `ai.js` (recommender, audience
guidance, mapping field list, repair, identify) and the auto-recommender queries
in `App.jsx` move into `audiobook.js` `prompts`. `ADULT_AUDIENCE_GUIDANCE` and
`audienceInstruction` take the config and stay single definitions shared with
`mcp-tools.js`.

**R2-04 Icons.** `src/kinds/icons.jsx` maps roles to lucide components per kind:
`brand`, `drawer`, `queue`, `storeLink`, `secondaryCreator`. Components take
icons from it.

**R2-05 Links.** `audibleSearchUrl` becomes `config.links.store(book, tag)`;
`libbySearchUrl(book, key, segment)` takes `config.libby.searchSegment`. The
store link's label and icon come from the config.

> Given the audiobook config
> When `npm run test:invariance` and `test/invariance.test.js` run
> Then 0 text, 0 pixel and 0 prompt/URL snapshot differences
> Test: CI `invariance`, `npm test`

> Given the audiobook strings file
> When every `t("…")` literal key in `src/` is collected
> Then each exists in the file
> Test: `test/kinds.test.js` — "every used key exists" (TEST-03 part 1)

*Rollback:* revert.

## R3 — Fields, length and stats through the config (AudioLib identical)

**R3-01 Field list.** `config.fields` + `sharedFields.js` replace `BOOK_COLUMNS`
(`bookUtils.js`), `MAPPABLE_FIELDS` and `EXPORT_COLUMNS` (`csv.js`), the
`FILL_FIELDS` list in `importBooks.js`, `FIELD_LABELS` in `ImportConfirm.jsx`, the
AI mapping prompt's field list, `EMPTY` in `BookForm.jsx`, and the MCP
`add_books`/`update_books` schema properties (generated for ebooks in R7; for
audiobooks they MUST equal today's, TEST-04b). Also these hard-coded lists, none
of which is a registry consumer today: import enrichment's copy list
(`importBooks.js:140–148`), the shared page's "Add to my library" copy
(`PublicProfile.jsx:273–288`), MCP `SUMMARY_FIELDS` and the field copies in
`enrichFromCatalog` and `add_series_volumes` (`mcp-tools.js:62–65, 295–302,
844–851`), and Refresh metadata's patch (`Settings.jsx:81–87`). For the audiobook
config each derived list MUST equal today's literal list (unit assertion per
list).

**R3-02 `cleanFields(fields, config)`** replaces `cleanBookFields`, preserving
today's rules (`"" → null`, series headers' rating/status null, non-positive
rating null, unknown keys dropped). `mcp-scope.js` passes the audiobook config.
Ships as its own PR. **TEST-09's fixture must not change.**

**R3-03 Length.** `config.effort` = `{ column, perItem(book), format(total),
short(book), bucket(book), totalLabel… }`. Card, list row, series panel, Up Next
row, sort comparator and `sortGroupLabel`, `listenedMinutes`, and `computeStats` read
it. Today's two formulas differ and both are kept: **`effortWithRereads(book,
year, config)`** replaces `listenedMinutes` (multiplies by `1 + reread_count`;
used by `log_reread`'s `listened_minutes`), and **`effortFinished(book, year,
config)`** is what `computeStats` uses (no re-read multiplier; "Listened in Y",
`hours_ever`). They MUST NOT be merged into one function. `sortGroupLabel` and the
sort comparators move from `App.jsx` to `src/lib/sorting.js` so they can be unit
tested (P-17). `computeStats`
returns `effortEver` / `effortYear` and keeps `minutesEver` / `minutesYear`
aliases for the audiobook config so `mcp-tools.js` output is unchanged.

**R3-04 Secondary creator.** Narrator display, search match, top-list tally and
the form input are driven by the field with `role: "secondaryCreator"`; a kind
without one renders none of them.

> Given a new field added to `config.fields`
> When the app builds
> Then it is writable via `cleanFields`, mappable on import, exported to CSV,
> merged on re-import and named in the AI mapping prompt, with no other file
> edited
> Test: `test/fields.test.js` — "one definition reaches every consumer", and
> "no other file declares a field list" (fails if any file under `src/` or
> `api/` other than `src/kinds/` contains an array literal with both
> `"duration_minutes"` and `"narrator"`)

> Given the audiobook config
> When the MCP `add_books` and `update_books` input schemas are built
> Then their property sets equal the audiobook writable fields and the R0 snapshot
> Test: `test/fields.test.js` — "MCP schemas match the registry" (TEST-04b)

**R3-05 Crowd thresholds.** Every crowd-rating threshold moves into
`config.crowd`: lukewarm (`BookCard.jsx:184`, < 3.8), crowd pick and the
crowd-pick nudge (`App.jsx:89, 535, 698`, ≥ 4), the Crowd filter and its label
("Crowd 4.5+"), the shared page's equivalents (`PublicProfile.jsx:63, 74`),
agree (±0.5), gems (≥ +1) and contrarian (≥ 0.5) in `stats.js:65, 80, 96`,
the sparkline's "flat" range (`SeriesModal.jsx:27`, < 0.3), and the import
summary's crowd picks (`importBooks.js:186–189`, which only requires a rating
> 0 and has no threshold to calibrate). `config.crowd` separates **absolute**
thresholds (compared with a crowd rating: lukewarm, crowd pick and nudge, Crowd
filter) from **relative** ones (compared with a difference of ratings: agree,
gems, contrarian, flat). The audiobook values are today's literals. The ebook
absolute values are placeholders until R4-00 calibrates them; the ebook
relative values equal the audiobook ones **(call)**: they measure how far your
rating is from the crowd rating the app shows you, so they are not rescaled.

> Given the audiobook config
> When each threshold is read
> Then it equals today's literal, and the invariance job shows 0 differences
> Test: `test/crowd.test.js` (P-113)

*Rollback:* revert.

## R4 — Ebook data sources (server only; AudioLib URLs identical)

**R4-00 Spike (first, recorded in `docs/ebook-sources-spike.md`).** Against live
services, with a fixed sample of 50 ebook titles (25 standalone, 25 in series,
mixed genres and eras; list committed with the doc):
1. Open Library search: top-3 contains the right work for ≥ 90%; page count
   present for ≥ 80%; cover for ≥ 90%; ratings present for ≥ 50%; check whether
   `ratings_count_1`…`_5` are returned. **Rerun with Google Books** (F-09), same
   sample, same thresholds, using a structured `intitle:`/`inauthor:` query; also
   measure each series volume's page count from Google Books (target ≥ 70%, as in
   item 2). The results decide D-08: Google Books alone if every target is met.
2. Series via Audible: for the 25 series titles, the series name is correct, and
   the book's number (from `sequence`) is correct, for ≥ 80%; each volume gets a
   page count for ≥ 70%. The spike took page counts from Open Library; under D-08
   they come from Google Books, measured in item 1's rerun.
3. OverDrive Thunder: the ebook `format=` list
   `ebook-overdrive,ebook-epub-adobe,ebook-kindle,ebook-kobo,ebook-epub-open,ebook-pdf-adobe`
   returns owned/available/wait for a known library and known titles (measured
   2026-12-06 at `lapl`; an unknown id returns HTTP 400, so a unit test pins the
   list).
4. Libby deep link: the search URL segment for ebooks is `books`
   (`/scope-auto/books/`), measured 2026-12-06; `ebooks` is silently ignored by
   Libby, which then shows every format.
5. Libby exports: the JSON timeline's `cover.format` value for ebooks (expected
   `ebook`); whether the CSV export carries any format signal.
6. Supabase email templates: `{{ .Data.signup_brand }}` renders in a test project
   (D-14).
7. Catalogue usage terms and limits for server-side use. Google Books: record
   the key's daily and per-minute quota from Google Cloud Console and the
   attribution the terms require. Open Library (measured: 1 req/s, or 3 req/s
   for requests that identify themselves) matters only if D-08 adds it for a
   field; then set a `User-Agent` naming StoryLib and a role contact address Em
   chooses (F-11), never a personal address.
8. Kindle guide (D-11), run by Em because it needs an Amazon login (F-12): the current URL of Amazon's *Manage Your Content and
   Devices* book list, and that copying its visible list into **Paste a list**
   yields correct titles for a 20-book sample (≥ 90% identified).

If the Google Books rerun of item 1 misses a target, apply D-08: Open Library
is added for that field only (its item-1 numbers are already recorded), and if
Google Books misses the top-3 search target itself, stop and ask Em. Item 2 has
passed; if a later rerun of it misses a threshold, Hardcover's API (F-10) is the
series fallback, tested on the same sample. Record every number.

**Spike results, 2026-12-06** (`docs/ebook-sources-spike.md`): item 1 (Open
Library) passed except covers (86–88%); Em has since chosen Google Books alone
(D-08), so the Google Books rerun (F-09) is required, and R4-02's catalogue work
waits for it; item 2 passed; items 3, 4, 6 and 7 passed with the corrections
written into items 3, 4 and 7 above; item 5 is partly confirmed (the CSV has no
format column; the JSON `cover.format` value comes from a third-party parser, not
a real export) and is pending (F-13); item 8 is pending (F-12). R4-02 and R4-03
may proceed for everything except the catalogue calls themselves.

**Two calibrations finish R4-00:**
- **Crowd thresholds (P-113, R3-05).** Measure how far the catalogue's ratings
  (D-08) run below Audible's on the same titles (Open Library: 0.46★, spike 1c;
  Google Books: measured in the rerun). Set each
  **absolute** ebook threshold (R3-05) to the audiobook value minus the measured
  offset, rounded to 0.1 (with an offset of 0.46: 3.8 → 3.3, 4 → 3.5, 4.5 → 4.0);
  relative thresholds are not calibrated. Then check on a **held-out** 50-title sample (not
  `docs/ebook-sources-sample.csv`, titles with both an Audible and a catalogue
  rating) that each ebook threshold applied to the catalogue ratings
  selects within ±10 percentage points of the share the audiobook threshold
  selects from the Audible ratings of the same titles. Record the values in
  `ebook.js` and the spike doc.
- **Genre mapping.** An ebook subject mapping (Google Books categories →
  `GENRE_PATTERNS` groups), validated on the same held-out sample at ≥ 70%
  exact. The spike measured 38% with the audiobook patterns on Open Library
  subjects. Until a mapping
  passes, StoryLib leaves genre unset on auto-fill, as AudioLib does when
  Audible has none.

**R4-01 `kind` on the metadata API.** The client functions in
`src/lib/metadata.js` add `&kind=<kind>`; `handleMetadataRequest` reads it. Missing
`kind` = `audiobook` (every existing client) — no warning, no behaviour change.
Unknown `kind` → 400.

**R4-02 Ebook provider.** `searchBooks(q, limit, "ebook")`,
`seriesVolumes(id, "ebook")` and `libbyAvailability(key, title, author, "ebook")`
implement D-08 and the spike's findings, returning the same result shape as the
audiobook path (`asin` null; `narrator` and `duration_minutes` null;
`page_count` set; `public_rating` `{ average, count, polarizing }` or null, and
null when the catalogue has fewer than 10 ratings; `series` `{ asin, title,
position }` where `asin` is an opaque series id). Search uses the catalogue chosen
under D-08 (Google Books' structured `intitle:`/`inauthor:` query; Open
Library's `title=`/`author=` only for a field D-08 assigns it). The rules, from the spike:

- **Volume identity.** Ebook series volumes carry `id` = the Audible product
  ASIN, used only as a list key, and `asin: null`, because an Audible ASIN
  identifies the audiobook, not the ebook. `BookForm.jsx` and `SeriesModal.jsx`
  key, check, select and dedupe volumes by `config.series.volumeKey` (`asin` for
  audiobooks, unchanged; `id` for ebooks). Saved ebook rows have `asin: null`.
- **Numbering.** `position` comes from the Audible relationship's `sequence` (a
  number), not `sort`. The audiobook path is unchanged.
- **Non-volumes.** Drop entries whose `sequence` is missing or a range (`1-8`
  marks a box set), and entries whose title matches box set / collection / audio
  collection / dramatisation patterns; duplicates by cleaned title keep the
  first. Placeholder titles ("Untitled …") are dropped by title as well.
- **Title cleaning.** Titles drawn from Audible strip a trailing parenthetical
  and a trailing `: <series>, Book N` before display, storage and the
  catalogue lookup (`cleanAudibleTitle`, from
  `scripts/spike/02b-series-rescore.mjs`).
- **Translations.** When the matched work's first author has no Latin letters,
  use the author the user typed (search) or the Audible author (series); never
  write a non-Latin author name over a Latin one.
- **Time budget.** `api/metadata.js` allows 30 s. Per-volume page lookups for a
  series run within the catalogue's rate limit (R4-00 item 7) and stop at 20 s; volumes not reached
  return `page_count: null`, and Refresh metadata fills them later.
- **Shared upstream.** Ebook availability uses the same 24 h client cache and
  40-per-visit cap as audiobooks, because both apps call OverDrive from the same
  servers (R8-05 smoke checks AudioLib's Libby chips).
- **Series on search results** (P-35 shows series in the result list). An
  ebook search makes one Audible catalogue search with the same query, in
  parallel with the search source; a search result gets `series` when its
  cleaned title and first author match an Audible product's (the spike's item-2
  matcher), and none otherwise. That is two upstream calls per search, never one
  per result.
- **Upstream failures.** A failed, timed-out or 5xx ebook upstream takes
  today's path: HTTP 502 with `Cache-Control: no-store`, and the client shows
  the same error and empty states it shows for an Audible failure. An HTTP 429
  from Open Library or Google Books is retried once after its `Retry-After`
  (only if that is ≤ 2 s), then treated as a failure. If the series lookup
  fails but the search source answered, the results return without `series`.
- **Caching and rate.** Ebook search and series responses carry the same CDN
  cache header as audiobook ones (`CACHE_CATALOGUE`), so repeated queries from
  all users don't reach the catalogue again; the client's existing search
  debounce applies unchanged.
- **Secrets.** `GOOGLE_BOOKS_API_KEY` is read only in `api/_lib/metadata-core.js`
  on the server; it never appears in a response, a client bundle or a log line.
  A unit test asserts no response body contains it.
- **Response time (call).** On the 50-title sample, measured from the server,
  ebook search answers within 3 s at the 90th percentile; recorded in the spike
  doc. AudioLib's search time is not affected (separate code path).

> Given `kind` absent or `audiobook`
> When search, series and availability URLs are built
> Then they are byte-identical to the R0 snapshot
> Test: `test/invariance.test.js`

> Given `kind=ebook` and stubbed upstream responses
> When each endpoint runs
> Then it returns the normalised shape with `page_count`, and the OverDrive call
> uses the ebook format list
> Test: `test/metadata-core.test.js` — "ebook search", "ebook series", "ebook
> availability", "unknown kind is rejected", "ebook format list pinned", "series
> drops box sets", "series numbers from sequence", "series stops at 20 s",
> "non-Latin author not written", "rating null under 10", "search attaches
> series by title and author", "upstream failure returns 502 no-store", "429
> retried once", "series failure keeps results", "API key never returned"

**R4-03 Ebook importers.** Goodreads parser reads "Number of Pages" into
`page_count` (dropped for audiobooks by `cleanFields`); Libby JSON filter takes
`config.libby.timelineFormat` (`ebook`; unverified until a real export is
checked (F-13), so the guide doesn't promise it); a Libby **CSV** into an ebook library
always goes through the import preview (it imports directly today), so borrowed
audiobooks can be unticked; `detectImportFormat` results for Audible files are
refused under the ebook config with the D-11 message. On the ebook config,
Refresh metadata and import enrichment are paced to stay within the
catalogue's quota (R4-00 item 7; if D-08 adds Open Library for a field, ≥ 1 s
between its lookups, or ≥ 0.34 s with the F-11 `User-Agent`); the audiobook
pacing (180 ms) is unchanged, and Audible requests keep today's `User-Agent`.

*Rollback:* revert. No client sends `kind=ebook` yet.

## R5 — Schema (additive) and kind-aware library lists

**R5-01 Migration** `supabase/migrations/<ts>_ebooks.sql`, applied with the
Supabase MCP to the production project "Library" (memory: Supabase migrations):

```sql
alter table public.profiles add column kind text not null default 'audiobook';
alter table public.profiles add constraint profiles_kind_check
  check (kind in ('audiobook', 'ebook'));

alter table public.books add column page_count int;
alter table public.books add constraint books_page_count_check
  check (page_count is null or page_count > 0);

alter table public.reading_goals drop constraint reading_goals_goal_type_check;
alter table public.reading_goals add constraint reading_goals_goal_type_check
  check (goal_type in ('books', 'hours', 'pages'));

alter table public.feedback add column brand text;
alter table public.feedback add constraint feedback_brand_check
  check (brand is null or brand in ('audiolib', 'storylib'));

-- Library names unique per account and kind (P-112, A.3-1). The new constraint
-- keeps the old name: mcp-scope.js maps `profiles_account_id_name_key` to its
-- error message, so AudioLib's MCP error text is unchanged.
alter table public.profiles drop constraint profiles_account_id_name_key;
alter table public.profiles add constraint profiles_account_id_name_key
  unique (account_id, kind, name);
```

Before applying, confirm the production constraint's name with
`select conname from pg_constraint where conrelid = 'public.profiles'::regclass`.
If it differs, use the production name in both statements.

No new tables (so the default-grants trap in `20260603000050_grants.sql` doesn't
apply). The new columns inherit the existing table-level grants, so `anon` can
read `profiles.kind` for share pages and `authenticated` can write it. Confirm
both on the local stack with `npm run test:integration` before production (the
"missing GRANTs" trap in memory).

**R5-02 Code.** `createProfile(name, ageGroup, kind)` sends
`kind = brand.defaultKind`. `App.jsx` filters `profiles` to the brand's kind for
the switcher, Settings select, delete guard and default selection;
`default_profile_id` is used only when its kind matches. `seed-local.mjs`
captures and inserts `kind` and `page_count`. The MCP profile lookup selects
`kind`. `ContactModal` writes `brand` only when it is not `audiolib`
(`scripts/test-integration.js` gains the case "feedback brand": an AudioLib
insert stores NULL, a StoryLib insert stores `storylib`; P-33).
`admin-core.js` and `listFeedback` take the brand's kind and filter counts and
feedback by it (A.3-5). Nothing in the app ever updates `profiles.kind`, and the
MCP `update_library` tool's allowlist (name, age_group) stays as it is.

**R5-03 Keep the default for now.** The `kind` default stays until R9 (SCHEMA
follow-up below): AudioLib clients from before R5 don't send `kind`, and the
default is what keeps them correct.

> Given production data cloned locally (`npm run db:clone-prod`)
> When the migration runs
> Then every existing profile has `kind='audiobook'`, every existing book has
> `page_count` NULL, no other value changes (row-by-row hash before vs after), and
> `/share/<id>` still reads as `anon`
> Test: `scripts/verify-ebooks-migration.mjs` (new), run before applying to
> production

> Given an audiobook-only account on audiolib.io
> When the app loads
> Then the switcher, Settings and delete guard behave exactly as before
> Test: CI `invariance`; e2e

> Given one account
> When it creates an audiobook library "My Library" and then an ebook library
> "My Library", then a second ebook library "My Library"
> Then the first two succeed and the third is refused with "A library with that
> name exists" (and the MCP `update_library` message is unchanged)
> Test: `scripts/test-integration.js` — "library name unique per kind" (P-112)

**R5-04 Mechanisms on an ebook library.** `scripts/test-integration.js` runs its
existing round trip (status side effects, re-read logging, snapshots, rejected
recommendations) a second time against a `kind='ebook'` profile, and the
integration job runs on PRs that touch `supabase/`, `src/lib/db.js` or
`api/_lib/mcp-*` as well as nightly (P-105…P-108).

*Rollback:* revert the code PR. The columns stay (additive).

## R6 — StoryLib app, complete, preview-only

Everything a StoryLib user sees, reachable only via `?app=storylib` on localhost
and preview deployments (INV-3).

**R6-01 Brand.** `src/brand/storylib.js`: name "StoryLib", domain "storylib.io",
`titleSuffix` "StoryLib.io", `recommenderName` "StoryLib", affiliate disclosure
"As an Amazon Associate, StoryLib.io earns from qualifying purchases.",
`defaultKind` "ebook", MCP identity (name `storylib`, title "StoryLib", website,
description "One ebook library: what you have read, loved, abandoned, and want
next.", StoryLib icons).

**R6-02 Ebook config and strings.** `src/kinds/ebook.js`, `ebook.strings.js`
covering every key (D-21; Part C rows). Fields: shared + `page_count` (`type
int`, label "Pages", form control `number`, card slot `length`, csv aliases
`["page_count","pages","number of pages","num pages"]`, exportable,
MCP-writable). No secondary creator. Effort: pages; `format(n)` → `"12,345
pages"`; `short` → `"320 pages"` (card) / `"320 p"` (list column); buckets per
P-17. Links: Kindle (D-05). Libby: spike values. Metadata: `kind=ebook`. Prompts:
ebook wording (P-54, P-55, P-63, P-81). Goal type `pages`.

**R6-03 StoryLib-only components.** `KindlePromo` (D-06 copy: title "Find this
book on Kindle"; body "“<title>” — read it on Kindle. New to Kindle Unlimited?
Start a free trial and read from millions of titles."; primary "Find it on
Kindle" (Kindle link with tag); secondary "I'm a Kindle Unlimited subscriber");
ImportGuides ebook set (Kindle: "Kindle has no library export. Open Manage Your
Content and Devices on Amazon, copy your book list one page at a time, then use
Paste a list — the librarian sorts out the titles." with the URL and steps
verified in spike item 8; Libby: the P-79 wording);
StoryLib `Landing` (same sections and layout as AudioLib's, ebook copy,
Kindle, catalogue cover art); Login tagline and shared-account note (D-13).

**R6-04 Ebook-specific rules.** Goal setter/ring in pages; Stats with two top
lists; list view without narrator column; BookForm without narrator, with Pages;
series panel showing pages; Up Next rows showing pages; share page per D-16:
on a production host, a library whose kind belongs to the other brand redirects
to that brand's domain when `brandConfig(other).live` is true (set for StoryLib
in R8), and otherwise shows the existing "Library not found" screen;
on non-production hosts the share page takes its brand from the library's
kind (D-16), so preview and localhost share links (which carry no `?app=`, and
open "Preview →" in a new tab without the session's brand) render correctly;
"Add to my library" for a viewer with no library of that kind shows the D-16
message; `mcp_promo_dismissed_at_ebook`; `kindle_unlimited_subscriber`;
`kindle_promo_day`; Admin per P-96 (shared-settings copy).

**R6-05 Favicons and icons.** `public/hosts/storylib/favicon.svg` (book glyph,
blue `#3b82f6` on `#18181b`, same frame as AudioLib's), plus
`apple-touch-icon.png` (180), `icon-512.png` and `favicon.ico` (a 32×32 PNG
wrapped in an ICO header), rendered from the SVG by a Playwright script committed
as `scripts/render-icons.mjs`.

**R6-06 Dual-brand e2e.** CI runs `coverage.mjs` and `mobile-audit.mjs` as a
matrix over `UI_TEST_BRAND: [audiolib, storylib]` against `localhost:5173`. The
stubbed `/api/metadata` serves ebook fixtures when `kind=ebook`. Copy assertions
read expected text from the active strings file. New steps covering P-rows that
lack one: `add-book-search`, `add-entire-series`, `goal-set`,
`library-switcher-kind`, `share-signed-out`, `share-add-to-my-library`,
`kindle-promo`, `import-goodreads-ebook`, `audible-file-refused`, `refresh-metadata`,
`admin-tab` (setup sets `accounts.is_admin` for the throwaway account on the
local stack). New steps are appended after the existing ones (R0-02).

**R6-07 Leak check.** On every captured StoryLib page (all e2e steps, both
viewports), the visible text **and** every `aria-label`, `title`, `placeholder`
and `alt` attribute MUST NOT match
`/\b(listen|listened|listening|listener|listens|audiobooks?|narrat\w*|audible|AudioLib|hours?|runtime)\b/i`,
except the allow-listed entries: the shared-account note on Login (names
AudioLib), the refused-Audible-file message, the D-16 "Create an AudioLib
library" message, StoryLib Admin's shared-settings and delete-user copy (P-96),
and the `alib_` token prefix on the tokens screen (D-12). The allow-list lives in the test
with a reason per entry. ("hours" appears in shared copy nowhere today; it is
audiobook-only.)

**R6-08 Colour check.** On every captured StoryLib page, no element's computed
`color`, `background-color`, `border-color`, `fill` or `stroke` equals any amber
accent value (`#fffbeb #fef3c7 #fde68a #fcd34d #fbbf24 #f59e0b #d97706 #b45309`),
except the lukewarm warning note and the mockup's window dots (allow-listed by
selector).

**R6-09 Parity check.** `test/parity.test.js` reads `docs/parity-checklist.md`
and fails if any P-row lacks a named check or that check is missing from the
suite.

> Given `UI_TEST_BRAND=storylib`
> When `coverage.mjs` and `mobile-audit.mjs` run
> Then every step passes, R6-07 and R6-08 report nothing, and no mobile layout
> issue is reported that the audiolib run doesn't also report
> Test: CI e2e matrix

> Given the ebook strings file
> When compared to the audiobook strings file
> Then the key sets are equal and no value is empty
> Test: `test/kinds.test.js` (TEST-03 part 2)

> Given `UI_TEST_BRAND=audiolib`
> When `npm run test:invariance` runs
> Then 0 differences
> Test: CI `invariance`

*Rollback:* revert. Ebook libraries created on previews are test data only.

## R7 — MCP for StoryLib

**R7-01 Host-based identity.** `handleMcpRequest` resolves the brand from the
request host (`storylib.io` → storylib; anything else → audiolib) and serves that
brand's `SERVER_INFO`, `realm` in `WWW-Authenticate`, and `User-Agent`.

**R7-02 Kind-aware tools.** `TOOLS`, `PROMPTS` and `SERVER_INSTRUCTIONS` become
functions of `(brand, config)`. For the ebook config: descriptions use reading
vocabulary and "the ebook catalogue"; schemas are generated from the field list
(no narrator/duration; `page_count`); outputs use `page_count`, `pages_read`,
`pages_ever`/`pages_this_year`, `top_authors`/`top_genres` (no `top_narrators`),
`kindle_url`, `share_url` on `storylib.io`; `list_books`'s sort enum uses
`length` where the audiobook enum has `duration`; `renderTasteBlock` headings
`=== Reader profile ===`, `READING NOW`, and no narrators line;
`enrichFromCatalog` uses the ebook catalogue and stamps no `source`;
`get_series_volumes`/`add_series_volumes` keep the `series_asin` parameter name
(described as "series id"). Tool names do not change.

The full list of audiobook-specific MCP surfaces, each with its ebook form:
- `get_library.settings.audible_subscriber` → `kindle_unlimited_subscriber`;
- `list_books`: no `narrator` filter, and free-text search doesn't cover
  narrator;
- `get_stats.longest`: `{ title, pages }` in place of `{ title, duration }`
  (h/m);
- `add_series_volumes`: stamps no `source`, writes `page_count` (no narrator or
  duration), and follows the R4-02 volume rules (`asin: null`);
- the `source` enum in `add_books`/`update_books` omits `audible` for ebooks
  (`goodreads, libby, storygraph, other`); the database constraint
  `books_source_check` is unchanged, and the constraint help text in the
  ebook output doesn't name Audible;
- `check_availability`'s next step says "present the Kindle links on their own";
- `renderTasteBlock` and `SERVER_INSTRUCTIONS` per the list above.

**R7-03 Mismatch.** A token whose library kind ≠ the host brand's `defaultKind`
gets a 401 with `error_description` "This token belongs to a <Brand> library —
connect it at https://<domain>/api/mcp".

> Given an audiobook token at `audiolib.io/api/mcp`
> When `initialize`, `tools/list`, `prompts/list` run and every tool is called on
> the seed library
> Then responses are byte-identical to the R0 snapshots
> Test: `test/invariance.test.js`, `test/mcp-core.test.js` (unchanged)

> Given an ebook token at `storylib.io/api/mcp`
> When the same calls run
> Then they match `test/fixtures/ebook/` snapshots and contain none of the R6-07
> words
> Test: `test/mcp-ebook.test.js`

> Given an ebook token at `audiolib.io/api/mcp`
> Then the response is 401 naming `https://storylib.io/api/mcp`
> Test: `test/mcp-ebook.test.js` — "kind mismatch"

**R7-04 Scope unchanged.** `mcp-scope.js` changes only to pass the kind config
to `cleanFields`; TEST-09 unchanged; table allowlist unchanged.

## R8 — storylib.io on the shared host (soft launch)

Prerequisites: F-02 (domain), F-03 (Supabase URLs), F-04 (Google OAuth origins),
F-05 (Amazon Associates site), F-06 (email templates).

**R8-01 Entries.** Rename `index.html` → `audiolib.html` (content unchanged;
no brand meta, since `audiolib` is the default brand); add `storylib.html` with
`<meta name="app-brand" content="storylib">`, StoryLib title, description,
canonical, `og:*`, JSON-LD, icons, and **`<meta name="robots"
content="noindex">`** for the soft launch. A dev middleware maps
`/` and SPA paths to `audiolib.html`, or `storylib.html` with `?app=storylib`.

A single Vite build with two HTML inputs can split shared code into extra
chunks and add `<link rel="modulepreload">` tags to `audiolib.html`, which
would break A.3-2 ("identical apart from asset hashes"). Before merging, build
both ways and diff the built `audiolib.html` against today's built
`index.html` with hashes normalised. If the diff shows anything but hashes,
build the two entries in two passes instead (`npm run build` runs
`vite build` for `audiolib.html`, then a second `vite build` for
`storylib.html` with `emptyOutDir: false`), so AudioLib's output comes from a
single-entry build as today.

**R8-02 Host files.** Move `public/robots.txt`, `sitemap.xml`, `favicon.svg`,
`favicon.ico`, `apple-touch-icon.png` and `icon-512.png` to
`public/hosts/audiolib/` (bytes unchanged); add StoryLib's set (robots with
`Disallow: /` during soft launch) under `public/hosts/storylib/`.

**R8-03 Rewrites** in `vercel.json`, order exactly:

```json
{ "rewrites": [
  { "source": "/v1/:path*", "destination": "/api/v1/:path*" },
  { "source": "/robots.txt",  "has": [{ "type": "host", "value": "storylib.io" }], "destination": "/hosts/storylib/robots.txt" },
  { "source": "/sitemap.xml", "has": [{ "type": "host", "value": "storylib.io" }], "destination": "/hosts/storylib/sitemap.xml" },
  { "source": "/:file(favicon.svg|favicon.ico|apple-touch-icon.png|icon-512.png)", "has": [{ "type": "host", "value": "storylib.io" }], "destination": "/hosts/storylib/:file" },
  { "source": "/robots.txt",  "destination": "/hosts/audiolib/robots.txt" },
  { "source": "/sitemap.xml", "destination": "/hosts/audiolib/sitemap.xml" },
  { "source": "/:file(favicon.svg|favicon.ico|apple-touch-icon.png|icon-512.png)", "destination": "/hosts/audiolib/:file" },
  { "source": "/share/:path*", "has": [{ "type": "host", "value": "storylib.io" }], "destination": "/storylib.html" },
  { "source": "/share/:path*", "destination": "/audiolib.html" },
  { "source": "/(.*)", "has": [{ "type": "host", "value": "storylib.io" }], "destination": "/storylib.html" },
  { "source": "/", "destination": "/audiolib.html" }
]}
```

The last rule rewrites only `/`, so every other unknown path on audiolib.io stays
a 404, as today (INV-1(i)); the catch-all applies only on storylib.io.

AudioLib's icon URLs are unchanged (the MCP `SERVER_INFO` icons and
`audiolib.html` keep pointing at them). `www.storylib.io` redirects to the apex
(Vercel domain settings). Before merging, test on a preview deployment that `/`,
`/signin`, `/share/<id>`, `/robots.txt`, `/sitemap.xml`, each icon URL,
`/api/metadata?q=dune`, `/api/mcp` (POST) and `/v1/messages` answer correctly;
then after merge, on both production hosts. A `*.vercel.app` preview URL never
matches `host = storylib.io`, so it tests only the AudioLib rules. To test the
StoryLib rules before merge, storylib.io is first assigned to the R8 branch's
preview deployments (Vercel → Domains → assign to Git branch, F-02), the same
URL list is run against it, and only then is the domain moved to production.
The soft-launch `noindex` and `Disallow: /` are already in place, so this does
not break INV-3's intent.

**Fallback, same project** (if host-conditioned rewrites misbehave in the
preview test): a root `middleware.js` (Vercel Routing Middleware) that rewrites
by host before the filesystem is consulted, mapping the same paths to the same
destinations. One project, one deployment (INV-4). Record the reason in the PR.

**R8-04 Auth.** On StoryLib only, `Login.jsx`'s `signUp` call passes
`options: { emailRedirectTo: window.location.origin, data: { signup_brand:
"storylib" } }`, so the confirmation link returns to storylib.io and the email
can be branded (D-14). AudioLib's `signUp` call stays exactly as it is (no
options: its links keep going to the Site URL, audiolib.io). OAuth and
password-reset `redirectTo` already use `window.location.origin` and need no
change once F-03/F-04 are done.

**R8-05 Production verification (soft launch).**

> Given storylib.io attached
> When each URL in R8-03 is requested on both hosts (`curl -sI` and a no-JS
> social preview fetch)
> Then each returns its own brand's file or entry; audiolib.io returns bytes
> identical to before R8 for `/robots.txt`, `/sitemap.xml` and each icon URL,
> and its `/` HTML is identical apart from asset hashes; every path in the R0-01
> route baseline returns the same status and content type on audiolib.io
> (`/signin`, `/login` and `/no-such-page-xyz` still 404)
> Test: `scripts/verify-hosts.mjs` (new; captures the audiolib.io bytes before
> the R8 deploy and compares after), output saved to the PR

> Given a fresh Google account and a fresh email account
> When each signs up and signs in on storylib.io
> Then sign-in completes on storylib.io, an ebook library can be created, and
> the email (if D-14 passed) is StoryLib-branded
> Test: manual checklist in the PR, owner Em (F-07)

> Given the branching templates pasted into the hosted project (F-06)
> When a password reset is requested for an AudioLib account with no
> `signup_brand`
> Then the received email's HTML body equals the R0-08 export rendered for that
> account, apart from the token and link values (INV-1(h) on the hosted
> project, not only the local stack)
> Test: manual check in the PR, owner Em (F-07)

> Then the AudioLib smoke check (E.0) passes on audiolib.io, including Libby
chips still populating (OverDrive is now called for both apps, RA-5)

## R9 — Launch and close-out

**R9-01** Remove `noindex` and the soft-launch `Disallow`; StoryLib sitemap lists
`https://storylib.io/`. Em submits it in Search Console (F-08).

**R9-02 Drop the `kind` default**, when both hold: R5-02 has been in
production for at least 14 days (so browser tabs still running a pre-R5 bundle
have reloaded), and a search of `src/`, `api/`, `scripts/` and `test/` shows
every insert into `profiles` sends `kind`. While the default exists, a missing
`kind` can't be detected from the data, so the check is on the code, not the
rows:
`alter table public.profiles alter column kind drop default;`

> Given the default dropped
> When an insert into `profiles` omits `kind`
> Then it fails
> Test: `npm run test:integration` — new case. Update every other profile
> insert first: `scripts/test-integration.js`, `scripts/seed-local.mjs`, and any
> fixture that creates profiles.

**R9-03 Run the Definition of Done (Part G.1)** and record results in
`docs/parity-checklist.md`.

**R9-04** Update `README.md`, `to-do.md` (add: AudioLib's Libby guide says ebooks
are skipped, but the CSV export can't be filtered; `identifyBook` in `ai.js` is
unused; McpTokens says "Claude should list 20 tools" but there are 21; series
numbers on AudioLib come from Audible's `sort`, not the book number; `/v1/messages`
relays requests with no authentication or origin check; Admin counts fetch every
row without paging, so they go wrong past PostgREST's `max_rows`), and the memory
notes. None of these is fixed under this plan (E2).

## Not in scope

- Cross-app features: seeing or linking the other app's libraries (D-19).
- Operator scripts in `scripts/` that call Audible (`refresh-metadata.js`,
  `backfill-covers.js`, `migrate-legacy.js`): they stay audiobook-only. StoryLib
  users have the in-app Refresh metadata (P-84).
- Re-branding the Google consent screen (D-13).
- A social-card image (`og:image`), which AudioLib doesn't have either.
- Localisation. StoryLib is English-only and uses the US Amazon store
  (amazon.com, the same affiliate tag), as AudioLib does. Numbers it formats
  (page counts, totals) use `en-US` grouping ("12,345 pages") whatever the
  browser locale, so tests are deterministic. Non-English works are handled
  only as far as R4-02's translations rule; Libby works with any library code,
  as today.

---

# Part F — Owner tasks (Em)

| ID | Task | Needed by |
|---|---|---|
| F-01 | Add the `invariance` CI job (and later the e2e matrix jobs) to branch protection's required checks | end of R0, R6 |
| F-02 | Confirm/buy **storylib.io**; add it (and `www.`) to the Vercel project, first assigned to the R8 branch for the pre-merge host test (R8-03), then to production | R8 |
| F-03 | Supabase → Auth → URL configuration: add `https://storylib.io/**` to the redirect allow-list (Site URL stays audiolib.io) | R8 |
| F-04 | Google Cloud OAuth client: add `https://storylib.io` to authorised JavaScript origins and `storylib.io` to authorised domains | R8 |
| F-05 | Amazon Associates: add storylib.io to the account's website list (required before Kindle affiliate links go live) | R8 |
| F-06 | Step 0: export today's hosted auth email templates into `supabase/templates/audiolib/` (R0-08). Then: paste the branching templates the agent prepares (D-14) into Supabase → Auth → Email templates | R0 (step 0), R8 |
| F-07 | Run the R8 sign-in checklist with a fresh Google account and a fresh email, and the AudioLib password-reset email check (R8-05) | R8 |
| F-08 | Submit `storylib.io/sitemap.xml` in Google Search Console | R9 |
| F-09 | Create a Google Books API key and add it to Vercel env (`GOOGLE_BOOKS_API_KEY`). **Required**: Google Books is the chosen ebook catalogue (D-08), and the rerun on this key decides whether it is enough alone | R4 |
| F-10 | Only if series ever falls back to Hardcover (R4-00): create a Hardcover API token and add it to Vercel env (`HARDCOVER_TOKEN`). Not needed today (series passed) | R4, if needed |
| F-11 | Only if D-08 adds Open Library for a field: choose a role contact address (not a personal one) for StoryLib's Open Library `User-Agent` | R4, if needed |
| F-12 | Run spike item 8: copy one page of Kindle's *Manage Your Content and Devices* list into Paste a list on a preview deployment, and record the URL, steps and how many of 20 titles were identified | R4 (before R6-03) |
| F-13 | Close spike item 5: export a real Libby timeline as JSON and as a spreadsheet (CSV), and record the `cover.format` value on ebook entries and whether any CSV column (including `Details`) shows the format. Until then `config.libby.timelineFormat` stays unverified and the guide doesn't promise ebook filtering | R4 (before R4-03 ships) |

---

# Part G — Measuring done, and the audit log

## G.1 Definition of done

StoryLib is done when **all** of these are true, each measured as stated:

| ID | Criterion | Measure |
|---|---|---|
| DOD-1 | Every parity row has a passing check | `test/parity.test.js` green; `docs/parity-checklist.md` shows all 113 P-rows ✓ with the check name |
| DOD-2 | StoryLib passes the whole suite | CI e2e and mobile matrix green for `storylib`; `npm test` green |
| DOD-3 | No audiobook vocabulary leaks into StoryLib | R6-07 leak check: 0 findings across all captured pages; R7 ebook MCP snapshots contain none of the words |
| DOD-4 | StoryLib is blue, not orange | R6-08 colour check: 0 findings |
| DOD-5 | AudioLib is unchanged | `test:invariance` vs `ebooks-baseline`: 0 text and 0 pixel differences (beyond recorded per-shot tolerances); all R0 snapshots identical; TEST-09 fixture unchanged; every pre-existing test green with only the edits INV-1(c) allows; R8 host bytes and route statuses identical (`verify-hosts.mjs`); auth emails without `signup_brand` byte-identical to the R0-08 export |
| DOD-6 | AudioLib stayed live and working throughout | Every release's E.0 smoke check recorded as passed in its PR; Vercel runtime errors on audiolib.io for the 7 days after R9 show no new error signature (compare `get_runtime_errors` against the 7 days before R0) |
| DOD-7 | StoryLib works in production | R8-05 checks pass on storylib.io; a real ebook library is created, a book added via search, a series added, a hold recorded, a recommendation run, stats shown with a pages goal, a share link opened signed out, and an MCP client connected at `storylib.io/api/mcp` and answered `get_taste_profile` |
| DOD-8 | Differences are exactly the documented ones | Each DIFF-01…13 has a test asserting it, and the leak/colour allow-lists contain only entries traceable to a DIFF or D row |
| DOD-9 | Data is safe | `verify-ebooks-migration.mjs` row-hash check passed before production; `kind` default dropped (R9-02) and its test green |

## G.2 Audit log (review against Em's expectations)

Review method: for each expectation E1–E5, trace every requirement and check for
gaps; then check the plan for internal contradictions; then check that an agent
could act on each release without asking a question. Findings are listed with
their resolution, all already applied to the text above.

**Pass 1 — findings and resolutions**

| # | Finding | Resolution |
|---|---|---|
| 1 | Series lookup had no ebook source (E1) | D-08: Audible series graph matched by title/author + Open Library volumes; measurable spike thresholds; fallback named |
| 2 | Kindle Unlimited promo copied from Audible would falsely say every book is free (E1, honesty) | D-06 honest wording; R6-03 exact copy |
| 3 | Sky "reading" chip vs blue accent "recommended" chip nearly identical → degraded StoryLib (E3) | D-04 info token: sky for AudioLib, cyan for StoryLib (measured; teal was rejected as too close to emerald); R1-01, P-24 |
| 4 | Hard-coded amber values (`#f59e0b` in SeriesModal, `accent-amber-500` in PublicProfile, favicon) would leak orange (E4) | R1-01 replacements; R6-05 StoryLib icons; R6-08 colour check |
| 5 | Google consent screen can't be branded per app without changing AudioLib's (E2 vs E3 conflict) | D-13: E2 wins; documented as DIFF-12; StoryLib login explains the shared account |
| 6 | Auth emails are one template for both (E3) | D-14 conditional on user metadata; AudioLib output identical when absent; spike + fallback |
| 7 | MCP `share_url` and `MCP_URL` hard-coded to audiolib.io (E1) | R1-03 brand values; R7-02 |
| 8 | Deleting the "last library" guard and default-library selection would count the other app's libraries (E1/E2) | R5-02 filters by brand kind; AudioLib behaviour unchanged for audiobook-only accounts |
| 9 | Goodreads exports have page counts; ignoring them weakens StoryLib imports (E1) | R4-03 reads "Number of Pages"; `cleanFields` drops it for audiobooks so AudioLib writes are unchanged (TEST-09) |
| 10 | Libby CSV export has no format column, and AudioLib's guide claims ebooks are skipped (pre-existing inaccuracy) | Spike item 5 decides StoryLib's wording; AudioLib copy left untouched (E2) and the inaccuracy recorded in `to-do.md` (R9-04) |
| 11 | An ebook token used at audiolib.io would present AudioLib identity with ebook data | D-12 / R7-03 refuse with the right URL |
| 12 | Feedback couldn't tell the apps apart | D-17 nullable `brand`; AudioLib writes nothing |
| 13 | Amazon Associates requires each site to be listed | F-05 before R8 |
| 14 | `kind` default could hide forgotten writes | R9-02 drops it after one release, with a test |
| 15 | "No change to AudioLib" needed a precise, testable definition | INV-1 (a)–(g) (now (a)–(i), pass 6) + A.3 exhaustive exception list + R0 baselines |

**Pass 2 — contradiction check**

- INV-1 vs schema changes: resolved by INV-1(g) and A.3-1 (additive, invisible).
- INV-1 vs entry rename: A.3-2 requires byte-identical served HTML except asset
  hashes; R8-05 measures it.
- E3 "nearly identical" vs removed narrator panel: allowed by E1's
  format-specific exception; DIFF-02 lists it; DOD-8 tests it.
- D-02 (kind per library) vs D-16 (share page brand from kind, not host):
  consistent; D-16 adds a redirect so host and kind agree in production.
- R5-03 keeps the `kind` default while R9-02 drops it: sequential, with the
  condition stated.
- R3-03 renames stats internals while INV-1(e) requires byte-identical MCP
  output: resolved by keeping `minutesEver`/`minutesYear` for the audiobook config.

No open contradictions.

**Pass 2b — second review, against the code (findings and resolutions)**

| # | Finding | Resolution |
|---|---|---|
| 16 | Teal (first choice for StoryLib's info hue) measured ΔE 4 / 9 from the emerald READ/available chips | Cyan (≥ 9.9 / ≥ 20 against every chip hue); D-04, DIFF-01, P-24 |
| 17 | StoryLib email sign-up sent no `emailRedirectTo`, so confirmation links would land on audiolib.io | R8-04 passes it on StoryLib only; AudioLib's call unchanged |
| 18 | Vercel serves real files before rewrites, so the host rewrite for `/favicon.svg` would never fire | All icon files move under `public/hosts/*` with rewrites for both hosts (A.3-3, R8-02/03) |
| 19 | The two-project fallback contradicted INV-4 and Em's architecture decision | Fallback replaced with Routing Middleware in the same project |
| 20 | `<meta name="app-brand">` in `audiolib.html` would break "byte-identical HTML" | Meta only in `storylib.html`; AudioLib is the default brand |
| 21 | Admin is part of AudioLib: StoryLib feedback and ebook counts would change it | Per-brand filtering of counts and feedback (D-17, R5-02); the account list exception stated in A.3-5 |
| 22 | The leak check read only visible text; "Start listening to <title>" sits in an `aria-label` | Leak check covers `aria-label`, `title`, `placeholder`, `alt`; R2-02 moves them into strings |
| 23 | Inserting new e2e steps mid-run would shift later screenshots and fail the invariance job falsely | Steps matched by name; new steps appended or brand-gated (R0) |
| 24 | Preview deployments use the production database | INV-3 requires a dedicated test account and clean-up |
| 25 | "Kindle syncs to Goodreads" could not be stated as fact | D-11 now uses the paste importer, with spike item 8 verifying the Amazon page |
| 26 | Tailwind colours can't be computed under jsdom | R1-01 colour check moved to Playwright; R1-05 adds the component stack for text-level render tests |
| 27 | An ebook share link on audiolib.io before StoryLib is live would redirect to a domain that doesn't answer yet | Redirect only when the target brand is `live` (set in R8), else "Library not found" |
| 28 | Dropping the `kind` default would break scripts that insert profiles | R9-02 lists them to update first |
| 29 | The ebook Crowd empty state would point to an audiobook-only operator script | P-20 points to Settings → Refresh metadata; "Not in scope" lists the scripts |
| 30 | MCP `list_books` sort value `duration` is audiobook vocabulary | Ebook enum uses `length` (R7-02) |

**Pass 3 — completeness against the code**

Every file in `src/components/`, `src/lib/`, `api/_lib/`, `public/`,
`index.html` and `vercel.json` maps to at least one P-row or release requirement.
Checked specifically: `AudiblePromo` (P-75/R6-03), `ImportGuides` (P-79),
`PasteImport` (P-89), `ImportConfirm` `FIELD_LABELS` (R3-01), `UpdateConfirm`
(P-82), `ContactModal` (P-33), `Admin` (P-96), `McpTokens` (P-85), `UpNext`
icons (P-28), `Holds` tooltip (P-48), `HoldModal` (P-49), `SeriesModal` hex
(P-45), `Landing` mockup covers (P-90), `Login` (P-91), `PublicProfile` (P-93),
`stats.js` (P-67/R3-03), `libbyStatus.js` (P-25), `csv.js` (P-76/P-80),
`importBooks.js` (P-83), `importPipeline.js` labels (P-80), `ai.js` prompts
(P-54/P-81; `identifyBook` is unused and left alone), `metadata.js`/`metadata-core.js`
(P-97), `mcp-*.js` (P-99…P-104), `admin-core.js` (P-96), `index.css` (R1-01),
`main.jsx` (R1-02).

**Pass 4 — agent-executability**

Each release names its files, its requirements, an acceptance test per
requirement, and its rollback. Facts that can only be learned from live services
are in the R4 spike, each with a threshold and a written fallback, so no release
waits on a question. Dashboard work is isolated in Part F with the release that
needs it.

**Pass 5 — consistency sweep.** 111 P-rows numbered without gaps; 13 DIFF rows;
21 decisions; every R-, D-, F- and DIFF- reference resolves to a definition; no
stale references to superseded choices (teal, Goodreads sync, two projects).

**Self-review verdict (superseded):** the five passes above reported "clean".
The independent review found 34 issues the self-review had missed, mostly in
files it had skimmed (`mcp-tools.js`, `Admin.jsx`, `PublicProfile.jsx`) and in
behaviour that only shows against real data.

**Pass 6 — R4 spike and independent review (2026-12-06)**

Sources: `docs/ebook-sources-spike.md` ("Plan sections that must change") and
`docs/plan-review-2026-12.md`. Every finding is applied; where the review left a
choice to Em, the choice made is marked **(call)** and can be reversed.

| Finding | Resolution |
|---|---|
| MR-1 Library names unique per account across kinds | R5-01 constraint `unique (account_id, kind, name)`, same constraint name; A.3-1; P-112 |
| MR-2 Crowd thresholds set for Audible's scale | P-113, R3-05 `config.crowd`, R4-00 calibration; ratings stored only with ≥ 10 votes (P-56, R4-02) |
| MR-3 Hard-coded field lists outside R3-01 | R3-01 names all six; "no other file declares a field list" test |
| MR-4 MCP surfaces missing from R7-02 | R7-02 explicit list |
| MR-5 Libby CSV has no format column | P-79/P-80, R4-03: guide wording; ebook Libby CSV always previews |
| MR-6 Reset/email-change emails follow sign-up brand | D-14, DIFF-12 |
| MR-7 Paste importer truncates at 10,000 characters | D-11 "one page at a time"; P-89 says when it truncated |
| MR-8 Open Library rate limits and fake User-Agent | P-84, R4-03 pacing; R4-00 item 7 and F-11 User-Agent |
| MR-9 Unlisted strings | R2-02 names them |
| MR-10 `alib_` token prefix | D-12 keeps it; R6-07 allow-list |
| WR-1 `/signin`, `/login` are 404 on a direct load | P-01 AudioLib cell |
| WR-2 21 MCP tools, not 20 | P-101; AudioLib's "20 tools" copy recorded in R9-04, not fixed |
| WR-3 10 empty-state strings | P-20 |
| WR-4 Libby segment is `books` | P-50, R4-00 item 4 |
| WR-5 `ebook-kobo` format | R4-00 item 3 |
| WR-6 Sparkline point fill | P-45 |
| RA-1 Catch-all rewrite would turn AudioLib 404s into 200s | **(call)** option (a): AudioLib's routing kept exactly; R8-03 last rule rewrites only `/`; INV-1(i), R0-01 route baseline, R8-05 |
| RA-2 Admin settings and user deletion are shared | **(call)** StoryLib's Admin keeps the controls with copy saying they apply to both apps (P-96, A.3-5); AudioLib's copy unchanged. The alternative, hiding them on StoryLib, remains open to Em |
| RA-3 Two effort formulas | R3-03 keeps `effortWithRereads` and `effortFinished` separate |
| RA-4 Email templates not in the repo | R0-08 export, INV-1(h), F-06 step 0 |
| RA-5 Shared OverDrive upstream | R4-02 shared cache and cap; R8-05 smoke checks AudioLib's Libby chips |
| CB-1 Series volumes keyed by `asin` | R4-02 volume identity (`config.series.volumeKey`); P-37, P-47 |
| CB-2 Series page lookups exceed 30 s | R4-02 time budget (≤ 3 req/s, stop at 20 s) |
| CB-3 Preview share links; viewer with no library of the kind | D-16, R6-04 |
| CB-4 82 rows had no named check | R0-06 naming rules; R6-09 resolves them |
| CB-5 `source` enum contains "audible" | R7-02: ebook enum omits it; DB constraint unchanged |
| CB-6 Default library isn't user-settable | D-15 |
| CB-7 "Volume order" ambiguous | R4-00 item 2 |
| CB-8 Hardcover token had no owner task | F-10 |
| MT-1 Chip and sparkline colours untested | R1-01 `theme-check.mjs` |
| MT-2 First-paint check undefined | R1-02 `first-paint-brand` |
| MT-3 No feedback-brand integration case | R5-02 |
| MT-4 Mechanisms untested on an ebook library | R5-04 |
| MT-5 `sortGroupLabel` not exportable | R3-03 moves it to `src/lib/sorting.js` |
| Spike: covers 86–88% | D-08, R4-00 results, F-09 now required |
| Spike: translated books | R4-02 translations rule |
| Spike: genre mapping 38% | R4-00 calibration; genre unset until a mapping passes |
| Spike: series titles, box sets, numbering | R4-02 rules |
| Spike: Kindle test needs Amazon login | F-12 |
| Spike: Libby export format unverified | F-13; P-80, R4-03 |

Found while applying: `mcp-scope.js` maps the library-name constraint **by
name** to its error message, so R5-01 re-creates the constraint under the same
name.

Pre-existing AudioLib issues the review noticed (`/v1/messages` open relay,
Admin counts without paging, series numbers from `sort`) are recorded for
`to-do.md` in R9-04 and are not fixed under this plan (E2).

**Pass 7 — consistency sweep after pass 6.** 113 P-rows numbered without gaps;
13 DIFF rows; 21 decisions; F-01…F-13; INV-1 (a)–(i); every new R-, D-, F- and
P- reference resolves to a definition.

**Pass 8 — requirements checklist review (2026-12-07).** Checked against Karl
Wiegers' *Checklist for Requirements Specification Reviews* (organization and
completeness, correctness, quality attributes, traceability, special issues),
with each code citation checked against the repository. Line numbers,
constraint names, `TABLES`, prefs storage (JSON in `user_settings.settings`, so
no migration needed for the ebook prefs) and `reading_goals` scoping (per
library, so goals don't collide across apps) were confirmed correct. Findings:

| # | Checklist item | Finding | Resolution |
|---|---|---|---|
| CL-1 | Conflicts | INV-1(g) and A.3-1 allowed "one" constraint replacement; R5-01 replaces two (also `reading_goals_goal_type_check`) | INV-1(g), A.3-1 name both |
| CL-2 | Conflicts | A.3 said no exception is user-visible, but A.3-5 is visible to admins | A.3 intro reworded |
| CL-3 | Conflicts | INV-1(h) listed four auth emails, R0-08 five (invite) | INV-1(h) adds invite |
| CL-4 | Conflicts | R2-02 said "seven" empty-state strings; P-20 says ten | R2-02 says ten |
| CL-5 | Conflicts | D-08 offered "Open Library alone" as a search outcome; the spike's own rule says Google Books if it passes, else best source per field, and Open Library has already failed covers | D-08 states the spike's rule |
| CL-6 | Cross-references | Part D cited `FIELD-02`, which is defined nowhere | Now cites R3-01 |
| CL-7 | Organization | R1-05 sat between R1-01 and R1-02; R1-01's tests silently depend on R1-02 | R1-05 moved; dependency stated |
| CL-8 | Algorithms defined | "Shift each threshold by the offset" is undefined for agree/gems/contrarian, which limit *your rating − crowd rating*, not a rating; the offset direction was not stated | R3-05 splits absolute and relative thresholds; R4-00 lowers absolute ones (worked values); relative ones unchanged **(call)**; P-113, D-08 |
| CL-9 | Algorithms defined | How an ebook search result gets its series (P-35) was not defined | R4-02 "Series on search results" |
| CL-10 | Error conditions | No behaviour for Open Library / Google Books failure, 429 or partial failure | R4-02 "Upstream failures", with tests |
| CL-11 | Error messages | The refused-Audible-file message had no text, yet R6-07 allow-lists it | D-11 gives the text |
| CL-12 | Feasible within constraints | Tailwind v4 defines sky/cyan in `oklch()`; hex "sky values" would change AudioLib's pixels, and the colour test's expected `rgb()` values can't match `oklch()` | Part D, R1-01: copy oklch verbatim; test compares against a reference element |
| CL-13 | Feasible within constraints | A two-input Vite build can add `modulepreload` tags to `audiolib.html`, breaking A.3-2 | R8-01: diff before merge; two-pass build if needed |
| CL-14 | Verifiable | R8-03's preview test can't exercise `host = storylib.io` rules on `*.vercel.app` | R8-03, F-02: assign storylib.io to the R8 branch first |
| CL-15 | Verifiable | R9-02's "no profile created without `kind`" can't be seen while the default fills it in | R9-02: 14 days plus a code search |
| CL-16 | Verifiable | INV-1(h) was only checked on the local stack | R8-05 hosted password-reset check (F-07) |
| CL-17 | Adequate basis for design | R0-01 didn't say how two trees are served at once | R0-01: separate `npm ci`, ports, shared seed stack |
| CL-18 | Priority / traceability | P-rows had no owning release | Part C "Release ownership"; R0-06 column |
| CL-19 | Performance | No response-time target or upstream caching for ebook search; Open Library's rate limit applies to all users' traffic from the servers together, not to each user | R4-02 caching and a 3 s p90 target **(call)** |
| CL-20 | Security | The new Google Books key had no handling rule | R4-02 "Secrets", with a test |
| CL-21 | Internationalization | Not addressed | "Not in scope": English-only, US store, `en-US` numbers |
| CL-22 | Missing owner | INV-3's test-data clean-up had no owner | INV-3 names one |

Left as they are, for Em to decide: the new paths `audiolib.io/storylib.html`
and `/hosts/*` answer 200 after R8 (INV-1(i) covers only the baseline list, so
this is allowed, but it serves StoryLib under the AudioLib domain); and R7-03
answers a kind mismatch with 401, which some MCP clients treat as "sign in
again" — 403 may suit better.

**Pass 9 — catalogue decision (2026-12-07).** Em chose Google Books alone for
the ebook catalogue, if it meets the targets, because Open Library's terms say
its API is "not intended to serve as a data backend for third-party services"
and StoryLib is meant for Em's household and invited users. Changed: D-08 (the
rule and its fallback per field), DIFF-09, P-56, P-84, P-90, P-113, R4-00 items
1 and 7, the spike-results note, both calibrations, R4-02, R4-03, R6-03, F-09
and F-11. Series still come from Audible; availability still from OverDrive.

**Status:** no contradictions known. Not yet ready past R3: R4's catalogue
waits on the Google Books rerun (F-09), the crowd and genre calibrations, and
Em's Kindle test (F-12) and Libby export check (F-13). R0–R3 can start now.
