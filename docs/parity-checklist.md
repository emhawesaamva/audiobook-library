# StoryLib parity checklist

Created by R0-06 of `PLAN-ebooks-addition.md`. One row per parity-matrix row
(Part C, P-01…P-113) and per deliberate difference (Part B, DIFF-01…13). The
plan is the source of truth for *what* each row requires; this file records
**who delivers it**, **which check proves it**, and **whether it is done**.

`test/parity.test.js` (R6-09) parses this file and fails if any row lacks a
check, or names a check that doesn't exist in the suite. Keep the format below
exact.

## How to read a row

- **Owner** is the release that delivers the StoryLib side and creates its
  check. It is R6 unless the plan names an earlier release for the row (Part C,
  "Release ownership"). **Also** lists releases that do groundwork for the row
  without owning it.
- **Status** is empty until the owning release merges, then `done`. A row is
  `done` only when its check exists and passes on both brands where it applies.
- **Check** names one or more checks, separated by `;`. Each takes one of
  these forms:

| Form | Means | Resolves to |
|---|---|---|
| `e2e:<step>` | an e2e step | `step("<step>", …)` in `scripts/ui-test/coverage.mjs` or `mobile-audit.mjs` |
| `test:<file> › <name>` | a unit or component test | `test("<name>", …)` in `<file>` (`node --test`, or vitest under `test/components/`) |
| `script:<file> › <name>` | a named check in a script | `check("<name>", …)` or an equivalent named assertion in `<file>` |
| `leak` | R6-07 leak check | runs over every captured StoryLib page |
| `colour` | R6-08 colour check | runs over every captured StoryLib page |
| `manual:<release> <what>` | a manual check in that release's verification | the release's PR description records the result |

Names follow R0-06's rules: an existing step where one exercises the surface,
otherwise a new step `<surface>-<action>` appended in R6-06; unit names are
`"<row id> <surface>"`; copy checks are `test/kinds.test.js › <row id> copy`.

Most named checks don't exist yet; the owning release creates them. Nine e2e
steps were named here under the `<surface>-<action>` rule and are **not** in
R6-06's list, so R6-06 must add them too: `toolbar-size-and-contact`,
`up-next-crowd-nudge`, `series-create`, `series-fetch-missing`,
`recommend-libby-setup`, `recommend-loved-authors`, `import-guides-open`,
`library-delete`, `password-recovery-dialog`.

AudioLib's side of every row is proven by INV-1 (the `invariance` CI job and
`test/invariance.test.js`), so it isn't repeated per row.

## C.1 Shell and navigation

| ID | Surface | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| P-01 | Routing: `/`, `/signin`, `/login`, `/share/:id` | R6 | R8 | `e2e:landing-page`; `e2e:sign-in`; `e2e:share-signed-out`; `script:scripts/verify-hosts.mjs › P-01 routes` | |
| P-02 | Loading / load-failed screens | R6 | | `test:test/components/LoadScreens.test.jsx › P-02 load screens` | |
| P-03 | Create-first-library screen | R6 | R5 | `e2e:create-library` | |
| P-04 | Top bar brand mark | R6 | R2 | `e2e:add-book-want`; `leak` | |
| P-05 | Library switcher, "+ new" | R6 | R5 | `e2e:library-switcher-kind` | |
| P-06 | Toolbar: theme, share, size, contact, settings, "+ Add" | R6 | | `e2e:theme-toggle`; `e2e:share-dialog`; `e2e:open-settings`; `e2e:add-book-want`; `e2e:toolbar-size-and-contact` | |
| P-07 | Header stats: finished, listening/reading, wanted, loved | R6 | R2 | `test:test/kinds.test.js › P-07 copy` | |
| P-08 | Tabs: Library, Recommend, Libby Holds, Stats, Admin | R6 | | `e2e:recommend-flow`; `e2e:holds-tab-lists-the-hold`; `e2e:stats-goals`; `e2e:admin-tab` | |
| P-09 | `document.title` | R6 | R1 | `test:test/brand.test.js › P-09 document title` | |
| P-10 | Affiliate footer | R6 | R1 | `test:test/kinds.test.js › P-10 copy` | |
| P-11 | Banners (recommendation progress, errors, admin AI-credit alert) | R6 | | `e2e:recommend-flow`; `e2e:ai-errors-are-friendly-and-only-offer-retry-when-it-helps`; `e2e:admin-tab` | |
| P-12 | Toasts | R6 | R2 | `e2e:delete-book`; `e2e:paste-import-stubbed` | |

