# Adding ebooks: AudioLib + StoryLib

**Part A — Design record** (why) · **Part B — Phase 1 spec** (executable) ·
**Part C — Phases 2–5 plan** (not yet specced) · **Appendix — What changed**

> Revised 2026-12-06 to the **lighter version**: one app that knows about kinds,
> with no `src/core` / `src/packs` extraction. The 2026-11-25 plan (full core
> extraction), and the review it was revised against, are in git history at
> `f26b291` (`PLAN-core-extraction.md`, `REVIEW-core-extraction.md`) if a third
> kind ever makes that approach worth doing.

---

# At a glance

**The idea:** one app, two brands. Same code, same database, so both always get
every update. The app is told which **kind** of library it is showing (audiobook
or ebook) and looks up words, fields and links for that kind. Code that differs
between kinds branches on `kind` where it is used.

**Phase 1 — Make AudioLib kind-aware** *(users see nothing change)*
- First, a safety net: page-text comparison and a snapshot of what MCP can write
- Collect every audiobook word into one strings file
- Make one list of book fields per kind, used everywhere
- Let the server ask "which kind?" when it searches metadata or Libby
- Pull the brand (name, title, `recommended_by`) out of the code
- Ship each of these separately

**Phase 2 — Put StoryLib.io online** *(unchanged)*
- Point the new domain at the same app
- Give it its own landing page, robots and sitemap
- Add the domain to Supabase and Google sign-in

**Phase 3 — Let the database hold more than audiobooks** *(unchanged)*
- Add a "kind" column to libraries (not to books), and `page_count`
- Keep the `books` table name

**Phase 4 — Launch StoryLib for real**
- Write the ebook strings file and field list
- Add inline branches where the ebook screens really differ
- Run every test against both apps

**Phase 5 — Connect the two apps** *(unchanged)*

**Along the way**
- Nothing changes for AudioLib users until Phase 4
- Every phase can be deployed on its own; you can stop after any of them
- Phase 1 is now roughly a third of its former size

---

# Part A — Design record

## Context

AudioLib.io is a Vite + React SPA (~11k lines) with Vercel functions in `api/`, one
Supabase project, and an MCP server — all in one repo, all written in audiobook
vocabulary. The goal is to launch **StoryLib.io**, an ebook version, without
splitting the codebase, so every improvement reaches both automatically.
AudioLib must stay **identical for its users** throughout.

The middle layer is mostly generic: `db.js` is plain CRUD, RLS is structural,
`stats.js` is shared by app and MCP, and `profiles` is already a multi-library
table. Ebooks are the closest sibling to audiobooks: Libby lends both, Goodreads
and StoryGraph export both, Open Library covers both.

## The design

**One repo. One codebase. One database. One deployment. One host serving every
domain — the web address decides the experience.**

- **The address picks the brand** — landing page, name, chrome, previews.
- **The library's `kind` picks the contents** — words, fields, links.
- **The domain is the product.** Each has its own landing page, title, `og:` tags,
  favicon, robots and sitemap. Chrome never changes while you're in a domain.
- **Each app shows its own libraries by default.** Cross-app libraries are an
  opt-in integration, badged (Phase 5).
- **The user never switches domains**, so there is no SSO to build. Supabase's and
  Google's allow-lists still need storylib.io (Phase 2, AUTH-01).

### Why lighter

The earlier plan moved every shared file into `src/core`, kept every medium word
out of it with a custom ESLint rule, defined a validated pack contract, and broke
`App.jsx` into hooks first. That buys a clean seam for many kinds, or for shipping
the core as a library. With **two kinds**, neither is needed: a strings file per
kind, a field list per kind and a handful of `kind ===` branches do the job, and
the dual-brand e2e run (Phase 4) catches words that leak across.

**When to revisit:** a third kind (podcasts, comics, films) is planned, or the
`kind ===` branches pass roughly 25 sites. The strings files and field lists built
here are exactly what a later extraction would turn into packs, so none of this
work is thrown away.

### Decisions

