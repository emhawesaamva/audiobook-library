# Independent review of the StoryLib parity plan

**Reviewed:** `PLAN-ebooks-addition.md` as of commit `2d9b57f` (branch `docs/lighter-storylib-plan`, PR #42).
**Date:** 2026-12-06.
**Method:** I read every file under `src/`, `api/` and `public/` (the text files; I didn't
inspect the PNG/ICO bytes), plus `index.html`, `vercel.json` and, for context, `vite.config.js`,
`supabase/migrations/*.sql` and `.github/workflows/*.yml`. Each was read in full, not by searching.
I checked every user-visible string, control, behaviour and data path against Part C (P-01…P-111)
and Part E. Claims the plan makes about the code were checked against the code; four were checked
against production with read-only `GET` requests. Facts from the R4 spike are cited as
`docs/ebook-sources-spike.md`. The plan was not edited.

Severity: **high** = would ship a visible defect in StoryLib or change AudioLib, or would block
an agent. **medium** = a real gap an agent would either get wrong or have to ask about.
**low** = wording, counts, or a gap a later check would catch anyway.

## Summary

| Category | High | Medium | Low | Total |
|---|---|---|---|---|
| Missing rows | 2 | 6 | 2 | 10 |
| Wrong rows | 0 | 2 | 4 | 6 |
| Risks to AudioLib | 1 | 3 | 1 | 5 |
| Contradictions and agent-blocking steps | 1 | 4 | 3 | 8 |
| Missing tests | 0 | 2 | 3 | 5 |
| **Total** | **4** | **17** | **13** | **34** |

**Ready for R0?** Yes, with three additions to R0 itself. R0 changes no app code, and its
safety-net steps are sound. But R0 is the only moment to capture some baselines, and three of
these findings need one:
1. Record audiolib.io's HTTP status for unknown paths (RA-1).
2. Export today's hosted auth email templates into the repo (RA-4).
3. Give every parity row a concrete check name in `docs/parity-checklist.md` (CB-4).

**Not ready for R3 onward** until the four high findings (MR-1, MR-2, RA-1, CB-1) have decisions,
nor for R4 until the spike's open items (Google Books rerun, Kindle paste test) are recorded.

The plan's self-review (Part G) says "Final review: clean". This review doesn't agree. Most of
what it missed is in the files it admits it skimmed (`mcp-tools.js`, `Admin.jsx`,
`PublicProfile.jsx`), and in behaviour that only shows up against real data: the rating scale,
series lists, translated works.

---

## 1. Missing rows

Things that differ between audiobooks and ebooks, or that name the brand, store or listening,
and that no row or requirement covers.

| ID | file:line | Finding | Severity | Proposed fix (section) |
|---|---|---|---|---|
| MR-1 | `supabase/migrations/20260603000000_schema.sql:43`; `src/App.jsx:646, 863`; `api/_lib/mcp-scope.js:250` | Library names are `unique (account_id, name)`. Accounts are shared (D-02), so an AudioLib user with a library called "My Library" (the placeholder on the create screen, `App.jsx:56`) can't create an ebook library with that name. StoryLib then shows "A library with that name exists" (or the raw constraint text on the first-library screen, `App.jsx:863`) for a library the user can't see. The MCP `update_library` rename hits the same constraint. | **high** | R5-01: replace the constraint with `unique (account_id, kind, name)` (drop + add in the same migration; existing rows keep their values, so AudioLib behaves the same). Add it to A.3-1. New row P-112 and an integration test: "same name in both kinds is allowed; a duplicate within a kind is refused with today's message". |
| MR-2 | `src/components/BookCard.jsx:184`; `src/App.jsx:89, 535, 698`; `src/components/PublicProfile.jsx:63, 74`; `src/lib/stats.js:65, 80, 96`; `src/components/SeriesModal.jsx:27`; `src/lib/importBooks.js:186–189` | Every crowd-rating threshold was set for Audible's scale. Spike item 1c measured Open Library **0.46★ lower** on the same titles, with 60% vs 9% of titles at ≥ 4.5 and 6 of 43 rated on fewer than 10 ratings. Unchanged, StoryLib's "Crowd 4.5+" filter is nearly empty, "the crowd is lukewarm" fires more than twice as often, and gems/agree/contrarian stats shift. Only P-56 (polarizing) mentions the source. | **high** | New row P-113 "Crowd thresholds" and `config.crowd` per kind. Ebook values are calibrated from the measured offset and re-checked on a held-out sample. Store an ebook public rating only when it has ≥ 10 ratings. Exact wording in the spike's "Plan sections that must change" (P-56 + new row). |
| MR-3 | `src/lib/importBooks.js:140–148`; `src/components/PublicProfile.jsx:273–288`; `api/_lib/mcp-tools.js:62–65, 295–302, 844–851`; `src/components/Settings.jsx:81–87` | Hard-coded field lists that R3-01 doesn't name: import enrichment, the shared page's "Add to my library", MCP `SUMMARY_FIELDS`, `enrichFromCatalog` and `add_series_volumes`, and Refresh metadata's patch. None copies `page_count`, so ebook imports, share-adds and MCP adds lose page counts. R3-01's "one definition reaches every consumer" test wouldn't notice, because these lists aren't consumers of the registry. | medium | R3-01: add these six lists to the enumerated set. Extend `test/fields.test.js` with "no other file declares a list containing `duration_minutes` or `narrator`" (a grep-based test). |
| MR-4 | `api/_lib/mcp-tools.js:26, 367, 386–387, 413, 426, 559, 651, 850`; `api/_lib/mcp-scope.js:249` | MCP surfaces not in P-102 / R7-02: `get_library.settings.audible_subscriber`; `list_books` `narrator` filter and free-text search over narrator; `get_stats.longest.duration` (h/m); `add_series_volumes` stamping `source:"audible"` and writing narrator/duration; the `source` enum and its constraint help text naming "audible"; the `check_availability` next step "present the Audible links on their own". | medium | R7-02: add an explicit list. Ebook output `settings.kindle_unlimited_subscriber`; no narrator parameters; `longest: { title, pages }`; `add_series_volumes` stamps no source; the ebook `source` enum is `goodreads, libby, storygraph, other`, plus whatever CB-5 decides. |
| MR-5 | `src/components/ImportGuides.jsx:68, 71`; `src/lib/csv.js:75–77, 114–131` | The Libby guide tells users to export **Spreadsheet**, and that CSV has no format column (spike item 5). R4-03 filters only the JSON path, so a StoryLib Libby import done the documented way brings in audiobooks. | medium | P-79/P-80/R4-03: StoryLib's guide says so plainly, and ebook-library Libby CSV imports always go through the preview so audiobooks can be unticked. Spike gives the wording. |
| MR-6 | `src/components/Login.jsx:48–50`; D-14 | `signup_brand` is fixed at sign-up. Password-reset and email-change emails for an AudioLib-created or Google-created account requested on storylib.io will be AudioLib-branded, with a link back to storylib.io. Spike item 6 confirmed the mechanism works; this is its limit. | medium | DIFF-12: "password-reset and email-change emails follow the brand the account signed up on". The R8 manual checklist (F-07) adds a reset requested on StoryLib by an AudioLib account. |
| MR-7 | `src/lib/ai.js:129`; D-11 | The paste importer silently reads only the first 10,000 characters (and asks for ≤ 4,000 output tokens). The Kindle route (D-11) depends on pasting a whole Kindle content list, which will often exceed that. | medium | D-11/R6-03: the guide says "paste one page at a time". The ebook config may raise the cap, but either way the importer must say when it truncated (P-89 ebook cell). |
| MR-8 | `src/components/Settings.jsx:95`; `src/lib/importBooks.js:130–151`; `api/_lib/metadata-core.js:8` | Open Library allows 1 req/s, or 3 req/s with a User-Agent and contact email (spike item 7). Refresh metadata paces at 180 ms per book (≈ 5 req/s), import enrichment doesn't wait at all, and the server UA is a fake browser string. P-84 says "same". | medium | P-84/R4-03: ebook pace ≥ 1 s per lookup (≥ 0.34 s once identified). R4-02: an identifying UA with a role contact address. Em chooses the address. |
| MR-9 | `src/components/PublicProfile.jsx:62`; `SeriesModal.jsx:143`; `Recommend.jsx:232`; `Settings.jsx:281`; `OnboardingWizard.jsx:193` | Strings not named in Part C or R2-02's list: shared-page filter "Want to Listen", "Add all as Want to Listen", polarizing tooltip "Listeners either love this or hate it…", "Hides 'grab it free on Audible' prompts across the site", and the wizard's own copy of the enrich label. R2-02's grep and R6-07's leak check would catch them. | low | R2-02: add them to the working list so they get counterpart wording rather than a leak-check failure late in R6. |
| MR-10 | `src/lib/db.js:274`; `src/components/McpTokens.jsx:216`; `api/_lib/mcp-core.js:44` | MCP tokens are prefixed `alib_`, and the prefix is shown in the token list. StoryLib users will see `alib_…`. Changing it would touch `TOKEN_RE` on the AudioLib path. | low | D-12: state that the prefix stays `alib_` on both apps (it is part of the public token format), and allow-list it in R6-07 with that reason. |

## 2. Wrong rows

Rows whose "AudioLib" description doesn't match the code, or whose expected value the spike
disproved.

| ID | file:line | Finding | Severity | Proposed fix (section) |
|---|---|---|---|---|
| WR-1 | `vercel.json:4–7`; `src/main.jsx:82–88`; production check | P-01 lists `/signin` and `/login` as working routes. On audiolib.io today a direct load of either returns **404 text/plain** (`curl`, 2026-12-06), as does any unknown path; only `/` and `/share/*` serve the app. The routes work only after the app is already loaded. | medium | P-01 AudioLib cell: "`/` and `/share/:id` served; `/signin`, `/login` reachable in-app only (direct load 404)". Decide in RA-1 whether that changes. |
| WR-2 | `api/_lib/mcp-tools.js:310–1046`; `src/components/McpTokens.jsx:139` | P-101 says 20 tools; the registry has **21**. AudioLib's own help text also says "Claude should list 20 tools" (a pre-existing copy error, not to be fixed under E2). | low | P-101: "21 tools and 1 prompt". Note the McpTokens copy in `to-do.md` (R9-04). |
| WR-3 | `src/App.jsx:1097–1111` | P-20 says "7 strings"; the empty states are 10: seven per-filter strings, plus "library is empty", "no results for …" and the genre/rating fallback. | low | P-20: "10 strings". |
| WR-4 | `src/lib/bookUtils.js:121`; R4-00 item 4 | P-50/R4-00 expect the Libby ebook segment `ebooks`. Libby drops it silently and shows every format; the working segment is `books` (spike item 4). | medium | P-50 StoryLib cell and R4-00 item 4: `/scope-auto/books/`. |
| WR-5 | R4-00 item 3 | The expected Thunder list omits `ebook-kobo`, which 52 of 65 ebook items at LAPL carry (spike item 3). | low | Add `ebook-kobo` to the list. |
| WR-6 | `src/components/SeriesModal.jsx:40, 43` | P-45 names the sparkline's stroke only; the points use `fill="#f59e0b"` too. R1-01's replacement of the literal covers both. | low | P-45: "stroke and point fill". |

## 3. Risks to AudioLib

Requirements that could change what AudioLib users see or receive, despite INV-1.

| ID | file:line | Finding | Severity | Proposed fix (section) |
|---|---|---|---|---|
| RA-1 | R8-03; `vercel.json:4–7` | The R8-03 rewrite table ends with `{ "source": "/(.*)", "destination": "/audiolib.html" }`. Today every unknown path on audiolib.io is a 404 (verified: `/signin`, `/login`, `/no-such-page-xyz` → 404). After R8 they all return 200 and the app. That is a visible change: `/signin` starts working as a deep link, and junk URLs become soft-404s for search engines. It isn't in A.3, and R8-05 only compares `/`, `/robots.txt`, `/sitemap.xml` and icon bytes. | **high** | Either (a) keep AudioLib's routing exactly: replace the last rule with `{ "source": "/", "destination": "/audiolib.html" }` so other paths still 404, with the catch-all only for the storylib host; or (b) Em accepts the change and it's added to A.3 as item 6. R0-01 records the status code of a fixed list of paths, and R8-05 compares them. |
| RA-2 | `src/components/Admin.jsx:69–92, 129, 151, 222`; `src/components/Login.jsx:18–25`; `src/App.jsx:989–1008`; `api/_lib/admin-core.js:124–128` | Admin's settings are global `app_settings` rows: "Disable new account signups", the affiliate tag, the default model, and the AI-credit banner. Toggling sign-ups on **StoryLib's** Admin closes sign-ups on **AudioLib**. "Delete user" on StoryLib deletes the account's AudioLib libraries too (cascade), under a message that says "all their library data". P-96 says "same" and A.3-5 covers only the user list. | medium | P-96 StoryLib cell: settings and user deletion are shared, and the StoryLib copy says "applies to AudioLib and StoryLib" / "deletes their AudioLib and StoryLib libraries". Or hide those controls on StoryLib so only AudioLib's Admin changes them (Em decides). AudioLib's copy stays unchanged either way. |
| RA-3 | `src/lib/stats.js:43–44`; `src/lib/bookUtils.js:75–82`; R3-03 | R3-03 routes `listenedMinutes` (→ `effortDone`) and `computeStats` through one effort function. They differ today: `listenedMinutes` multiplies by `1 + reread_count`, `computeStats` doesn't. A single formula changes either "Listened in Y" / `hours_ever` (Stats, MCP `get_stats`) or `log_reread`'s `listened_minutes` for anyone with re-reads. The invariance job would catch it, but only after an agent had built it the way the plan says. | medium | R3-03: "two effort functions, preserving today's formulas: `effortFinished` (no re-reads; `computeStats`) and `effortWithRereads` (`listenedMinutes`)". |
| RA-4 | D-14, F-06; `supabase/config.toml:246–255` | F-06 replaces the hosted auth email templates with branching ones. AudioLib's emails stay the same only if the `else` branch is a byte copy of today's hosted templates. Those aren't in the repo, and INV-1 has no check on emails at all. | medium | R0: export today's hosted templates into `supabase/templates/audiolib/` (Em, from the dashboard). F-06: the agent's templates must render byte-identical to those when `signup_brand` is absent, tested on the local stack the way the spike did. Add INV-1(h) "auth emails". |
| RA-5 | `api/_lib/metadata-core.js:211–236`; `src/App.jsx:370–406` | StoryLib roughly doubles traffic to OverDrive's undocumented Thunder endpoint from the same Vercel IPs. If OverDrive throttles it, AudioLib's availability badges degrade too. | low | R4-02: the ebook path uses the same 24 h client cache and 40-per-visit cap (already in the plan by implication). Name the shared-upstream risk in the R8 smoke check: Libby chips still populate on AudioLib. |

## 4. Contradictions and steps an agent couldn't carry out without asking

| ID | file:line | Finding | Severity | Proposed fix (section) |
|---|---|---|---|---|
| CB-1 | `src/components/BookForm.jsx:140, 147, 168, 226, 293–297`; `SeriesModal.jsx:74–75, 137`; R4-02, D-08 | R4-02 says ebook results may have `asin: null`, but the series panel keys, checks and selects volumes by `asin` (`new Set(volumes.map((v) => v.asin))`): with nulls every checkbox toggles together, and "Fetch missing volumes" dedupes by asin. D-08 also takes ebook series from Audible, whose volume ASINs identify the **audiobook**. The plan never says whether those go into an ebook row's `asin`. It also doesn't say series numbers come from `sort` (wrong for ebooks; spike item 2) or that non-volumes must be dropped. | **high** | R4-02 (spike wording): volumes carry `id` = Audible ASIN as a list key only; `asin: null` in saved ebook rows; `position` from `sequence`; non-volumes dropped; titles cleaned. P-37 and P-47: the ebook series panel and "Fetch missing" key on `id`. |
| CB-2 | `api/metadata.js:7` (`maxDuration: 30`); R4-02 | `seriesVolumes(id, "ebook")` must fetch a page count per volume from Open Library inside one `/api/metadata` call. Measured series run to 42 and 46 volumes; at Open Library's 1 req/s (3 identified) that can't finish in 30 s. R4-02 and the 30 s limit can't both be met. | medium | R4-02 (spike wording): cap at ≤ 3 req/s and 20 s, return `page_count: null` for the rest, and let Refresh metadata fill them later. |
| CB-3 | `src/App.jsx:1324, 1444, 1467`; `src/components/PublicProfile.jsx:249–307`; R6-04, D-16, INV-3 | (a) On preview hosts the share link is `origin/share/<id>` without `?app=storylib`, and "Preview →" opens a new tab with `rel=noopener`, so the sessionStorage brand doesn't carry over. An ebook library would then render with AudioLib chrome. R6-04 defines the redirect only for production hosts, so the R6 e2e `share-*` steps on `localhost` have no specified behaviour. (b) "Add to my library" for a signed-in viewer with **no** library of that kind: today the code silently does nothing (`PublicProfile.jsx:301`), and D-16 doesn't say what StoryLib should do. | medium | R6-04: "on non-production hosts the share page takes its brand from the library's kind". D-16: "a viewer with no library of this kind is told 'Create a StoryLib library to add books' with a link". |
| CB-4 | Part C Check column; R6-09; DOD-1 | R6-09's `test/parity.test.js` must fail "if any P-row lacks a named check or that check is missing from the suite". **82 of 111** rows name no specific test: "e2e" (28), "unit" (11), "copy check" (6), "existing tests" (5), "unit render test" (3), and so on. An agent can't make DOD-1 pass without inventing 82 test names. | medium | R0-06: the checklist assigns a concrete file plus test or step name to every row, and R6-09 resolves them. |
| CB-5 | `api/_lib/mcp-tools.js:26, 260`; R7-02 ("contain none of the R6-07 words") | The `source` enum (`audible, goodreads, libby, storygraph, other`) is part of the `add_books`/`update_books` schema, and the DB constraint (`books_source_check`) allows `audible`. An ebook `tools/list` snapshot then contains "audible" and fails R7's own word check. The plan doesn't say whether to drop the value for ebooks, rename it, or allow-list it. | medium | R7-02: "the ebook `source` enum omits `audible`; the DB constraint is unchanged". |
| CB-6 | `src/App.jsx:254–256`; `src/lib/db.js:203`; D-15, R5-02 | D-15 calls "the default library" per-brand, but nothing in the app ever writes `default_profile_id` (it is only read), and there is one column. | low | D-15: "default library: not user-settable today; StoryLib selects the first ebook library". |
| CB-7 | R4-00 item 2 | "Correct series and volume order resolve for ≥ 80%" doesn't say whether "order" means the number shown or the relative order. The spike reports both (relative 100%; number 80% via `sort`, 92% via `sequence`). | low | R4-00: "series name correct, and the book's number (from `sequence`) correct, for ≥ 80%". |
| CB-8 | D-08, Part F | D-08's series fallback (Hardcover) needs an API token, and no F-task creates one. It wasn't needed this time (item 2 passed), but the "written fallback, no open question" claim in Part B didn't hold. | low | Add F-10 (Hardcover token), conditional on a future series fallback. |

## 5. Missing tests

Rows or requirements whose named check doesn't exist and isn't created by any release. Rows
whose missing test is already part of another finding's fix aren't repeated here.

| ID | file:line | Finding | Severity | Proposed fix (section) |
|---|---|---|---|---|
| MT-1 | P-24, P-45; R1-01, R6-08 | "Computed-colour check" is named but never defined. R1-01's `theme-check.mjs` reads one element (the Sign in button), and R6-08 checks only that no amber appears. Nothing asserts READ/NOW/WANT/REC/DNF are emerald/cyan/violet/blue/zinc on StoryLib. | medium | R1-01: extend `theme-check.mjs` with the five chip colours and the sparkline stroke, for both brands. |
| MT-2 | P-111 | "e2e screenshot of first paint" isn't created by R0, R1 or R6. Nothing captures the page before React mounts, which is where a flash of amber would show. | medium | R1-02: add a Playwright step that loads `/?app=storylib` with JS execution paused after `main.jsx`'s first statements (or reads `document.documentElement.className` from an `addInitScript` hook) and asserts `brand-storylib` is set before the first paint. |
| MT-3 | P-33 | "Integration test" for the feedback brand: `scripts/test-integration.js` has no feedback case, runs only nightly (not on PRs), and no release adds one. | low | R5-02: add the case and name it in the checklist. |
| MT-4 | P-105–P-108 | "Existing tests" cover these mechanisms for today's (kind-less) rows only: unit tests in `test/bookUtils.test.js` and `test/mcp-core.test.js`, and the nightly round trip in `scripts/test-integration.js`. None runs against an ebook library. | low | R5: run the integration round trip once with a `kind='ebook'` profile. |
| MT-5 | P-17 | "unit `sortGroupLabel`": the function is module-private in `App.jsx:110`, so a unit test needs it moved or exported, and no requirement says to. | low | R3-03: "move `sortGroupLabel` and the sort comparators to `src/lib/sorting.js`". |

---

## Checked and found correct

So the counts above aren't read as "everything else unchecked":

- The R1-03 line references (`App.jsx:294, 349, 597, 1198, 1355, 1363, 1371`) are all correct.
- D-03's contrast claim checks out: zinc-900 on blue-500 is 4.81:1, passes AA.
- D-20's icons `BookOpenText`, `ListOrdered` and `Tablet` exist in the installed `lucide-react` 1.18.0.
- R5-01's grant reasoning is right: `20260603000050_grants.sql` grants at table level, so new columns are covered.
- P-91 is right that sign-up sends no `emailRedirectTo`.
- P-14, P-17, P-21, P-23, P-25, P-28, P-31, P-48, P-49, P-63 and P-85 match the code.
- The e2e step names Part C relies on either exist in `scripts/ui-test/` (e.g. `filter-pills`, `search-box`, `sort-and-rating-filter`, `view-toggles`, `card-menu-*`, `up-next-add-and-start`, `holds-tab-lists-the-hold`, `onboarding-wizard-walk`, `signup-form-renders`) or are created by R0-05/R6-06.
- `Holds.jsx` and `HoldModal.jsx` hold nothing beyond P-48/P-49.

## Pre-existing issues noticed (outside this plan; not counted)

- `/v1/messages` (`api/_lib/messages-core.js:186–240`) relays any request body to Anthropic with
  the server key and no authentication or origin check. R8 adds a second public origin pointing at it.
- Admin counts (`api/_lib/admin-core.js:55–56`) fetch every `profiles`/`books` row with no paging.
  PostgREST caps responses at `max_rows` (1000 in the local `config.toml`; the hosted value wasn't
  checked), so book counts go wrong past that. A.3-5's "every existing figure is unchanged" inherits this.
- Series volume numbers on AudioLib come from Audible's `sort` index, not the book number
  (Fellowship shows as #3; spike item 2).
- AudioLib's Libby guide says ebooks are skipped, but its documented CSV path can't skip them
  (the plan already records this for `to-do.md`).