## C.2 Library view

| ID | Surface | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| P-13 | Filter pills (All…Crowd 4.5+) | R6 | R3 | `e2e:filter-pills` | |
| P-14 | Search box (placeholder; fields matched) | R6 | R3 | `e2e:search-box` | |
| P-15 | Genre and rating selects, search clear, "Clear filters" | R6 | | `e2e:sort-and-rating-filter`; `e2e:search-box` | |
| P-16 | Sort options ("Length" by pages) | R6 | R3 | `e2e:sort-and-rating-filter` | |
| P-17 | Sort section headings | R3 | | `test:test/sorting.test.js › P-17 sortGroupLabel` | |
| P-18 | View toggle: covers / cards / list | R6 | | `e2e:view-toggles` | |
| P-19 | Entry count line, infinite scroll | R6 | | `e2e:view-toggles` | |
| P-20 | Empty states (10 strings) | R6 | R2 | `test:test/components/EmptyStates.test.jsx › P-20 empty states` | |
| P-21 | Card view (no narrator line; length in pages; blue heart and chips) | R6 | R3 | `test:test/components/BookCard.test.jsx › P-21 card view`; `e2e:view-toggles` | |
| P-22 | Cover tile view | R6 | | `e2e:view-toggles` | |
| P-23 | List row view (no narrator column; length in pages) | R6 | R3 | `test:test/components/BookCard.test.jsx › P-23 list row` | |
| P-24 | Status chip colours | R1 | | `script:scripts/ui-test/theme-check.mjs › chip colours` | |
| P-25 | Libby chip: hold / available / wait / absent ("Kindle only") | R6 | | `test:test/libbyStatus.test.js › P-25 libbyBadge` | |
| P-26 | Card action menu (Kindle link, `Tablet` icon) | R6 | R2 | `e2e:card-menu-switches-between-cards`; `e2e:hold-from-the-card-menu` | |
| P-27 | Read-only menu on the shared page | R6 | | `e2e:share-signed-out` | |
| P-28 | Up Next / Now Reading drawer and accordion | R6 | R2 | `e2e:up-next-add-and-start`; `e2e:finishing-a-queued-book-takes-it-out-of-the-queue` | |
| P-29 | Crowd-pick nudge when the queue is empty | R6 | R3 | `e2e:up-next-crowd-nudge` | |
| P-30 | Starter explainer card (3 views) | R6 | R1 | `test:test/components/StarterExplainer.test.jsx › P-30 starter explainer` | |
| P-31 | "Use your library with Claude" promo; per-brand dismissal | R6 | R5 | `test:test/components/McpPromo.test.jsx › P-31 mcp promo`; `e2e:mcp-promo-shows-first-and-dismisses` | |
| P-32 | Share modal link | R6 | | `e2e:share-dialog` | |
| P-33 | Contact modal → `feedback` brand | R5 | | `script:scripts/test-integration.js › feedback brand` | |

## C.3 Add / edit

| ID | Surface | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| P-34 | Dialog titles: Add / Edit Book, New / Edit Series | R6 | | `e2e:add-book-with-details-and-rating`; `e2e:edit-book-status-transition`; `e2e:series-grouped-from-import` | |
| P-35 | Catalogue search-as-you-type | R6 | R4 | `e2e:add-book-search` | |
| P-36 | Picking a result prefills fields | R6 | R4 | `test:test/metadata.test.js › P-36 resultToBook(ebook)` | |
| P-37 | "Add entire series" banner and bulk series panel | R6 | R4 | `e2e:add-entire-series` | |
| P-38 | Manual "Create a new series" | R6 | | `e2e:series-create` | |
| P-39 | Form fields (no narrator input) | R6 | R3 | `test:test/components/BookForm.test.jsx › P-39 fields` | |
| P-40 | Status select labels ("Want to Read") | R6 | R2 | `test:test/components/BookForm.test.jsx › P-40 status labels` | |
| P-41 | Genre groups ("Young Readers") | R6 | R2 | `test:test/components/BookForm.test.jsx › P-41 genre groups` | |
| P-42 | More details (Pages input) | R6 | R3 | `test:test/components/BookForm.test.jsx › P-42 more details` | |
| P-43 | Save / Add / Done / Create Series; "add another" | R6 | | `e2e:add-book-want`; `e2e:add-book-with-details-and-rating` | |
| P-44 | Series modal | R6 | | `e2e:series-grouped-from-import` | |
| P-45 | Crowd-ratings sparkline colour | R1 | | `script:scripts/ui-test/theme-check.mjs › sparkline colour` | |
| P-46 | Series volume rows (Kindle link) | R6 | | `e2e:series-volume-hold-prompt-sits-above-the-series-panel` | |
| P-47 | "Fetch missing volumes" | R6 | R4 | `e2e:series-fetch-missing` | |