| Axis | Choice |
|---|---|
| Code layout | Files stay where they are. New: `src/kinds/` (per-kind config) and `src/brand/` (per-domain config). No `src/core`, no packs |
| Deploy | One Vercel project, two domains, host-based rewrites (fallback: two projects, Phase 2) |
| Auth | Existing Google OAuth. Config change only (AUTH-01) |
| Data model | Today's `books` table, kept under that name. `kind` lives on `profiles` only |
| Field storage | Real columns for every field. No `attrs jsonb` |
| Kind config | One data-only, Node-safe file per kind (`src/kinds/audiobook.js`): strings, fields, effort, Libby/metadata settings, AI prompt wording. Importable by `api/` |
| Strings | Flat object of whole sentences per kind + `t(key, vars)`. The audiobook file is the reference key set |
| Differences in screens | Inline `kind === "ebook"` branches where the UI differs; icons chosen in the component |
| Libby / holds | Shared by both kinds. "Libby", "OverDrive", "Goodreads", "StoryGraph" stay literal; "listen", "audiobook", "narrator" and "Audible" come from the kind's strings |
| MCP server | Stays as it is. Its tool names are a public contract and do not change. Wording becomes kind-aware in Phase 4 |
| Leak protection | No lint rule. Page-text diff in Phase 1; e2e over both brands from Phase 4 |
| `App.jsx` | Not broken up as part of this plan. Edited in place where strings and fields change |

> Supersedes the 2026-11-25 decisions on `src/core` / `src/packs` / `src/mcp`
> directories, the pack contract and its zod validation, the medium-copy ESLint
> rule, the `App.jsx` hook extraction, pixel-identical screenshots, and the
> component-test stack. See the appendix.

## Why drift can't happen

One bundle, one deploy, one database — two versions cannot be live. The residual
risk is **kind skew**: a feature is built for audiobooks and quietly shows
audiobook words or fields to ebook users. Guarded by the strings key-set test
(TEST-03), the field-list test (TEST-04), and from Phase 4 the e2e suite running
against both brands in CI.

---

# Part B — Phase 1 spec: AudioLib becomes kind-aware

**Objective.** audiolib.io reads its words, fields and provider settings from
`src/kinds/audiobook.js` and its chrome from `src/brand/audiolib.js`, with no
user-visible change and no database change.

Five steps (1.0–1.4), each independently deployable. Keyword usage per RFC 2119.

## Global invariants

**INV-01** Phase 1 MUST NOT produce any user-visible change — copy, layout, ordering
or behaviour.

> Given the text baseline captured by VIS-01 from tag `kind-aware-baseline`
> When `npm run test:copy -- --baseline` runs after any step
> Then all `coverage.mjs` steps pass and every captured page's visible text is
> identical
> Test: `scripts/ui-test/copy-diff.mjs` (VIS-01..03)

**INV-02** `src/kinds/*.js` and `src/brand/*.js` MUST stay data-only and Node-safe:
no import of `react`, `react-dom`, `lucide-react` or any `.jsx` file. `api/`
imports them. Checked by TEST-01.

**INV-03** Phase 1 MUST NOT alter the database schema. `profiles.kind` and
`books.page_count` arrive in Phase 3.

**INV-04** Each step MUST leave the app deployable with the full suite green:
`npm test`, `npm run test:e2e`, `npm run test:mobile`, `npm run test:copy`.

**INV-05** Every list of item fields in `src/` MUST derive from the kind's field
list (FIELD-01). The MCP tool schemas are exempt until Phase 4 but MUST pass the
parity test TEST-04b in the meantime.

## Step 1.0 — Safety net

No application code changes. Ships alone.

**VIS-01** `coverage.mjs` and `mobile-audit.mjs` MUST gain a capture mode
(`UI_TEST_CAPTURE=<dir>`): after each step passes, write `<dir>/<step>.txt` from
`document.body.innerText`, whitespace-normalised. No screenshots — pixel identity
is not a goal of the lighter plan, since no layout code is restructured.

**VIS-02** Capture MUST be deterministic for text: install a fixed clock before the
first navigation (`page.clock.install({ time: "2026-06-15T12:00:00Z" })`) so hold
countdowns, "today" and year-in-review are stable, and write the seeded account's
dates relative to it. Two captures of the untouched baseline MUST compare
identical before the harness counts as the INV-01 gate.

**VIS-03** `scripts/ui-test/copy-diff.mjs` (`npm run test:copy`) compares a capture
with a baseline and prints an exact diff. `--baseline` checks tag
`kind-aware-baseline` out into a git worktree, captures there, captures `HEAD`,
and compares. Baselines are never committed. CI runs it on PRs into master during
Phase 1.

