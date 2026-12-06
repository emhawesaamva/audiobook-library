# AudioLib + StoryLib

**Part A — Design record** (why) · **Part B — Phase 1 spec** (executable) ·
**Part C — Phases 2–5 plan** (not yet specced) · **Appendix — Review resolutions**

> Revised 2026-11-25 against `REVIEW-core-extraction.md`. Every review item is
> resolved in the body; the appendix maps each one to the requirement that answers
> it.

---

# At a glance

**The idea:** one app, two brands. Same code, same database, so both always get
every update.

**Phase 1 — Move AudioLib onto a shared core** *(users see nothing change)*
- First, build the safety net: screenshot + page-text comparison, a lint boundary,
  and tests around `App.jsx`
- Move shared logic into a `core` folder, a file at a time, each only once it is
  free of audiobook words
- Move Libby and holds into core too — Libby is a core word; "listen" is not
- Collect every audiobook word into one strings file
- Break up the huge App file
- Move the screens into core
- Make one list of book fields, used everywhere
- Let the server ask "which kind?" when it searches metadata or Libby
- Ship each of these separately

**Phase 2 — Put StoryLib.io online**
- Point the new domain at the same app
- Give it its own landing page, robots and sitemap
- Add the domain to Supabase and Google sign-in
- Check shared links show the right brand

**Phase 3 — Let the database hold more than audiobooks**
- Add a "kind" column to libraries (not to books)
- Add the one column ebooks need
- Keep the `books` table name — renaming is deferred
- Rehearse it against a copy of real data

**Phase 4 — Launch StoryLib for real**
- Write the ebook strings file
- Point Libby and metadata at ebooks instead of audiobooks
- Show only ebook libraries on StoryLib
- Run every test against both apps
- Generate the MCP tool schemas and wording from the pack

**Phase 5 — Connect the two apps**
- Add a switch to link them
- Show the other app's libraries, badged
- Keep the branding of whichever app you're in
- Decide later where the switch lives

**Along the way**
- Nothing changes for AudioLib users until Phase 4
- Every phase can be deployed on its own
- You can stop after any phase
- The biggest job by far is Phase 1

---

# Part A — Design record

## Context

AudioLib.io is a Vite + React SPA (~11k lines) with Vercel functions in `api/`, one
Supabase project, and an MCP server — all in one repo, all written in audiobook
vocabulary. The goal is to launch **StoryLib.io**, an ebook version, without
splitting the codebase, so every improvement reaches both automatically.

AudioLib must stay **identical for its users** throughout.

Exploration found the middle layer mostly generic: `src/lib/db.js` is plain CRUD,
RLS is structural, `src/lib/stats.js` was deliberately extracted so the app and MCP
wouldn't diverge, and `profiles` is already a multi-library table. Ebooks are the
closest possible sibling to audiobooks: Libby lends both, Goodreads and StoryGraph
export both, Open Library covers both.

"Mostly" matters: almost every file in `src/lib` carries at least one audiobook
string (`ai.js` prompts, `stats.js` `"narrator"`, `libbyStatus.js` `"Audible only"`,
`csv.js` Audible parsers and the Libby `"audiobook"` format filter, the Libby URL's
`/audiobooks/` segment). Nothing moves into core "unchanged" — see the move rule in
Part B.

## The design

**One repo. One codebase. One database. One deployment. One host serving every
domain — the web address decides the experience.** Two domains today
(audiolib.io, storylib.io); each future type (movies, shows) is another pack and
another domain on the same host, never another repo, deploy or database.

- **The address picks the brand** — landing page, name, chrome, previews.
- **The profile's `kind` picks the contents** — vocabulary, fields, links.

- **The domain is the product.** Each has its own landing page, title, `og:` tags,
  favicon, JSON-LD, robots and sitemap, served as a separate static HTML entry per
  host. App chrome is fixed by the domain and **never changes while you're in it**.
- **Each app shows its own libraries by default.**
- **The library type owns the items** — vocabulary, fields and links describe what's
  in the library.
- **Cross-app libraries are an opt-in integration**, badged, never the default.
- **The user never switches domains**, so the session never crosses an origin.
  Existing Google sign-in suffices; **there is no SSO to build**. Supabase's
  redirect allow-list and Google's authorised domains still need storylib.io added
  (Phase 2, AUTH-01).

### Decisions

| Axis | Choice |
|---|---|
| Repo | Single package. `src/core` + `src/packs` + `src/brand` + `src/mcp`. No workspaces |
| Deploy | One Vercel project, two domains, host-based rewrites (fallback: two projects, Phase 2) |
| Auth | Existing Google OAuth. Per-origin session. Config change only (AUTH-01) |
| Data model | Today's `books` table, kept under that name. `kind` lives on `profiles` only |
| Field storage | Real columns for every field, both packs. No `attrs jsonb` |
| Libby / holds | **Core.** "Libby", "OverDrive", "Goodreads", "StoryGraph" are core words. Format words ("listen", "audiobook") and "Audible" are pack words |
| Core tables | `accounts`, `profiles`, `books`, `user_settings`, `app_settings`, `rejected_recommendations`, `feedback`, `book_reads`, `reading_goals`, `library_snapshots` |
| Rereads, goals, snapshots | **Plain core files.** No module/slot system until a pack actually opts out |
| MCP server | **Not core.** A consumer of core, like a pack. Owns `mcp_tokens`, the token UI, the token db functions and its tool vocabulary (MCP-01) |
| Pack shape | A directory: data-only `pack.js` (Node-safe, importable by `api/`) + `ui.jsx` (icons, components) |
| Strings | Flat per-pack strings file + `t(key)`, i18n-style. The audiobook file is the reference key set |
| Boundary enforcement | ESLint: `no-restricted-imports` per directory + one local AST rule for literals |
| App chrome | Fixed by domain, never re-skins. Brand values injected from `src/brand/<id>` |
| Cross-app libraries | Opt-in integration, badged |

> Supersedes earlier options considered: monorepo/workspaces, table-per-collection-type,
> a cross-domain SSO phase, an `items.kind` column, renaming `books` → `items` in
> Phase 3, an opt-in `src/modules/` system, and a single `.jsx` pack file.

## Why drift can't happen

One bundle, one deploy, one database — two versions cannot be live. The residual
risk is **pack skew**: the core gains a capability and one pack silently doesn't
implement it. Guarded by PACK-02 (validate pack shape *and types*), TEST-03
(key-set and role completeness) and, from Phase 4, the e2e suite running against
both packs in CI.

---

# Part B — Phase 1 spec: AudioLib on the core model

**Objective.** audiolib.io runs on `src/core` + an audiobook pack, with no
user-visible change and no database change.

Six steps (1.0–1.5), each independently deployable. Keyword usage per RFC 2119.

## Global invariants

**INV-01** Phase 1 MUST NOT produce any user-visible change — copy, layout, ordering
or behaviour.

> Given the baseline captured by VIS-01 from tag `core-extraction-baseline`
> When `npm run test:visual` runs after any step
> Then all 42 `coverage.mjs` steps pass, every captured page's visible text is
> identical, and every screenshot is pixel-identical
> Test: `scripts/ui-test/visual.mjs` (VIS-01..04)

**INV-02** No module under `src/core` MAY import from `src/packs`, `src/brand`,
`src/mcp`, `src/App.jsx`, `src/main.jsx` or `api/`. No module under
`src/core/lib` or any `src/packs/*/pack.js` MAY import `react`, `react-dom`,
`lucide-react` or any `.jsx` file — these are imported by Node on the server.

> Given a file in `src/core` importing `../packs/audiobooks/pack.js`
> When `npm run lint` runs
> Then it fails, naming the offending file and import
> Test: `test/core-boundary.test.js` — "core never imports packs" (runs ESLint's
> Node API over a fixture; LINT-01)

**INV-03** Phase 1 MUST NOT alter the database schema. No migration file is added.
`profiles.kind` and `books.page_count` arrive in Phase 3.

**INV-04** Each step MUST leave the application deployable, with the full suite
green: `npm test`, `npm run lint`, `npm run test:components`, `npm run test:e2e`,
`npm run test:mobile`, `npm run test:visual`.

**INV-05** Every list of item fields in `src/` MUST derive from the field registry
(FIELD-01). No second enumeration may remain. The MCP tool schemas in
`api/_lib/mcp-tools.js` are exempt until Phase 4 (API-01) but MUST pass the parity
test TEST-04b in the meantime.

**INV-06 — the move rule.** A file moves into `src/core` only in the step where it
becomes lint-clean (LINT-01, LINT-02). The boundary lint is switched on in Step 1.0
over an empty `src/core` and stays green at every step thereafter. No step may move
a file into core and fix its words later.