## C.4 Holds

| ID | Surface | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| P-48 | Holds tab | R6 | R2 | `e2e:holds-tab-lists-the-hold`; `e2e:hold-edit-updates-the-countdown`; `e2e:hold-clear-empties-the-tab` | |
| P-49 | Hold modal ("Want to Read") | R6 | R2 | `e2e:hold-prompt-opens-from-libby-link`; `e2e:hold-save` | |
| P-50 | Libby links (`/scope-auto/books/`) | R6 | R2 | `test:test/bookUtils.test.js › P-50 libbySearchUrl` | |
| P-51 | Background availability refresh (ebook formats) | R4 | R6 | `test:test/metadata-core.test.js › ebook format list pinned` | |
| P-52 | Borrowed action | R6 | | `e2e:borrowed-clears-the-hold-starts-it-and-leaves-the-queue` | |

## C.5 Recommend

| ID | Surface | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| P-53 | Prompt box, Find, headline, note, errors | R6 | | `e2e:recommend-flow`; `e2e:ai-errors-are-friendly-and-only-offer-retry-when-it-helps` | |
| P-54 | Recommendation engine system prompt | R6 | R2 | `test:test/ai.test.js › P-54 recommender prompt` | |
| P-55 | Audience guardrails | R6 | R2 | `test:test/ai.test.js › P-55 audience guidance` | |
| P-56 | Public rating and "polarizing" | R6 | R4 | `test:test/metadata-core.test.js › rating null under 10`; `test:test/components/Recommend.test.jsx › P-56 polarizing` | |
| P-57 | Pick badges (KINDLE ↗) | R6 | | `e2e:recommend-flow` | |
| P-58 | Libby setup dialog | R6 | | `e2e:recommend-libby-setup` | |
| P-59 | Add button ("Want to Read") | R6 | | `e2e:recommend-flow` | |
| P-60 | Added rows: `recommended_by` "StoryLib" | R6 | R1 | `test:test/brand.test.js › P-60 recommendationFields` | |
| P-61 | More recommendations | R6 | | `e2e:recommend-flow` | |
| P-62 | Loved authors panel | R6 | | `e2e:recommend-loved-authors` | |
| P-63 | Auto-recommender queries | R6 | R2 | `test:test/ai.test.js › P-63 auto-recommender queries` | |

## C.6 Stats

| ID | Surface | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| P-64 | Title ("Your year in ebooks") | R6 | R2 | `test:test/kinds.test.js › P-64 copy` | |
| P-65 | Year selector | R6 | | `e2e:stats-goals` | |
| P-66 | Goals: pages ring and setter | R6 | R3 | `e2e:goal-set` | |
| P-67 | Headline cards (pages) | R6 | R3 | `test:test/stats.test.js › P-67 computeStats(ebook)` | |
| P-68 | Top lists (no narrators) | R6 | | `test:test/components/Stats.test.jsx › P-68 top lists` | |
| P-69 | Rating distribution | R6 | | `e2e:stats-goals` | |
| P-70 | Superlatives ("Longest read", "Re-reads") | R6 | R3 | `test:test/stats.test.js › P-70 superlatives` | |
| P-71 | Crowd prompt | R6 | R2 | `test:test/kinds.test.js › P-71 copy` | |
| P-72 | Hidden gems, contrarian takes | R6 | R3 | `test:test/stats.test.js › P-72 hidden gems and contrarian takes` | |