**TEST-09** `test/mcp-scope-columns.test.js` MUST snapshot the exact set of columns
`cleanBookFields` lets through for an insert and for an update, as called by
`mcp-scope.js`, into `test/fixtures/mcp-writable-columns.json`. It fails if the set
changes without the fixture being edited, and fails unconditionally if `id`,
`profile_id`, `account_id`, `created_at` or `updated_at` is ever writable. It also
asserts `TABLES` in `mcp-scope.js` equals
`["books","book_reads","profiles","user_settings","mcp_tokens"]`.

*Verified by:* the baseline compares identical to itself; TEST-09 green.

## Step 1.1 — Kind config and strings

**KIND-01** Add `src/kinds/audiobook.js`, a plain object (no factory, no schema):

```js
export default {
  kind: "audiobook",
  strings,                         // ./audiobook.strings.js (VOCAB-01)
  fields,                          // FIELD-01, filled in Step 1.3
  effort: {
    column: "duration_minutes",
    perItem: (item) => item.duration_minutes ?? 0,
    format: (minutes) => string,   // "12h"; ebook: "340 pages"
  },
  genreGroups: { Fiction: [...], Nonfiction: [...], "Young Listeners": [...] },
  libby: {
    searchSegment: "audiobooks",                             // libbySearchUrl
    overdriveFormats: ["audiobook-overdrive", "audiobook-mp3"], // metadata-core.js:214
    timelineFormat: "audiobook",                             // csv.js Libby JSON filter
  },
  metadata: { sources: ["audible", "openlibrary", "itunes"], itunesMedia: "audiobook" },
  prompts: { mediumNoun, recommenderSystem, identifySystem, repairSystem,
             adultGuidance, audienceChildren, audienceTeens, autoRecommendQuery },
};
```

`src/kinds/index.js` exports `kindConfig(kind)`, which throws on an unknown kind.
Phase 1 has only `audiobook`, and the app always uses it (Phase 3 reads
`profiles.kind`).

**KIND-02** A `KindProvider` / `useKind()` context in `src/kinds/KindContext.jsx`
gives components the active config and `t()`. `App.jsx` wraps the shell in it.

**VOCAB-01** Copy is i18n-style: `src/kinds/audiobook.strings.js` is a flat object
of **whole sentences** keyed by name; components render with `t(key, vars)`
(`tRich` for strings with inline `<strong>`). Move the user-facing `listen*`,
`audiobook*`, `narrator*`, `Audible` and user-collection "library" wording. Known
members, from the earlier audit:

| Key | AudioLib value |
|---|---|
| `itemSingular` / `itemPlural` | "audiobook" / "audiobooks" |
| `profileSingular` / `profilePlural` | "library" / "libraries" |
| `statusWantLabel` | "Want to Listen" |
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

The table is a starting point, not the full set; a grep for
`/listen|audiobook|narrat|audible|librar(y|ies)/i` in rendered strings is the
working list. "Library" in the *public library* sense (Libby: "Library holds",
"your library doesn't carry it") stays literal — it means the same thing for
ebooks.

**VOCAB-02** `STATUS_LABEL` is assembled from `STATUS_SHORT`'s neutral members plus
`t("statusWantLabel")`. `read`, `reading`, `recommended` and `dnf` stay literal.

**VOCAB-03** `ADULT_AUDIENCE_GUIDANCE`, `audienceInstruction` and the five `ai.js`
prompt sentences (lines 82, 91, 180, 229, 261) take medium wording from
`config.prompts`. The audience helpers stay one definition, shared by `ai.js` and
`api/_lib/mcp-tools.js`, taking the config as an argument. The stubbed e2e match
on `/recommendation engine/i` (`coverage.mjs:72`) keeps working because the
audiobook prompt text is unchanged.

**STATS-01** `computeStats(flat, year, config)` reads effort from
`config.effort.perItem` (replacing `duration_minutes` at `stats.js:43, 44, 54`) and
tallies the field with `role: "secondaryCreator"` (replacing `"narrator"` at
`:108`; until Step 1.3 the audiobook config can name `narrator` directly). The MCP
passes the audiobook config. Existing assertions in `mcp-core.test.js` pass
unchanged.