## File assignments

Every file in `src/lib`, `src/components` and `App.jsx`'s inline pieces, with its
destination and the step in which it moves.

| Today | Destination | Step | Blocker resolved in that step |
|---|---|---|---|
| `lib/supabase.js` | `core/lib/supabase.js` | 1.1 | none |
| `lib/db.js` (profiles, books, queue, reads, goals, rejected, snapshot, settings, account, feedback) | `core/lib/db.js` | 1.1 | none — `"library_snapshots"` is a table-name token, exempt under LINT-02 |
| `lib/db.js:264–297` (`listMcpTokens`, `createMcpToken`, `revokeMcpToken`, `deleteMcpToken`) | `src/mcp/db.js` | 1.1 | MCP-01 |
| `lib/metadata.js` (client) | `core/lib/metadata.js` | 1.1 | none; gains `kind` in 1.5 (PROV-02) |
| `lib/bookUtils.js` — the STRUCT-02 members | `core/lib/itemUtils.js` | 1.1 | none (verified: `withStatusEffects`, `goodreadsSearchUrl` carry no medium strings; one *comment* in `withStatusEffects` says "Listening" — comments are not linted, but reword it anyway) |
| `lib/bookUtils.js` — `libbySearchUrl` | `core/lib/libby.js` | 1.2 | STRUCT-05 |
| `lib/bookUtils.js` — `STATUS_LABEL`, `GENRE_GROUPS`, `GENRES`, `fmtDuration`, `fmtHours`, `listenedMinutes`, `ADULT_AUDIENCE_GUIDANCE`, `audienceInstruction` | core (assembled from pack) / `packs/audiobooks/pack.js` | 1.2 | VOCAB-03, VOCAB-04, PACK-01 |
| `lib/bookUtils.js` — `audibleSearchUrl` | `packs/audiobooks/pack.js` (`deepLinks`) | 1.2 | PACK-01 |
| `lib/bookUtils.js` — `BOOK_COLUMNS`, `cleanBookFields` | `core/lib/fields.js` (`cleanFields`) | 1.5 | FIELD-02, FIELD-03 |
| `lib/libbyStatus.js` | `core/lib/libby.js` | 1.2 | `"Audible only"` → `t("libbyAbsent")`; `libraryKey` → `libbyKey` |
| `lib/ai.js` | `core/lib/ai.js` | 1.2 | every prompt sentence (lines 82, 91, 180, 229, 261) → `prompts` (VOCAB-04) |
| `lib/stats.js` | `core/lib/stats.js` | 1.2 | STATS-01 |
| `lib/csv.js` — Goodreads, StoryGraph, Libby parsers, export | `core/lib/csv.js` | 1.5 | Libby timeline format filter → pack (PROV-01); `MAPPABLE_FIELDS` / `EXPORT_COLUMNS` → registry (FIELD-02) |
| `lib/csv.js` — `parseAudibleJSON`, `parseAudibleCSV` | `packs/audiobooks/importers.js` | 1.2 | wholly shop-specific; registered through `pack.importers` |
| `lib/importPipeline.js` | `core/lib/importPipeline.js` | 1.5 | format→label map takes pack importers; `"Audible"` labels come from the pack |
| `lib/importBooks.js` | `core/lib/importBooks.js` | 1.5 | merge-field list (`"narrator"`, `"duration_minutes"`) → registry |
| `components/Holds.jsx`, `HoldModal.jsx` | `core/components/` | 1.2 | `"listening"`, `"Want to Listen"`, "your library" → `t()` |
| `components/Recommend.jsx` | `core/components/Recommend.jsx` | 1.4 | Audible link via `pack.deepLinks`; `recommended_by` via `brand` (BRAND-03) |
| `components/McpTokens.jsx`, App's MCP promo | `src/mcp/` | 1.4 | MCP-01 |
| `components/Landing.jsx` | `brand/audiolib/Landing.jsx` | 1.2 | BRAND-01 |
| `components/AudiblePromo.jsx`, `ImportGuides.jsx` | `packs/audiobooks/` | 1.4 | COMP-02 |
| All other components | `core/components/` | 1.4 | COMP-01 |
| `App.jsx` | stays at `src/App.jsx` as the **composition root** | 1.3 | HOOK-01..04 |

`src/App.jsx` and `src/main.jsx` are the only files allowed to import from core,
packs, brand and mcp together. They pick the brand, look up the pack for the active
profile's kind, and inject both through context (`PackProvider`, `BrandProvider`,
defined in core).

## Step 1.0 — Safety net and tooling

No application code changes. Ships alone.

### Visual and copy baseline