## C.7 Settings, onboarding, import/export

| ID | Surface | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| P-73 | Library select, rename, profile type | R6 | R5 | `e2e:open-settings`; `e2e:create-second-library-and-switch` | |
| P-74 | Libby code (account-wide) | R6 | | `e2e:settings-controls-present` | |
| P-75 | Subscriber toggle ("Kindle Unlimited") | R6 | | `e2e:settings-controls-present` | |
| P-76 | Import, paste, export (CSV columns per kind) | R6 | R3 | `test:test/csv.test.js › P-76 booksToCSV(ebook)` | |
| P-77 | Import help text | R6 | R2 | `test:test/kinds.test.js › P-77 copy` | |
| P-78 | Enrich checkbox | R6 | R2 | `test:test/kinds.test.js › P-78 copy` | |
| P-79 | Import guides (Kindle via paste) | R6 | | `e2e:import-guides-open` | |
| P-80 | Format detection and parsers (ebook) | R4 | | `test:test/csv.test.js › P-80 ebook parsers`; `e2e:import-goodreads-ebook`; `e2e:audible-file-refused` | |
| P-81 | AI column mapping and row repair (field list) | R6 | R2 | `test:test/ai.test.js › P-81 mapping and repair prompts` | |
| P-82 | Import confirm / update confirm / triage | R6 | | `e2e:import-ai-mapped-with-series`; `e2e:update-reimport-shows-diff-and-applies` | |
| P-83 | Smart-merge fill fields | R6 | R3 | `test:test/importBooks.test.js › P-83 mergeBook(ebook)` | |
| P-84 | Refresh metadata | R6 | R4 | `test:test/metadata.test.js › P-84 refresh fields (ebook)`; `e2e:refresh-metadata` | |
| P-85 | Connect an AI assistant (tokens) | R6 | R1 | `test:test/components/McpTokens.test.jsx › P-85 connect instructions` | |
| P-86 | Delete library (counts ebook libraries) | R6 | R5 | `e2e:library-delete` | |
| P-87 | Account: email, sign out, OK | R6 | | `e2e:sign-out` | |
| P-88 | Onboarding wizard | R6 | R2 | `e2e:onboarding-wizard-walk` | |
| P-89 | Paste import default status; truncation notice | R6 | R2 | `test:test/importPipeline.test.js › P-89 paste default status and truncation` | |

## C.8 Public pages

| ID | Surface | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| P-90 | Landing page | R6 | | `e2e:landing-page`; `leak` | |
| P-91 | Login, sign-up, reset, Google | R6 | R8 | `e2e:signup-form-renders`; `e2e:forgot-password-form-renders`; `manual:R8 sign-up on storylib.io` | |
| P-92 | Password recovery dialog | R6 | | `e2e:password-recovery-dialog` | |
| P-93 | Shared library page | R6 | R5 | `e2e:share-signed-out`; `e2e:share-add-to-my-library` | |
| P-94 | `index.html` meta | R8 | | `script:scripts/verify-hosts.mjs › P-94 meta` | |
| P-95 | `robots.txt`, `sitemap.xml` | R8 | | `script:scripts/verify-hosts.mjs › P-95 robots and sitemap` | |

## C.9 Admin

| ID | Surface | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| P-96 | Users, delete user, settings, feedback list | R6 | R5 | `e2e:admin-tab` | |

## C.10 Server and MCP

| ID | Surface | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| P-97 | `/api/metadata` search / series / libby (`kind=ebook`) | R4 | | `test:test/metadata-core.test.js › ebook search`; `test:test/metadata-core.test.js › ebook series`; `test:test/metadata-core.test.js › ebook availability`; `test:test/metadata-core.test.js › unknown kind is rejected` | |
| P-98 | `/v1/messages` AI proxy, Gemini fallback | R6 | | `test:test/messages-core.test.js` | |
| P-99 | MCP identity (`initialize`) | R7 | | `test:test/mcp-core.test.js › P-99 storylib identity` | |
| P-100 | MCP server instructions | R7 | | `test:test/mcp-core.test.js › P-100 ebook instructions` | |
| P-101 | MCP tool (21) and prompt names | R7 | | `test:test/mcp-core.test.js › P-101 tool and prompt names` | |
| P-102 | MCP tool descriptions, schemas, outputs | R7 | | `test:test/mcp-core.test.js › P-102 ebook tools list`; `test:test/invariance.test.js › R0-03 MCP initialize result, tools/list and prompts/list` | |
| P-103 | MCP catalogue enrichment on add | R7 | | `test:test/mcp-core.test.js › P-103 ebook enrichment` | |
| P-104 | Token/library kind mismatch | R7 | | `test:test/mcp-core.test.js › P-104 kind mismatch` | |