**LIBBY-01** `libbySearchUrl(item, libbyKey, searchSegment)`; callers pass
`config.libby.searchSegment`. The Libby timeline importer takes
`config.libby.timelineFormat`.

> Given `libbySearchUrl(item, "lapl", "ebooks")`
> Then the URL contains `/scope-auto/ebooks/` and is otherwise unchanged
> Test: `test/libby.test.js` — "libby url honours format segment"

Ship 1.1 as several PRs by area (strings in components; prompts; stats and Libby)
if one is too large to review. Each must keep `test:copy --baseline` identical.

*Verified by:* full e2e + `test:copy --baseline`; TEST-03.

## Step 1.2 — Brand

**BRAND-01** `resolveBrandId()` in `src/brand/index.js` runs **once**, at startup
in `main.jsx`:

1. **Override** — `?app=<id>`, honoured **only** on `localhost`, `127.0.0.1` or
   `*.vercel.app`; persisted to `sessionStorage` (try/catch) so reloads and
   `/share/` navigations in that tab keep it.
2. **Served entry** — `<meta name="app-brand" content="audiolib">` in the HTML entry
   the host rewrite served (Phase 2 adds `storylib`).
3. **Default** — `import.meta.env.VITE_DEFAULT_BRAND ?? "audiolib"`.

> Given hostname `audiolib.io` and `?app=storylib`
> Then `resolveBrandId()` returns `"audiolib"`
> Test: `test/brand.test.js` — plus localhost override, sessionStorage, preview
> host, default

`coverage.mjs` and `mobile-audit.mjs` honour `UI_TEST_BRAND` by adding `?app=` to
their first navigation.

**BRAND-02** `src/brand/audiolib.js` carries every chrome string, read through a
`useBrand()` context:

| Member | AudioLib value | Replaces |
|---|---|---|
| `name` | "AudioLib" | landing brand text; "recommended for you by AudioLib" (`App.jsx:1355/1363/1371`) |
| `recommenderName` | "AudioLib" | `recommended_by: "AudioLib"` at `App.jsx:349`, `App.jsx:597`, `Recommend.jsx:169` |
| `titleSuffix` | "AudioLib.io" | `document.title` at `App.jsx:294` |
| `affiliateDisclosure` | "As an Amazon Associate, AudioLib.io earns from qualifying purchases." | `App.jsx:1198` |
| `defaultKind` | "audiobook" | the kind a new library gets (Phase 3) |