The existing `coverage.mjs` has **42 steps** and screenshots only on failure
(`FAIL-*.png`). Its `getByText` assertions mostly target seeded data (titles like
"Dune", "Piranesi"); only ~10 assert on product copy ("Create your first library",
"Did you put this book on hold?", "Edit hold", "No holds recorded yet", "weeks
left", "book goal", "AudioLib"). It cannot, on its own, catch copy drift. So:

**VIS-01** `coverage.mjs` MUST gain a capture mode (`UI_TEST_CAPTURE=<dir>`): after
each of the 42 steps passes it writes `<dir>/<step>.png` (viewport, not full page)
and `<dir>/<step>.txt` (`document.body.innerText`, whitespace-normalised).
`mobile-audit.mjs` gains the same at its existing shot points.

**VIS-02** Capture MUST be deterministic. Before the first navigation:
- **Clock:** `page.clock.install({ time: "2026-06-15T12:00:00Z" })` (Playwright ≥
  1.45; repo has 1.60). Fixes hold countdowns, "today", year-in-review, greetings.
  The seeded account's dates MUST be written relative to that fixed time.
- **Covers:** `page.route` every cover host (`covers.openlibrary.org`,
  `m.media-amazon.com`, `*.mzstatic.com`, `img*.od-cdn.com`, and any other found
  by logging image requests once) to `scripts/ui-test/fixtures/cover.png`.
- **Fonts:** route `fonts.googleapis.com` / `fonts.gstatic.com` to vendored Inter
  files in `scripts/ui-test/fixtures/fonts/`, then await `document.fonts.ready`
  before each capture.
- **Motion:** `reducedMotion: "reduce"` on the context and
  `animations: "disabled"`, `caret: "hide"` on each screenshot.
- **Randomness:** stubbed Claude responses are already fixed; the cold-start
  recommender's "be a little random" lives in the prompt, not in client code, so
  needs nothing. `Math.random` is seeded via `addInitScript` if any capture still
  varies.

**VIS-03** `scripts/ui-test/visual.mjs` (new; `npm run test:visual`) compares a
capture against a baseline: text files must be byte-identical (exact diff printed);
PNGs are compared with `pixelmatch` (new devDependency, with `pngjs`) at
`threshold: 0`, writing a diff image for any mismatch. Zero differing pixels is the
pass condition.

**VIS-04** Baselines are produced, never committed. Tag the commit Step 1.0 lands on
as `core-extraction-baseline`. `visual.mjs --baseline` checks that tag out into a
git worktree, runs the capture there, then runs it on `HEAD`, and compares — same
machine, same run, so macOS-vs-Linux rendering never enters it.

**VIS-05** Before VIS-01..04 count as the INV-01 gate, the harness MUST be shown to
be deterministic: two consecutive captures of the untouched baseline tag compare
identical. If any shot cannot be made stable, list it in `visual.mjs` with a
written reason and a per-shot pixel tolerance; text comparison stays exact for
every shot.

**VIS-06** CI gains a `visual` job (PRs into master, Phase 1 only) that runs
`npm run test:visual -- --baseline` on the runner and uploads diff images.

**VIS-07** `coverage.mjs` MUST gain a step `rapid-library-switch`: create three
libraries with distinct seeded books, switch A→B→C with no waits, and assert the
shelf shows only C's books once settled (guards the `activeIdRef` race, HOOK-05).

### Lint boundary

**LINT-01** Add ESLint (flat config, `eslint.config.js`; new devDependencies
`eslint`, `@eslint-community/eslint-plugin-eslint-comments`) and `npm run lint`,
run in CI's `test` job. Per-directory `no-restricted-imports` enforce INV-02.

**LINT-02** A local rule `local/no-medium-copy` (`eslint-rules/no-medium-copy.js`)
applies to `src/core/**`. It inspects only string `Literal`, `TemplateElement`
(quasis, not expressions) and `JSXText` / JSX attribute string nodes — never
identifiers, so `addEventListener` and `libbyKey` pass. It reports a node when
its text matches the banned pattern
`/audible|audiobook|narrat|listen|librar(y|ies)|audiolib|storylib|\bmcp\b/i`,
**unless** the whole string matches `/^[a-z0-9_-]+$/` (a column, table, key or
format token such as `"duration_minutes"`, `"library_snapshots"`, `"audible"` —
these are the field registry's concern, INV-05, not copy).
"Libby", "OverDrive", "Goodreads" and "StoryGraph" are **not** banned.

**LINT-03** Core copy that legitimately says "library" in the *public library*
sense (Libby lends from your public library — "Library holds", "your library
doesn't carry it") MAY stay literal, with
`// eslint-disable-next-line local/no-medium-copy -- public library (Libby)`.
`eslint-comments/require-description` makes the reason mandatory, and
`--report-unused-disable-directives` keeps them honest. The user's own collection
is never this sense; it always comes from `t()`.

**LINT-04** `local/no-mcp-identifiers` applies to `src/core/**` and reports any
`Identifier` matching `/mcp/i` (STRUCT-09's MCP check, MCP-01).

**LINT-05** `local/static-t-keys`: every `t()` call in `src/core` MUST take a
string literal, so TEST-03 can check every key statically. Dynamic lookups
(e.g. empty state per filter) use a core map of filter → literal key.

### Tests that guard Step 1.3 and 1.4

**TEST-06** (MUST, lands in 1.0) Add a component test stack: `vitest`, `jsdom`,
`@testing-library/react` (devDependencies), `npm run test:components`, included in
CI. Then add **characterization tests against today's `App.jsx`**, with `db`, `ai`
and `metadata` modules mocked:
- (a) rapid profile switch A→B→C: only C's books render; no stale `setBooks`;
- (b) auto-recommender inserts exactly `2 − n` recommended rows per profile, once,
  under `<StrictMode>`, and **again only once after an unmount/remount** of the
  shelf (expected to fail today → `it.todo` until HOOK-02 fixes it; see HOOK-02);
- (c) filter and search reset on switch;
- (d) `document.title` is `"<name> · AudioLib.io"`;
- (e) `recommended_by` is `"AudioLib"` on all three insert paths.

And render tests for `BookCard` and `BookForm` (status pills, secondary line,
hours/minutes control, save payload). These are written against the current code
and MUST pass unchanged through 1.3 and 1.4 apart from import paths and renames.

**TEST-09** `test/mcp-scope-columns.test.js` (lands in 1.0) MUST snapshot the exact
set of columns `cleanBookFields` lets through for an insert and for an update, as
called by `mcp-scope.js`, into `test/fixtures/mcp-writable-columns.json`. It fails
if the set changes without the fixture being edited, and fails unconditionally if
`id`, `profile_id`, `account_id`, `created_at` or `updated_at` is ever writable.
Also asserts `TABLES` in `mcp-scope.js` equals
`["books","book_reads","profiles","user_settings","mcp_tokens"]`.

*Verified by:* `npm run test:visual -- --baseline` shows the harness comparing the
tag to itself as identical (VIS-05); all new tests green.

## Step 1.1 — Vocabulary-free logic into `src/core/lib`

**Target structure**

```
src/core/lib/     supabase.js  db.js  metadata.js  itemUtils.js
src/mcp/          db.js
src/lib/          (everything else, pending 1.2 and 1.5)
```

**STRUCT-01** Move per the file-assignment table, Step 1.1 rows only. `src/lib/db.js`
splits: the MCP-token functions (`db.js:264–297`) go to `src/mcp/db.js`, which
imports the supabase client from core; everything else goes to `core/lib/db.js`.
Re-read, goal and snapshot functions stay in core db (no module system — see
Part A decisions).

**STRUCT-02** `src/lib/bookUtils.js` MUST split. Medium-agnostic members move to
`src/core/lib/itemUtils.js`: `getStatus`, `calcSeriesRating`, `STATUS_SHORT`,
`flattenBooks`, `titleKey`, `sameTitle`, `hasHold`, `holdWeeksLeft`,
`holdGroupLabel`, `goodreadsSearchUrl`, `placeholderHue`, `today`,
`withStatusEffects`, `OUT_OF_QUEUE_STATUSES`. `bookUtils.js` re-exports them during
the transition so untouched importers keep working; the re-exports are deleted in
1.5.

**STRUCT-03** Every other `bookUtils.js` member stays in `src/lib` until the step
the file-assignment table gives it.

**STRUCT-06** `api/` imports `src/` in **two** files, both of which MUST be
repointed as their targets move:
- `api/_lib/mcp-tools.js` → `bookUtils`, `stats`, `libbyStatus`;
- `api/_lib/mcp-scope.js:27` → `cleanBookFields` (the authorization boundary;
  changes only under FIELD-03 with TEST-09 green).

**STRUCT-08** `rejected_recommendations` IS core. It holds only `profile_id`,
`title` and `created_at`, with a case-insensitive unique index per library, so it
is already medium-neutral. `listRejected` / `addRejected` live in
`src/core/lib/db.js`, and the recommender (HOOK-02) reads them from core. Notes for
later kinds, none needed now:

- Matching is by title alone. Movies collide on remakes ("Dune" 1984 / 2021); if
  that bites, add a nullable `year` to the unique key in that pack's phase.
- MCP cannot read it today — `mcp-scope.js:32` excludes it **deliberately**. Adding
  it to `TABLES` is an **authorization change**, not part of any refactor: it needs
  its own PR, an explicit decision, and a TEST-09 fixture update.

**STRUCT-09** Core code MUST call the concept a **profile** — matching the
`profiles` table and `profile_id` — because "library" is medium-specific (a movie
pack may say "collection"). Identifiers, hooks and db exports use `profile`
(`useProfiles`, `listProfiles`, `profileId`). The Libby library code is a different
concept (a public library) and is named `libbyKey`. User-facing words come from
the pack's strings (VOCAB-01). Enforced by LINT-02 for copy; identifiers are
checked by review plus a grep in `test/core-boundary.test.js` for
`/\blibrar(y|ies)\w*/i` in identifiers (via ESLint's scope manager), allowing none.

*Verified by:* `npm test` passes with no test file edited except import paths;
`npm run lint`; `npm run test:visual -- --baseline` identical.

## Step 1.2 — Pack contract, strings and brand

### Pack shape

**PACK-01** A pack is a directory, `src/packs/<kind-plural>/`:

```
src/packs/audiobooks/
  pack.js       data only — Node-safe, imported by the client AND by api/
  strings.js    flat strings object (VOCAB-01)
  importers.js  Audible parsers (pure JS)
  ui.jsx        client only — field icons, deep-link icons, AudiblePromo, ImportGuides
src/packs/registry.js   data-only: packForKind(kind) → pack.js export
src/packs/ui.js         client-only: uiForKind(kind) → ui.jsx export
```

`src/core/pack.js` exports `defineCollection(config)` returning a frozen pack:

```js
defineCollection({
  kind: "audiobook",                 // matches profiles.kind from Phase 3
  strings,                           // ./strings.js
  fields: [ FieldDef, ... ],         // FIELD-01; no icons here
  effort: {
    column:     "duration_minutes",
    perItem:    (item) => item.duration_minutes ?? 0,
    format:     (total) => string,   // "12h"; ebook: "340 pages"
  },
  genreGroups: { Fiction: [...], Nonfiction: [...], "Young Listeners": [...] },
  importers:  { audible: parseAudibleJSON, "audible-csv": parseAudibleCSV },
  providers: {
    deepLinks: [ { id: "audible", label: "Audible", url: (item, ctx) => string } ],
    metadata:  { sources: ["audible", "openlibrary", "itunes"], itunesMedia: "audiobook" },
    libby: {
      searchSegment:   "audiobooks",                           // libbySearchUrl
      overdriveFormats: ["audiobook-overdrive", "audiobook-mp3"], // metadata-core.js:214
      timelineFormat:  "audiobook",                            // csv.js Libby JSON filter
    },
  },
  prompts: {
    mediumNoun:       "audiobook",
    recommenderSystem: (ctx) => string,   // ai.js:82–91
    identifySystem:    (ctx) => string,   // ai.js:261
    repairSystem:      string,            // ai.js:229
    mappingFieldList:  string,            // ai.js:180, generated from fields in 1.5
    adultGuidance:     string,
    audienceChildren:  string,
    audienceTeens:     string,
    autoRecommendQuery: { empty: (ctx) => string, seeded: (ctx) => string }, // App.jsx:322–324
  },
})
```

`ui.jsx` exports `{ fieldIcons: { narrator: Mic, ... }, linkIcons: { audible: ... },
components: { AudiblePromo, ImportGuides } }`. Core reads it through
`PackProvider` as `pack.ui`; the server never sees it.

`providers.search` as a client function is **removed**: metadata search runs on the
server, so the pack supplies data the server reads (PROV-01..03). `badge` is
**removed** from Phase 1 and added in Phase 5, where it is first used.

**PACK-02** `defineCollection` MUST validate the config with a `zod` schema (zod is
already a dependency) checking **presence and type** of every key: strings are
non-empty strings, functions are functions, `fields` match FieldDef, `strings` has
exactly the reference key set (TEST-03). On failure it throws an Error naming every
bad path. Validation runs in tests, on the server, and in dev builds; production
client builds skip it (`import.meta.env.DEV`) so the bundle is unchanged — packs
are static code, and CI has already validated them.

> Given a pack config omitting `strings.statusWantLabel`, or with
> `effort.format: "12h"` (a string, not a function)
> When `defineCollection(config)` is called
> Then it throws an Error whose message contains `statusWantLabel` / `effort.format`
> Test: `test/pack-contract.test.js` — "rejects incomplete strings", "rejects
> mistyped members"

**PACK-03** The pack MUST NOT supply chrome branding — no app name, logo, accent,
page title or `recommended_by` value. Those are the brand's (BRAND-03).

**PACK-04** `src/packs/audiobooks/` MUST be the only pack in Phase 1, and its values
MUST reproduce today's strings exactly (INV-01; VIS-03 text diff is the check).

### Strings

**VOCAB-01** Copy is i18n-style: `src/packs/audiobooks/strings.js` is a flat object
of complete sentences keyed by name; core renders with `t(key, vars)` from
`src/core/strings.js` (`tRich` for strings with inline `<strong>`). **Whole
sentences, not assembled nouns** — compose from `itemSingular` only where today's
code already composes. The audiobook strings file is the **reference key set**;
there is no hand-maintained `VOCABULARY_KEYS`.

The audit (~544 occurrences: `libby` 279, `listen*` 132, `audible` 116,
`goodreads` 87, `narrator*` 66, `audiobook*` 30, `storygraph` 25, `overdrive` 9)
sizes the job; LINT-02 over each file as it moves is the completeness check. With
Libby, Goodreads, StoryGraph and OverDrive now core words, the strings that must
move are the `listen*`, `audible`, `narrator*`, `audiobook*` and user-collection
`library` hits. Known members:

| Key | AudioLib value |
|---|---|
| `itemSingular` / `itemPlural` | "audiobook" / "audiobooks" |
| `profileSingular` / `profilePlural` | "library" / "libraries" |
| `statusWantLabel` | "Want to Listen" |
| `youngGenreGroup` | "Young Listeners" |
| `secondaryCreatorLabel` | "Narrator" |
| `effortTotalLabel` | "Hours listened" |
| `searchPlaceholder` | "Search title, author, narrator…" |
| `nowSectionLabel` / `queueBarLabel` | "Now Reading" / "Listening" |
| `startAction` | "Start listening" |
| `holdStartTitle` | "Clear the hold and start listening to it now" (`Holds.jsx:119`) |
| `holdAddedAs` | "It'll be added to your library as <strong>Want to Listen</strong>." (`HoldModal.jsx:92`) |
| `libbyAbsent` | "Audible only" (`libbyStatus.js:106`) |
| `topSecondaryCreatorsLabel` | "Top narrators" |
| `longestLabel` / `repeatLabel` | "Longest listen" / "Re-listens" |
| `yearReviewTitle` | "Your year in audiobooks" |
| `profileEmpty` | "Your library is empty — hit <strong>+ Add</strong> to get started." (`App.jsx:1098`) |
| `profileLoadError` | "Couldn't load library: {message}" (`App.jsx:288`) |
| `profileCreateFirst`, `profileNamePrompt` | "Create your first library", "Name your library" |
| `sharedProfileFallback` | "Shared library" (`PublicProfile.jsx:287`) |
| `emptyState.<filter>` | the seven per-filter strings at `App.jsx:1100–1108` |
| `libbyTimelineSkipped` | "{n} non-audiobook entries skipped" (`csv.js:153`) |

The "Libby" brand words in `libbyBadge` (`"Libby"`, `"Libby on hold"`) stay literal
in core.

**VOCAB-02** No string literal containing a banned medium term MAY remain under
`src/core` — enforced by LINT-02, asserted by TEST-01.

**VOCAB-03** `STATUS_LABEL` MUST be assembled from `STATUS_SHORT`'s neutral members
plus `t("statusWantLabel")`. `read`, `reading`, `recommended` and `dnf` remain
literal — they are already medium-neutral.

**VOCAB-04** `ADULT_AUDIENCE_GUIDANCE`, `audienceInstruction` and every `ai.js`
prompt MUST take their medium wording from `pack.prompts`. The audience helpers
are shared by `ai.js` and `api/_lib/mcp-tools.js` and MUST remain a single
definition, in `core/lib/ai.js` (Node-safe), taking the pack as an argument.
`ai.js` is **not** moved unchanged: each of its five prompt sentences is a
`prompts` member, and the stubbed e2e (`/recommendation engine/i` in
`coverage.mjs:72`) keeps matching because the audiobook prompt text is identical.

**VOCAB-05** `holdGroupLabel` MUST stay literal — "These may be ready now" and
"N weeks" are medium-neutral.

### Libby and stats

**STRUCT-04** Libby moves to core in this step, once lint-clean:
`libbyStatus.js` → `core/lib/libby.js` (with `libbySearchUrl`), and `Holds.jsx` +
`HoldModal.jsx` → `core/components/`. Rationale: Libby lends ebooks; it is
StoryLib's spine.

**STRUCT-05** `libbySearchUrl` lives in `src/core/lib/libby.js` with signature
`libbySearchUrl(item, libbyKey, searchSegment)`. Callers pass
`pack.providers.libby.searchSegment`.

> Given `libbySearchUrl(item, "lapl", "ebooks")`
> When the URL is built
> Then it contains `/scope-auto/ebooks/` and is otherwise unchanged
> Test: `test/libby.test.js` — "libby url honours format segment"

**STATS-01** `computeStats(flat, year, pack)` MUST read effort from
`pack.effort.perItem` (replacing `duration_minutes` at `stats.js:43, 44, 54`) and
compute `topSecondaryCreators` by tallying the field with
`role: "secondaryCreator"` (replacing `tally(finishedEver, "narrator")` at `:108`).
`listeningYears` is renamed `finishedYears`; `mcp-tools.js` imports the new name.
The MCP passes the audiobook pack in Phase 1. Existing stats assertions in
`mcp-core.test.js` MUST pass unchanged.

### Branding

**BRAND-01** `src/brand/audiolib/` MUST hold the landing page (`Landing.jsx`, its
`FEATURES` and `STEPS` arrays) and brand assets, moved wholesale rather than
decomposed into core slots. It is exempt from LINT-02.

**BRAND-02** The brand id MUST be resolved **once**, at startup in `main.jsx`, by
`resolveBrandId()` in `src/core/brand.js`, and never re-resolved:

1. **Override** — `?app=<id>` on the URL, honoured **only** when the hostname is
   `localhost`, `127.0.0.1` or ends in `.vercel.app`; persisted to
   `sessionStorage` (try/catch) so reloads and `/share/` navigations in that tab
   keep it. Ignored on production hosts.
2. **Served entry** — `<meta name="app-brand" content="audiolib">` in the HTML
   entry the host rewrite served (Phase 2 adds `storylib`). This keeps brand and
   `og:` tags from one source.
3. **Default** — `import.meta.env.VITE_DEFAULT_BRAND ?? "audiolib"`.

> Given hostname `audiolib.io` and `?app=storylib`
> When `resolveBrandId()` runs
> Then it returns `"audiolib"`
> Test: `test/brand.test.js` — "production hosts ignore the override"; plus cases
> for localhost override, sessionStorage persistence, preview host, default.

`coverage.mjs` and `mobile-audit.mjs` honour `UI_TEST_BRAND` by adding `?app=` to
their first navigation. In Phase 1 only `audiolib` exists.

**BRAND-03** A brand object — `src/brand/audiolib/brand.js` — carries every chrome
string, injected through `BrandProvider`:

| Member | AudioLib value | Replaces |
|---|---|---|
| `name` | "AudioLib" | landing brand text; "recommended for you by AudioLib" (`App.jsx:1355/1363/1371`) |
| `recommenderName` | "AudioLib" | `recommended_by: "AudioLib"` at **`App.jsx:349`, `App.jsx:597`, `Recommend.jsx:169`** |
| `titleSuffix` | "AudioLib.io" | `document.title` at `App.jsx:294` |
| `affiliateDisclosure` | "As an Amazon Associate, AudioLib.io earns from qualifying purchases." | `App.jsx:1198` |
| `Landing` | component | `Landing.jsx` |

All three `recommended_by` writes go through one core helper,
`recommendationFields(brand)`. TEST-06(e) checks all three paths. In a Phase 5
borrowed library, the value is the brand of the chrome you are in — the app that
made the recommendation.

*Verified by:* full e2e + `test:visual --baseline` (text and pixels). The text
diff, not the 42 flows, is the copy safety net for this step.

## Step 1.3 — `App.jsx` into hooks

`src/App.jsx` is 1,482 lines with ~30 `useState` hooks, no router and no state
library, holding the header, library switcher, tab strip, filters, infinite scroll,
the auto-recommender and several inline components. Guarded by TEST-06's
characterization tests (written in 1.0) as well as e2e and visual.

**HOOK-01** State MUST be extracted into `useProfiles`, `useItems`, `useFilters`
and `usePrefs` under `src/core/hooks/`, **before** any core/pack seam is drawn
through `App.jsx`.

**HOOK-02** The auto-recommender (`App.jsx:297–360`) MUST move to
`src/core/lib/autoRecommend.js`, taking its prompt strings from
`pack.prompts.autoRecommendQuery` and its `recommended_by` from
`recommendationFields(brand)`. Its once-per-profile guard MUST move from the
component ref to a **module-level `Set` keyed by profile id** (the pattern
`db.snapshot` already uses), so a remount or a second hook instance cannot run it
twice; and before each insert it MUST re-count `recommended` rows from a fresh
`loadBooks`, skipping the insert if the target is already met. There is **no
database constraint** against duplicates today (verified: no unique index on
`books` titles), and Phase 1 adds none (INV-03); TEST-06(b)'s remount case moves
from `it.todo` to a passing test here. (A DB-level backstop is a Phase 3 option:
see SCHEMA-05.)

**HOOK-03** The three near-duplicate `RecExplainerCard` variants
(`App.jsx:1355/1363/1371`) MUST collapse to one component with a view prop.

**HOOK-04** `App.jsx` MUST end this step with **no inline components** and **no
state of its own beyond what composes the hooks** — every `useState` lives in a
hook under `src/core/hooks/`. No line-count target.

**HOOK-05** `useProfiles` / `useItems` MUST preserve the stale-response guard that
`activeIdRef` provides today (`App.jsx:280–286`): every async result is dropped
unless its profile id is still the active one. A single `activeProfileId` ref is
owned by `useProfiles` and passed to `useItems`. Checked by TEST-06(a) and VIS-07.

*Verified by:* TEST-06, full e2e, `test:visual --baseline`. Highest-risk step;
deploy alone.

## Step 1.4 — Components into core

**COMP-01** These MUST move to `src/core/components/`, taking words from `t()`,
extra fields from `pack.fields`, links from `pack.providers.deepLinks` and icons
from `pack.ui`: `BookCard.jsx` (→ `ItemCard`), `BookForm.jsx` (→ `ItemForm`),
`Recommend.jsx`, `SeriesModal`, `UpNext`, `Stats`, `Settings`, `Admin`,
`OnboardingWizard`, `Login`, `PublicProfile`, `ContactModal`, `ImportConfirm`,
`UpdateConfirm`, `PasteImport`, and `shared.jsx`.

**COMP-02** `AudiblePromo.jsx` and `ImportGuides.jsx` MUST move to
`src/packs/audiobooks/` and be exported through `ui.jsx` — both are wholly
shop-specific. Core renders them via `pack.ui.components` where today's code does.

**COMP-03** `ItemCard` MUST render pack fields through declared card slots
(FIELD-01), not by naming `narrator` or `duration_minutes`. A column on the row
that the active pack does not declare is **not rendered** (Phase 5's borrowed
libraries depend on this).

> Given a pack declaring no `secondary` card slot field, and an item row with a
> non-null `narrator`
> When `ItemCard` renders the item
> Then no secondary line is emitted and layout is unchanged
> Test: `test/components/item-card.test.jsx` — "omits unslotted fields"

**COMP-04** `ItemForm` MUST build its inputs from `pack.fields`. The hours/minutes
pair (`BookForm.jsx:420–440`) becomes form control `hm`, declared by the pack.
Saving MUST NOT null or drop columns the pack does not declare: the save payload is
the diff of declared fields only (FIELD-03 drops undeclared keys; it never writes
them).

**COMP-05** `Stats` MUST take `effort` and the secondary-creator role from the pack
(STATS-01 already did the logic).

**MCP-02** `McpTokens.jsx` and the MCP promo move to `src/mcp/`. `Settings` and the
shell expose an `extraSettingsSections` / `shellPromos` prop that `App.jsx` fills
with them; core names neither (LINT-04).

*Verified by:* TEST-06 component tests, full e2e, `test:visual --baseline`.

## Step 1.5 — Field registry, provider API and `api/_lib`

**FIELD-01** `src/core/fields.js` MUST define `FieldDef`, and `pack.fields` (plus
core's own field list) is the single source of truth for every item field:

```js
{
  key:         "narrator",
  type:        "text",                // text | int | date | bool | text[]
  role:        "secondaryCreator",    // optional semantic role
  label:       "Narrator",
  form:        { control: "text", group: "details" },
  card:        { slot: "secondary" }, // icon comes from pack.ui.fieldIcons.narrator
  csv:         { aliases: ["narrator", "narrators"], exportable: true },
  description: "Who narrates this audiobook",   // plain text; any consumer may use it
}
```

No `FieldDef` holds a component or icon, so `fields.js` and `pack.js` load in Node.

**FIELD-02** These enumerations MUST be replaced by generated equivalents:
`BOOK_COLUMNS` (`bookUtils.js:170`), `MAPPABLE_FIELDS` and `EXPORT_COLUMNS`
(`csv.js`), the merge-field list in `importBooks.js:48`, and the field list in the
AI mapping prompt (`ai.js:180`). The hand-written MCP tool JSON schemas are **not**
generated in Phase 1 (deferred to Phase 4, API-01).

> Given a new field added to `pack.fields`
> When the app builds
> Then it is writable via `cleanFields`, mappable on import, present in CSV export,
> merged on re-import and named in the AI mapping prompt — with no other file edited
> Test: `test/fields.test.js` — "one field definition reaches every src consumer"

**TEST-04b** `test/fields.test.js` — "MCP schemas match the registry": the set of
property names in `add_books` / `update_books` input schemas MUST equal the
writable field set for the audiobook pack. Fails when either side drifts.

**FIELD-03** `cleanBookFields` MUST become `cleanFields(fields, pack)` in
`core/lib/fields.js`, allowlisting core columns plus the pack's, preserving today's
behaviour: `"" → null`, series headers forced to `rating: null, status: null`,
non-positive ratings nulled, unknown keys dropped. `mcp-scope.js` passes
`packForKind("audiobook")` in Phase 1 (from `profiles.kind` in Phase 3).
**TEST-09's fixture MUST be unchanged by this step.** This is the only edit to
`mcp-scope.js` in Phase 1, and it ships as its own PR within the step.

**PROV-01** The client MUST tell the server which kind it is working with:
`searchBooks(q, limit, kind)`, `libbyAvailability(key, title, author, kind)` and
`seriesVolumes(asin, kind)` in `core/lib/metadata.js` append `&kind=<kind>`.
The Libby timeline importer takes `pack.providers.libby.timelineFormat`.

**PROV-02** `api/_lib/metadata-core.js` MUST read `kind`, resolve
`packForKind(kind)` from `src/packs/registry.js` (data-only, Node-safe), and take
from `pack.providers`: the metadata source order, the iTunes `media=` value
(`:137`), and the OverDrive `format=` list (`:214`). A missing `kind` resolves to
`"audiobook"` and logs a warning — safe, since every pre-Phase-4 client is an
audiobook client; from Phase 4 a missing `kind` returns 400. An unknown `kind`
returns 400 now.

> Given `kind=audiobook`
> When search and availability requests are built
> Then the outbound URLs are byte-identical to today's (stubbed `fetch`)
> Test: `test/metadata-core.test.js` — "audiobook kind builds today's URLs";
> "unknown kind is rejected"

**PROV-03** The MCP server resolves its pack from the bound profile (Phase 1:
always `audiobook`; Phase 3: `profiles.kind`) and passes it to `metadata-core`,
`computeStats` and `cleanFields`.

**API-03** The MCP design invariant MUST hold: `mcp-tools.js` MUST NOT import
`messages-core.js`. The server performs no inference of its own.

**API-04** `api/_lib/mcp-scope.js` MUST keep its table allowlist and its
`profile_id` filter on every read and every id-targeted write. It calls PostgREST
with the service key, so RLS does not apply and this file is the entire
authorization boundary. Phase 1 changes nothing about its scope — TEST-09 is the
proof.

**MCP-01** The MCP server is NOT core. It stays in `api/_lib/` (server) and
`src/mcp/` (token UI + token db functions), and MAY import `src/core` and
`src/packs/*/pack.js` (never `ui.jsx`); nothing in `src/core` MAY import it
(INV-02, LINT-04).

- **It owns** `mcp_tokens`, `mcp-scope.js`, `mcp-tools.js`, `src/mcp/db.js`,
  `McpTokens.jsx` and the MCP promo.
- **Tool names stay** (`get_library`, `update_library`, …). They are a public
  contract with connected Claude chats; renaming them breaks those connections.
  STRUCT-09's "profile" rule governs `src/core`, not this server.
- **Its wording** stays hand-written in Phase 1 and becomes pack-driven in Phase 4
  (API-01, API-02), when a second kind first needs it.

*Verified by:* `test/mcp-core.test.js` (48 cases) unchanged, TEST-09 unchanged,
plus a live MCP client call against a real library.

## Test requirements

**TEST-01** `test/core-boundary.test.js` (new, 1.0) MUST run ESLint's Node API
over `src/core` and assert zero errors, and over fixtures proving LINT-02 catches a
banned literal / template quasi / JSX text, ignores `addEventListener` and
`"duration_minutes"`, and that `no-restricted-imports` catches a pack import.

**TEST-02** `test/pack-contract.test.js` (new, 1.2) MUST assert PACK-02, including
a missing-key and a mistyped-value case per top-level group.

**TEST-03** A completeness test (1.2) MUST load every pack via
`src/packs/registry.js` and assert: its `strings` key set equals the audiobook
reference set; every `t("…")` key used in `src/core` (collected by AST, LINT-05)
exists in the reference set; and it declares every field role the core consumes.

**TEST-04** `test/fields.test.js` (new, 1.5) MUST assert FIELD-02 and TEST-04b.

**TEST-05** Existing suites MUST pass with no edits beyond import paths and renames:
`bookUtils`, `csv`, `metadata`, `metadata-core`, `importBooks`, `importPipeline`,
`holds`, `libbyStatus`, `libbyAvailability`, `ai-helpers`, `messages-core`,
`mcp-core`. Where a function gains a `pack`/`kind` argument, the test passes the
audiobook pack — that counts as a rename-level edit.

**TEST-06** Characterization and component tests — see Step 1.0. **MUST, before
Step 1.3.**

**TEST-07** `npm test` names test files explicitly rather than globbing; it MUST be
updated to include every new `node --test` file. Vitest files live under
`test/components/` and run via `npm run test:components`.

**TEST-08** Visual and copy comparison — VIS-01..07.

**TEST-09** MCP writable-column snapshot — see Step 1.0.

## Done when

INV-01 holds across all six steps (`test:visual --baseline` identical after 1.5);
the full suite and lint are green; `App.jsx` has no inline components or own state;
and **`src/core/**` contains no banned medium term in any string** (LINT-02 green,
with every LINT-03 exception carrying a reason).

Audiobook words legitimately remain — by design — in: `src/packs/audiobooks/**`,
`src/brand/audiolib/**`, `index.html`, `api/_lib/metadata-core.js` (the Audible
adapter), `api/_lib/mcp-tools.js` (until Phase 4), `scripts/`, `test/` and
comments anywhere.

---

# Part C — Phases 2–5 (plan, not yet specced)

Each ships to production on its own. Spec each one when it starts, informed by what
Phase 1 actually produced.

## Phase 2 — storylib.io live with a landing page

Prove the two-domain mechanism with a real deploy.

**Entries.** Vercel serves real files **before** rewrites, and `/` resolves to
`/index.html` on the filesystem — so a host rewrite would never reach `/`,
`/robots.txt` or `/sitemap.xml` while those files exist. Therefore:
- Rename the entry `index.html` → `audiolib.html` and add `storylib.html` (two Vite
  `build.rollupOptions.input` entries), each with its own `<meta name="app-brand">`,
  title, `og:` tags, favicon and JSON-LD. A dev-server middleware maps `/` and SPA
  paths to `audiolib.html` (or `storylib.html` when `?app=storylib`).
- Move `public/robots.txt` / `public/sitemap.xml` to `public/hosts/audiolib/` and
  `public/hosts/storylib/`, served by host rewrites. Favicons likewise.

**Rewrites — order matters.** The existing `/v1/` and `/share/` rules come first, or
storylib.io's API proxy and share links break:

```json
{ "rewrites": [
  { "source": "/v1/:path*", "destination": "/api/v1/:path*" },

  { "source": "/robots.txt",  "has": [{ "type": "host", "value": "storylib.io" }], "destination": "/hosts/storylib/robots.txt" },
  { "source": "/sitemap.xml", "has": [{ "type": "host", "value": "storylib.io" }], "destination": "/hosts/storylib/sitemap.xml" },
  { "source": "/robots.txt",  "destination": "/hosts/audiolib/robots.txt" },
  { "source": "/sitemap.xml", "destination": "/hosts/audiolib/sitemap.xml" },

  { "source": "/share/:path*", "has": [{ "type": "host", "value": "storylib.io" }], "destination": "/storylib.html" },
  { "source": "/share/:path*", "destination": "/audiolib.html" },

  { "source": "/(.*)", "has": [{ "type": "host", "value": "storylib.io" }], "destination": "/storylib.html" },
  { "source": "/(.*)", "destination": "/audiolib.html" }
]}
```

(`www.` variants redirect to the apex in the Vercel domain settings.) The catch-all
`/(.*)` must not swallow `/api/*`: Vercel routes functions before rewrites, but the
spike MUST confirm `/api/metadata` and `/api/mcp` still answer on both hosts.

**AUTH-01 — prerequisite, owner: Em** (needs dashboard access):
- Supabase → Auth → URL configuration: add `https://storylib.io/**` (and the
  preview pattern) to the redirect allow-list. Site URL stays audiolib.io.
- Google Cloud OAuth client: add storylib.io to authorised JavaScript origins and
  authorised domains; review the consent-screen app name (it currently names one
  brand — decide whether to make it neutral).
- `Login.jsx:31` redirects to `window.location.origin` and needs no change.
- Verify: sign in with Google on storylib.io end to end before announcing it.

*Verified by:* a real social-preview fetch (Slack, or the Facebook debugger) per
host returning that host's tags — fetched without running JavaScript; `curl` of
`/robots.txt` and `/sitemap.xml` per host; Google sign-in on both hosts; `/api/*`
on both hosts. **Independent of everything else; spike it any time.**

**Fallback — two Vercel projects** from the same repo and commit, each with its own
`vercel.json` and build entry. It makes per-host `robots`, `sitemap` and `og:`
trivial and adds no code drift. It costs duplicated env vars and secrets, two sets
of preview URLs, and two places to watch functions and logs. **Take it if the spike
shows any of: the `/` or static-file precedence can't be overcome cleanly, `/api/*`
misroutes, or per-host previews are unreliable.** Nothing else in this plan changes
either way.

## Phase 3 — Schema: `profiles.kind` and `page_count`

**No table rename.** `books` keeps its name; core calls rows "items" in code and
the table name lives in one constant in `core/lib/db.js` (plus `PublicProfile.jsx`
until it is routed through db). This delivers StoryLib with no compatibility window.

**SCHEMA-01** Release N — migration:

```sql
alter table public.profiles add column kind text not null default 'audiobook';
alter table public.profiles add constraint profiles_kind_check
  check (kind in ('audiobook', 'ebook'));

alter table public.books add column page_count int;
alter table public.books add constraint books_page_count_check
  check (page_count is null or page_count > 0);

alter table public.reading_goals drop constraint reading_goals_goal_type_check;
alter table public.reading_goals add  constraint reading_goals_goal_type_check
  check (goal_type in ('books', 'hours', 'pages'));
```

No `items.kind`, no `(profile_id, kind)` index, no kind-conditional CHECKs. A row's
kind is its profile's kind; nothing in the plan needs mixed-kind libraries. The
existing `duration_minutes` checks stay as they are. Adding a kind is one CHECK
edit.

**SCHEMA-02** Release N — code: `createProfile(name, ageGroup, kind)` always sends
`kind` (from the brand's default kind); `seed-local.mjs` captures and inserts
`kind`; MCP reads `profiles.kind` to pick its pack (PROV-03).

**SCHEMA-03** Release N+1 — once N has been live for a release and open tabs have
reloaded: `alter table public.profiles alter column kind drop default;`. From then a
profile insert that forgets `kind` fails loudly instead of silently becoming an
audiobook library. The migration runs before release N's code is deployed; the
default keeps pre-N tabs working in between.

**SCHEMA-04** Postgres stores NULLs in a per-row bitmap, so `narrator`,
`duration_minutes` and the Libby/hold columns NULL on ebook rows, and `page_count`
NULL on audiobook rows, cost nothing. `MAPPABLE_FIELDS` is generated per pack, so
an audiobook import cannot map a page count anyway.

**SCHEMA-05 (option)** A DB backstop for HOOK-02: a partial unique index
`on books (profile_id, lower(title)) where status = 'recommended'`. Only after
checking production for existing duplicates; skip if HOOK-02's guard has held.

> Supersedes an earlier `attrs jsonb` column for ebook fields. It bought a storage
> mode the audiobook pack would never exercise, cost `FieldDef` a `storage`
> discriminator and the registry a second write path, and gave ebook fields no DB
> typing. A field now costs a migration instead — the right trade at two packs. If a
> third kind or user-defined fields arrive, adding `attrs` then is a one-line
> migration that reworks nothing.

`isbn` is untyped `text` and the importers already prefer ISBN-13 into it
(`csv.js:59`, `csv.js:279`), as does the Open Library mapper
(`metadata-core.js:127`). `asin` is Amazon-wide (Kindle editions have one). Open
Library is already the fallback (`metadata-core.js:117`); promoting it is pack
config (PROV-02).

The `reading_goals` constraint change belongs to goals, which is core; it ships here
because the ebook pack needs a `pages` goal.

**Do not** rename `profiles` to `libraries` — referenced by RLS policies,
`mcp_tokens` and `user_settings` FKs, the `mcp-scope.js` allowlist, share URLs, seed
scripts and tests. Churn and risk for no gain.

⚠️ `20260603000050_grants.sql` sets `alter default privileges … grant all on tables
to anon, authenticated, service_role`. **Any new table is granted to `anon`
automatically**, so one created without `enable row level security` is
world-readable *and world-writable*. No new tables here; keep it on the checklist.

*Verified by:* rehearsal against a clone of production data (`npm run
db:clone-prod`), not just the seed. Confirm constraints (`\d+ public.profiles`,
`\d+ public.books`), that `/share/:profileId` still reads as `anon`, and that an
insert into `profiles` without `kind` fails after SCHEMA-03.

### Phase 3b (deferred, maybe never) — renaming `books` → `items`

Internal neatness only. If it is ever done:

- **Compatibility view for one release:** rename the table, then
  `create view public.books with (security_invoker = true) as select * from public.items;`
  with matching grants, so open tabs and the deployed MCP function keep working via
  `/rest/v1/books` until the new build is live and tabs have reloaded. A simple
  single-table view is auto-updatable, so writes pass through under the caller's
  RLS. Then `notify pgrst, 'reload schema';` and confirm PostgREST sees both. Drop
  the view the release after.
- **What a rename does not carry:** function bodies, scripts and cached clients.
  Inventory by `grep -rn "books"` at that time, not a fixed list. Today it includes
  `core/lib/db.js`, `PublicProfile.jsx:226`, `api/_lib/mcp-scope.js` (`TABLES` and
  ~6 refs), `api/_lib/mcp-tools.js`, `api/_lib/admin-core.js`, `scripts/seed-local.mjs`,
  `scripts/test-integration.js`, `scripts/refresh-metadata.js`,
  `scripts/backfill-covers.js`, `scripts/migrate-legacy.js`, and policies in
  `20260603000100_rls.sql` and `books_anon_read` in `20260603000200_public_read.sql`.
  TEST-09's `TABLES` assertion changes with it.

## Phase 4 — StoryLib as a real product

Ebook pack (`src/packs/ebooks/`): the strings file, `page_count` field,
`effort` over pages, Open Library first in `providers.metadata.sources`,
`libby: { searchSegment: "ebooks", overdriveFormats: ["ebook-overdrive", "ebook-epub-adobe", "ebook-kindle"], timelineFormat: "ebook" }`
(verify the OverDrive format ids against a live response). `isbn` and `asin` are
reused as they stand. Kindle/Kobo links come later — **StoryLib launches
Libby-only**. With PROV-01..03 in place this is data, not an API change.
`metadata-core` starts rejecting requests without `kind`.

The landing page gains a sign-in. The library list filters to the brand's kind;
"+ new library" creates that kind without asking.

**API-01** `mcp-tools.js` generates its input schemas from the registry and its tool
descriptions from the bound profile's pack (`prompts.mediumNoun`, `strings`) — its
own PR, reviewed as a change to the most security-sensitive file. TEST-04b becomes
a generation test; TEST-09 must stay unchanged for the audiobook pack.

**API-02** `renderTasteBlock` headings (`mcp-tools.js:184`) come from the pack:
`=== Listener profile ===`, `LISTENING NOW`, `NARRATORS THEY RETURN TO`, and the
"Present each pick with its Audible link" instruction.

**E2E-01** CI runs `coverage.mjs` and `mobile-audit.mjs` as a matrix over
`UI_TEST_BRAND: [audiolib, storylib]` against `localhost:5173` (BRAND-02 override).
The suite's copy assertions read expected text from the active pack's `strings.js`
instead of hard-coding it ("Create your first library", "Did you put this book on
hold?", …). Feasible today: CI already runs both suites against a local Supabase
stack with a self-provisioned account, and the override needs no host setup.

This phase is the test of whether Phase 1 worked. If the ebook pack takes more than
modest effort, the seam is in the wrong place.

## Phase 5 — The cross-app integration

A flag in `user_settings.settings` (per direction, e.g. `connected_kinds:
["ebook"]`) — no schema change, `settings` is already `jsonb`. When set, the switcher
gains a **"From StoryLib"** section listing that account's ebook libraries, badged.
**`badge: { name, icon }` is added to the pack contract here** (data in `pack.js`,
icon in `ui.jsx`). Opening one leaves the chrome alone; only item vocabulary,
fields and links change. If the user connects with no libraries of the other kind,
offer to create one — the cross-sell moment.

**Data the pack doesn't recognise.** A borrowed ebook library opened in AudioLib's
chrome may hold rows with `duration_minutes` or `narrator` set (imports, rows that
predate the kind). The active pack is the *library's* pack, so those columns are
**not shown and not editable**, and saves never touch them (COMP-03, COMP-04,
FIELD-03). Nothing is deleted. Stats use the library pack's `effort`.

**Open design question — where this is surfaced.** Decide against a working UI.

| Placement | For | Against |
|---|---|---|
| Settings → Connected apps | Conventional; best cross-sell surface | Nobody browses Settings for a library |
| Inside "+ new library" | Where users go wanting another library | Must be secondary or it reads as a peer choice |
| Permanent switcher section | Most discoverable | Advertises the other product to everyone |

*Verified by:* integration **off** — audiolib.io shows no ebook libraries anywhere;
**on** — badged, chrome stays AudioLib, items switch to ebook wording, page counts
and Libby ebook links; an ebook row carrying `duration_minutes` renders without it
and survives an edit with the value intact.

**Later, a combined view** spanning both kinds is a join on `profiles.kind in (…)`
across the account's libraries. ⚠️ If it reaches MCP: `mcp-scope.js` is the entire
authorization boundary. Widening reads MUST resolve sibling profile IDs server-side
from the token's `account_id`, never from client input, and every write MUST stay
pinned to the bound `profile_id`.

## Risks

| Risk | Why it matters | Mitigation |
|---|---|---|
| `App.jsx` decomposition (1.3) | 1,482 lines of hoisted `useState`; hardest extraction | TEST-06 characterization tests from 1.0; HOOK-01 ordering; HOOK-05; own deploy |
| Stale responses after a library switch (1.3) | `activeIdRef` guard can be lost in the hook split | HOOK-05, TEST-06(a), VIS-07 |
| Duplicate auto-recommendations (1.3) | No DB constraint; guard was a component ref | HOOK-02 module-level guard + re-count; SCHEMA-05 option |
| Copy drift (1.2) | ~544 vocabulary hits; e2e asserts on little product copy | VIS-01/03 page-text diff; LINT-02 per moved file |
| Non-deterministic screenshots | Clock, covers, fonts vary between runs | VIS-02; VIS-05 self-compare before trusting it |
| `mcp-scope.js` change (1.5) | Sole authorization boundary; service key, no RLS | TEST-09 column snapshot from 1.0; own PR; FIELD-03 |
| Server importing client code | `.jsx`, React, lucide in a Vercel function | Pack split (PACK-01); INV-02 lint on `core/lib` and `pack.js` |
| Pack skew | Core gains a slot; a pack silently renders nothing | PACK-02 (types), TEST-03, dual-pack e2e (E2E-01) |
| Host rewrites unproven | Phase 2 rests on it; static files beat rewrites | Entry rename + `public/hosts/`; spike early; fallback two projects |
| Second origin rejected by auth | Sign-in breaks on storylib.io | AUTH-01 before launch |
| `profiles.kind` default footgun | A forgotten `kind` silently means audiobook | CHECK constraint; SCHEMA-03 drops the default |
| Core importing pack code | Erodes the seam quietly | INV-02 / LINT-01 / TEST-01 |
| Mixed-kind UI (5) | A badged ebook library in AudioLib is a state nothing has rendered | COMP-03/04 rules; explicit e2e |
| A new field costs a migration (3) | Real columns, no jsonb escape hatch | Accepted at two packs; `attrs` stays a one-line migration if a third kind arrives |

## Standing verification

```bash
npm test                  # node --test suites (TEST-07 lists them)
npm run lint              # ESLint boundary + medium-copy rule (Phase 1 on)
npm run test:components   # vitest: App characterization, ItemCard, ItemForm
npm run test:e2e          # 42 Playwright steps
npm run test:mobile       # 390px + 320px layout audit
npm run test:visual -- --baseline   # Phase 1: text + pixel diff vs core-extraction-baseline
npm run db:reset          # migrations apply clean from scratch
npm run test:integration  # auth + RLS against live Supabase
```

Through Phase 1, any text or pixel change in `test:visual` is a regression until
proven otherwise.

---

# Appendix — Review resolutions

Each item in `REVIEW-core-extraction.md`, and where it is answered.

### §0 Gaps that force decisions later

| Review item | Resolution |
|---|---|
| INV-01 safety net doesn't exist (failure-only screenshots, no baselines, no compare) | Step 1.0: VIS-01..06 |
| 42 steps, not 43 | Corrected throughout |
| Pixel-identical needs fixed dates, local covers, frozen fonts | VIS-02, VIS-05 |
| VOCAB-02 bans "libby" but Libby moves to core | Libby is a core word (Decisions; LINT-02 excludes it) |
| 1.1 moves `ai.js`, Holds, HoldModal "unchanged" but their words move in 1.2 | INV-06 move rule; those files move in 1.2 (file-assignment table) |
| Decide whether "Libby" is core or pack | Core. Format words and "Audible" are pack (`libbyAbsent`, `holdStartTitle`, `holdAddedAs`) |
| "Your library is empty", "Couldn't load library" not in the table | `profileEmpty`, `profileLoadError` (+ `profileCreateFirst`, `profileNamePrompt`, `sharedProfileFallback`) |
| Grep can't tell identifiers from strings | ESLint AST rule LINT-02; identifiers checked separately (STRUCT-09, LINT-04) |
| MCP can't import a `.jsx` pack | PACK-01 split: Node-safe `pack.js` + client `ui.jsx`; icons out of FieldDef |
| Provider config assumed client-side; server hardcodes formats | `providers.search` removed; PROV-01..03 add `kind` to `/api/metadata`, pack data drives `media=` and `format=` |
| `Recommend.jsx` unassigned | COMP-01 (core), with BRAND-03 for `recommended_by` |
| `metadata.js`, `importBooks.js`, `importPipeline.js` unassigned | File-assignment table (1.1 / 1.5) |
| MCP-token functions in `db.js` | `src/mcp/db.js` (STRUCT-01, MCP-01) |
| `recommended_by: "AudioLib"` ×3 | BRAND-03 `recommendationFields(brand)` covers all three; TEST-06(e) |
| `document.title` branding | BRAND-03 `titleSuffix` (plus `affiliateDisclosure` and the explainer card's "by AudioLib", found while checking) |
| No brand for localhost / previews / e2e | BRAND-02 override → served entry → default; `UI_TEST_BRAND` |
| Pack path file vs directory; false "Done when" | Directory (PACK-01); "Done when" rewritten with the explicit list of places audiobook words remain |
| `libbySearchUrl` lands nowhere | `src/core/lib/libby.js`, signature in STRUCT-05 |

### §1 Hidden assumptions

| Review item | Resolution |
|---|---|
| `mcp-scope.js:27` also imports `src/` | STRUCT-06 lists both; FIELD-03 + TEST-09 |
| `stats.js` hardcodes `duration_minutes`; MCP imports `listeningYears` | STATS-01 (moves in 1.2, not 1.1) |
| e2e may not catch copy drift | Checked: ~10 copy assertions, the rest target seeded data. VIS-01/03 page-text diff is the copy net |
| Rename carries less than claimed (~80 `books` refs) | Rename deferred (Phase 3b) with a grep-driven inventory, not a fixed list |
| Auth needs config for a second origin | AUTH-01 |
| `robots.txt` / `sitemap.xml` files beat rewrites | Phase 2: moved under `public/hosts/`, entry renamed off `index.html` (same precedence issue for `/`) |
| `rejected_recommendations` in MCP is an authorization change | STRUCT-08 reworded; own PR + TEST-09 |

### §2 Top risks

| Review item | Resolution |
|---|---|
| `mcp-scope.js` rewrite | TEST-09 (exact set; forbids `id`/`profile_id`/`account_id`), lands in 1.0; FIELD-03 in its own PR |
| Phase 3 rename breaks clients mid-deploy | Rename deferred; 3b specifies a `security_invoker` compat view + `notify pgrst` |
| `items.kind default 'audiobook'` footgun | `items.kind` dropped; `profiles.kind` gets a CHECK, and SCHEMA-03 drops the default after one release |
| Step 1.3 guarded only by e2e | TEST-06 is a MUST in Step 1.0, with App-level characterization tests |
| Rewrite order | Phase 2 JSON includes existing rules first |

### §3 Edge cases and scale

| Review item | Resolution |
|---|---|
| Race on profile switch | HOOK-05, TEST-06(a), VIS-07 |
| Auto-recommender running twice | Verified no unique constraint. HOOK-02 module-level guard + re-count; TEST-06(b); SCHEMA-05 option |
| Unrecognised data in a borrowed library | Phase 5 rule; COMP-03 / COMP-04 / FIELD-03 |
| Malformed pack types | PACK-02 validates types with zod |
| `(profile_id, kind)` index pointless | Dropped with `items.kind` |

### §4 Over-engineering

| Review item | Resolution |
|---|---|
| `items.kind` duplicates `profiles.kind` | Dropped (SCHEMA-01) |
| `src/modules/` can wait | STRUCT-07 removed; rereads/goals/snapshots are plain core |
| HOOK-04 "under 400 lines" | Replaced by "no inline components; state lives in hooks" |
| MCP schema generation in Phase 1 | Deferred to Phase 4 (API-01), with TEST-04b parity guard now. API-02 deferred with it |
| `badge` unused until Phase 5 | Removed from Phase 1; added in Phase 5 |

### §5 Simpler alternatives

| Review item | Resolution |
|---|---|
| Flat strings + `t()` | VOCAB-01; `VOCABULARY_KEYS` removed; TEST-03 is a key-set comparison |
| ESLint for boundaries | LINT-01..05 |
| Skip the Phase 3 rename | Adopted |
| Two Vercel projects may be simpler | Kept as the fallback with explicit switch criteria; one project stays the default (see "Not adopted") |

### §6 Questions

| # | Answer |
|---|---|
| 1 | Libby is core |
| 2 | Yes — `pack.js` / `ui.jsx`; the server gets `kind` as a query param (PROV-01/02) or from the bound profile (PROV-03) |
| 3 | File-assignment table |
| 4 | Yes, Step 1.0; VIS-02 fixes clock, covers, fonts, motion |
| 5 | BRAND-02 |
| 6 | No |
| 7 | Neither needed — no rename. If 3b happens: compat view for one release |
| 8 | Not yet confirmed. AUTH-01, owner Em |
| 9 | TEST-09 |
| 10 | Yes — E2E-01, via the BRAND-02 localhost override |

### "Still needs inspection"

| Item | Finding |
|---|---|
| How many e2e steps assert on exact copy | ~10 product-copy assertions across the 42 steps; most `getByText` target seeded titles |
| `withStatusEffects`, `goodreadsSearchUrl` free of audiobook terms | Yes in code; one comment says "Listening" |
| Unique constraint against duplicate recommendations | None on `books` (only `rejected_recommendations` has one) |
| Every string in `ai.js` | Five prompt sentences carry audiobook/Audible/library wording (lines 82, 91, 180, 229, 261); all become `prompts` members (VOCAB-04) |

### Not adopted

- **Two Vercel projects as the primary Phase 2 approach.** One host serving every
  domain is the chosen architecture, and two projects double env vars, secrets,
  previews and function monitoring. The review's point is kept as the documented
  fallback with concrete criteria for switching.