## C.11 Mechanisms with no visible surface

| ID | Surface | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| P-105 | Status side effects (`withStatusEffects`) | R5 | | `test:test/bookUtils.test.js › withStatusEffects stamps a start date on a book that has just begun`; `script:scripts/test-integration.js › A updates own book` | |
| P-106 | Re-read logging, `book_reads` | R5 | | `script:scripts/test-integration.js › book_reads insert` | |
| P-107 | Library snapshots | R5 | | `script:scripts/test-integration.js › snapshot insert` | |
| P-108 | Rejected recommendations | R5 | | `script:scripts/test-integration.js › rejected insert` | |
| P-109 | Series grouping on import (ebook series ids) | R6 | R4 | `test:test/importBooks.test.js › P-109 ebook series ids` | |
| P-110 | Stale-response guard on library switch | R0 | | `e2e:rapid-library-switch` | |
| P-111 | Theme, size and brand class before first paint | R1 | | `e2e:first-paint-brand` | |
| P-112 | Library names unique per account and kind | R5 | | `script:scripts/test-integration.js › library name unique per kind` | |
| P-113 | Crowd thresholds (`config.crowd`) | R3 | R4 | `test:test/crowd.test.js › P-113 crowd thresholds` | |

P-105…P-108 name existing checks; R5-04 runs them a second time against an
ebook library, which is what makes them StoryLib checks.

## Deliberate differences

| ID | Difference | Owner | Also | Check | Status |
|---|---|---|---|---|---|
| DIFF-01 | Blue accent, cyan info hue | R1 | R6 | `script:scripts/ui-test/theme-check.mjs › chip colours`; `colour` | |
| DIFF-02 | No narrator field, display, search or stats | R6 | R3 | `test:test/components/BookCard.test.jsx › P-21 card view`; `test:test/components/BookForm.test.jsx › P-39 fields`; `test:test/components/Stats.test.jsx › P-68 top lists`; `leak` | |
| DIFF-03 | Length in pages | R6 | R3 | `test:test/components/BookCard.test.jsx › P-21 card view`; `test:test/components/BookForm.test.jsx › P-42 more details` | |
| DIFF-04 | Pages goal, pages stats | R6 | R3 | `e2e:goal-set`; `test:test/stats.test.js › P-67 computeStats(ebook)` | |
| DIFF-05 | Kindle links | R6 | R2 | `test:test/kinds.test.js › DIFF-05 store link` | |
| DIFF-06 | Kindle modal (honest KU wording) | R6 | | `e2e:kindle-promo` | |
| DIFF-07 | "Kindle only" Libby badge | R6 | | `test:test/libbyStatus.test.js › P-25 libbyBadge` | |
| DIFF-08 | Kindle-via-paste guide; Audible files refused | R6 | R4 | `e2e:import-guides-open`; `e2e:audible-file-refused` | |
| DIFF-09 | Ebook catalogue (Google Books + Audible series) | R4 | | `test:test/metadata-core.test.js › ebook search`; `test:test/metadata-core.test.js › search attaches series by title and author` | |
| DIFF-10 | Book icons | R6 | R2 | `test:test/kinds.test.js › DIFF-10 icons` | |
| DIFF-11 | Reading vocabulary | R6 | R2 | `leak` | |
| DIFF-12 | Google consent screen names AudioLib; reset and email-change emails follow the sign-up brand | R8 | | `manual:R8 Google sign-in and password reset on storylib.io` | |
| DIFF-13 | Libby search and availability for ebook formats | R4 | | `test:test/metadata-core.test.js › ebook format list pinned`; `test:test/bookUtils.test.js › P-50 libbySearchUrl` | |