`Landing.jsx` stays where it is; `App.jsx` picks the landing component by brand id
(StoryLib's arrives in Phase 2). All three `recommended_by` writes go through one
helper, `recommendationFields(brand)`.

*Verified by:* `test/brand.test.js`, full e2e, `test:copy --baseline`.

## Step 1.3 — One field list

**FIELD-01** `config.fields` is the single list of the kind's item fields, on top
of a short list of shared columns (title, author, series, status, rating, dates,
Libby/hold columns, …) in `src/kinds/sharedFields.js`. A field entry is plain data:

```js
{
  key: "narrator",
  type: "text",                    // text | int | date | bool | text[]
  role: "secondaryCreator",        // optional
  label: "Narrator",
  form: { control: "text", group: "details" },
  card: { slot: "secondary" },
  csv: { aliases: ["narrator", "narrators"], exportable: true },
  description: "Who narrates this audiobook",
}
```

Icons are not in the field list; `BookCard` and `BookForm` choose them in the
component. The hours/minutes pair (`BookForm.jsx:420–440`) is control `hm`.

**FIELD-02** These enumerations MUST be replaced by values derived from the field
list: `BOOK_COLUMNS` (`bookUtils.js:170`), `MAPPABLE_FIELDS` and `EXPORT_COLUMNS`
(`csv.js`), the merge-field list in `importBooks.js:48`, and the field list in the
AI mapping prompt (`ai.js:180`).

> Given a new field added to `config.fields`
> Then it is writable via `cleanFields`, mappable on import, present in CSV export,
> merged on re-import and named in the AI mapping prompt, with no other file edited
> Test: `test/fields.test.js` — "one field definition reaches every consumer"

**FIELD-03** `cleanBookFields` becomes `cleanFields(fields, config)`: shared columns
plus the kind's, preserving today's behaviour (`"" → null`, series headers forced to
`rating: null, status: null`, non-positive ratings nulled, unknown keys dropped).
`mcp-scope.js:27` passes `kindConfig("audiobook")`. **TEST-09's fixture MUST be
unchanged.** This is the only edit to `mcp-scope.js` in Phase 1 and ships as its
own PR — that file is the entire authorization boundary for the MCP server.

**FIELD-04** `BookCard` renders the kind's `card` slots rather than naming
`narrator` and `duration_minutes`; `BookForm` builds its kind-specific inputs from
the field list. A saved form sends only declared fields, so a column the kind does
not declare is never nulled (Phase 5 relies on this).

*Verified by:* TEST-04, TEST-09 unchanged, full e2e, `test:copy --baseline`.

## Step 1.4 — The server asks "which kind?"

**PROV-01** `searchBooks(q, limit, kind)`, `libbyAvailability(key, title, author,
kind)` and `seriesVolumes(asin, kind)` in `src/lib/metadata.js` append
`&kind=<kind>`.

**PROV-02** `api/_lib/metadata-core.js` reads `kind`, resolves `kindConfig(kind)`,
and takes from it the metadata source order, the iTunes `media=` value (`:137`) and
the OverDrive `format=` list (`:214`). A missing `kind` resolves to `"audiobook"`
and logs a warning until Phase 4, when it becomes a 400. An unknown `kind` is a 400
now.

> Given `kind=audiobook`
> Then outbound URLs are byte-identical to today's (stubbed `fetch`)
> Test: `test/metadata-core.test.js` — "audiobook kind builds today's URLs";
> "unknown kind is rejected"

**PROV-03** The MCP server uses the audiobook config in Phase 1 and
`profiles.kind` from Phase 3, passing it to `metadata-core`, `computeStats` and
`cleanFields`. `mcp-tools.js` MUST NOT import `messages-core.js` (the server does
no inference of its own), and `mcp-scope.js` keeps its table allowlist and
`profile_id` filter on every read and id-targeted write.

*Verified by:* `test/mcp-core.test.js` unchanged, TEST-09 unchanged, a live MCP
call against a real library.

## Test requirements

**TEST-01** `test/kinds.test.js` imports every `src/kinds/*.js` and
`src/brand/*.js` file under plain Node (proving INV-02).

**TEST-03** Every kind's `strings` key set equals the audiobook reference set, and
every literal key passed to `t("…")` in `src/` exists in it (collected by a regex
over the source; `t()` calls take literal keys).

**TEST-04** `test/fields.test.js` asserts FIELD-02, plus **TEST-04b**: the property
names in the `add_books` / `update_books` MCP input schemas equal the writable
field set for the audiobook kind.

**TEST-05** Existing suites pass with no edits beyond passing the audiobook config
where a function gains a `config` / `kind` argument.

**TEST-07** `npm test` names test files explicitly; add every new file.

**TEST-09** MCP writable-column snapshot — Step 1.0.

## Done when

`test:copy --baseline` is identical after 1.4; the suite is green; every rendered
audiobook word comes from `src/kinds/audiobook.strings.js`; every field list
derives from `config.fields`; and `/api/metadata` takes `kind`.

## Optional, separate from this plan

Worth doing on their own merits; none blocks StoryLib.

- **Auto-recommender duplicate guard.** The once-per-profile guard is a component
  ref (`App.jsx:297–360`), and there is no unique index on `books` titles, so a
  remount can insert duplicate recommendations. Move the guard to a module-level
  `Set` keyed by profile id and re-count `recommended` rows before inserting.
- **Breaking up `App.jsx`** (1,482 lines, ~30 `useState`). Easier after Phase 1,
  since strings and fields will already be out of it.
- **Bundle size** — see `to-do.md`.

---

# Part C — Phases 2–5 (plan, not yet specced)

Each ships to production on its own. Spec each one when it starts.

## Phase 2 — storylib.io live with a landing page

Prove the two-domain mechanism with a real deploy.

**Entries.** Vercel serves real files **before** rewrites, and `/` resolves to
`/index.html` on the filesystem — so a host rewrite would never reach `/`,
`/robots.txt` or `/sitemap.xml` while those files exist. Therefore:
- Rename `index.html` → `audiolib.html` and add `storylib.html` (two Vite
  `build.rollupOptions.input` entries), each with its own `<meta name="app-brand">`,
  title, `og:` tags, favicon and JSON-LD. A dev-server middleware maps `/` and SPA
  paths to `audiolib.html` (or `storylib.html` when `?app=storylib`).
- Move `public/robots.txt` / `public/sitemap.xml` to `public/hosts/audiolib/` and
  `public/hosts/storylib/`, served by host rewrites. Favicons likewise.
- Add `src/brand/storylib.js` and a StoryLib landing component.

**Rewrites — order matters.** The existing `/v1/` and `/share/` rules come first:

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

(`www.` variants redirect to the apex in Vercel's domain settings.) The spike MUST
confirm `/api/metadata` and `/api/mcp` still answer on both hosts.

**AUTH-01 — prerequisite, owner: Em** (needs dashboard access):
- Supabase → Auth → URL configuration: add `https://storylib.io/**` (and the
  preview pattern) to the redirect allow-list. Site URL stays audiolib.io.
- Google Cloud OAuth client: add storylib.io to authorised JavaScript origins and
  domains; decide whether the consent-screen app name should be neutral.
- `Login.jsx:31` redirects to `window.location.origin` and needs no change.

*Verified by:* a real social-preview fetch per host (no JavaScript run); `curl` of
`/robots.txt` and `/sitemap.xml` per host; Google sign-in and `/api/*` on both
hosts. **Independent of Phase 1; spike it any time.**

**Fallback — two Vercel projects** from the same repo and commit, if the spike shows
static-file precedence can't be overcome cleanly, `/api/*` misroutes, or per-host
previews are unreliable. Costs duplicated env vars, secrets, previews and log
views; no code drift.

## Phase 3 — Schema: `profiles.kind` and `page_count`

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

No `books.kind`: a row's kind is its library's kind.

**SCHEMA-02** Release N — code: `createProfile(name, ageGroup, kind)` always sends
`kind` (from `brand.defaultKind`); the app picks `kindConfig(profile.kind)` for the
active library; `seed-local.mjs` captures and inserts `kind`; MCP reads
`profiles.kind` (PROV-03).

**SCHEMA-03** Release N+1, once N has been live and open tabs have reloaded:
`alter table public.profiles alter column kind drop default;` so a forgotten `kind`
fails loudly instead of silently meaning audiobook.

**No renames.** `books` and `profiles` keep their names — they are referenced by RLS
policies, FKs, `mcp-scope.js`, share URLs, seed scripts and tests.

⚠️ `20260603000050_grants.sql` grants every new table to `anon` by default, so a new
table without `enable row level security` is world-readable *and* writable. No new
tables here; keep it on the checklist.

*Verified by:* rehearsal against a clone of production (`npm run db:clone-prod`);
confirm constraints, that `/share/:profileId` still reads as `anon`, and that an
insert into `profiles` without `kind` fails after SCHEMA-03.

## Phase 4 — StoryLib as a real product

- `src/kinds/ebook.js` and `ebook.strings.js`: the strings, a `page_count` field,
  effort over pages, Open Library first in `metadata.sources`,
  `libby: { searchSegment: "ebooks", overdriveFormats: ["ebook-overdrive", "ebook-epub-adobe", "ebook-kindle"], timelineFormat: "ebook" }`
  (verify the format ids against a live response). **StoryLib launches
  Libby-only** — no Kindle/Kobo links yet.
- Inline `kind === "ebook"` branches where the screens really differ: no Audible
  promo or import guides, page-count control in place of hours/minutes, the
  card's secondary line, stats labels.
- The library list filters to the brand's kind; "+ new library" creates that kind
  without asking. `metadata-core` starts rejecting requests without `kind`.
- **MCP wording:** `mcp-tools.js` builds its input schemas from the field list and
  its descriptions and `renderTasteBlock` headings (`=== Listener profile ===`,
  `LISTENING NOW`, `NARRATORS THEY RETURN TO`, "…with its Audible link") from the
  bound library's kind. Its own PR; TEST-09 stays unchanged for audiobooks.
- **E2E-01:** CI runs `coverage.mjs` and `mobile-audit.mjs` as a matrix over
  `UI_TEST_BRAND: [audiolib, storylib]`. Copy assertions read expected text from
  the active kind's strings file. **This is the main guard against audiobook words
  leaking into StoryLib**, so add a check that no StoryLib page's text matches
  `/listen|audiobook|narrat|audible/i`.

## Phase 5 — The cross-app integration

A flag in `user_settings.settings` (e.g. `connected_kinds: ["ebook"]`) — no schema
change. When set, the switcher gains a **"From StoryLib"** section listing that
account's ebook libraries, badged. Opening one keeps the chrome; words, fields and
links follow the library's kind. Columns the kind doesn't declare are not shown,
not editable, and never overwritten (FIELD-04). If the user has no library of the
other kind, offer to create one.

**Open question — where this lives:** Settings → Connected apps; inside
"+ new library"; or a permanent switcher section. Decide against a working UI.

*Verified by:* integration **off** — audiolib.io shows no ebook libraries;
**on** — badged, AudioLib chrome, ebook words and fields, and an ebook row carrying
`duration_minutes` survives an edit with the value intact.

⚠️ If a combined view ever reaches MCP: `mcp-scope.js` is the entire authorization
boundary. Sibling profile IDs MUST be resolved server-side from the token's
`account_id`, and writes stay pinned to the bound `profile_id`.

## Risks

| Risk | Mitigation |
|---|---|
| Copy drift while moving strings (1.1) | `test:copy --baseline` text diff; TEST-03 |
| Audiobook words leak into StoryLib | E2E-01 dual-brand run + the leak check; TEST-03 key parity |
| `kind ===` branches spread | Revisit trigger in Part A (third kind, or ~25 sites) |
| `mcp-scope.js` change (1.3) | TEST-09 from 1.0; own PR; FIELD-03 |
| Server importing client code | INV-02; TEST-01 |
| Host rewrites unproven (2) | Entry rename + `public/hosts/`; spike early; two-project fallback |
| Sign-in rejected on storylib.io | AUTH-01 before launch |
| `profiles.kind` default footgun | CHECK constraint; SCHEMA-03 drops the default |
| A new field costs a migration | Accepted at two kinds |

## Standing verification

```bash
npm test                          # node --test suites
npm run test:e2e                  # Playwright flows
npm run test:mobile               # 390px + 320px layout audit
npm run test:copy -- --baseline   # Phase 1: page-text diff vs kind-aware-baseline
npm run db:reset                  # migrations apply clean
npm run test:integration          # auth + RLS against live Supabase
```

---

# Appendix — What changed from the 2026-11-25 plan

**Dropped**
- `src/core`, `src/packs`, `src/mcp` directories and the file-assignment table.
- The pack contract (`defineCollection`, zod validation, `ui.jsx` split, registry).
- ESLint boundary rules (LINT-01..05) and the core-boundary test.
- Breaking `App.jsx` into hooks (HOOK-01..05) and the component-test stack with its
  characterization tests (TEST-06) — they existed to guard that step.
- Pixel-identical screenshots (VIS pixel diff, fonts, cover routing).
- Generating a distributable core.

**Kept, renamed or simplified**
- Strings file + `t()` (VOCAB) — now in `src/kinds/`.
- One field list (FIELD) — plain data per kind, no FieldDef schema.
- Brand resolution and brand object (BRAND) — `src/brand/`.
- `kind` on `/api/metadata` (PROV) and Libby segment / formats.
- TEST-09 MCP writable-column snapshot — unchanged.
- Page-text comparison — kept, without pixels.
- Phases 2, 3 and 5 — essentially unchanged; Phase 4 swaps "write a pack" for
  "write the ebook config and add inline branches".

**Moved to "Optional, separate"**
- The auto-recommender duplicate guard (was HOOK-02).

**Points from the earlier review that still apply:** the Libby-is-shared
decision; the missing items in the vocabulary table (`profileEmpty`,
`profileLoadError`); the server can't import `.jsx` (INV-02); the server hardcodes
formats (PROV-02); `recommended_by` ×3 and `document.title` (BRAND-02); no brand for
localhost/previews (BRAND-01); `mcp-scope.js` as the authorization boundary
(TEST-09, FIELD-03); static files beating rewrites and rewrite order (Phase 2);
auth for a second origin (AUTH-01); the `profiles.kind` default (SCHEMA-03); and
the duplicate auto-recommendation risk (now optional). Its points about the lint
rule, core moves, `ai.js`/Holds move order and `App.jsx` decomposition no longer
apply.
