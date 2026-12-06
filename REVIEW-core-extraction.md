# Review: PLAN-core-extraction.md

I checked the plan's claims against the code. The overall direction (one host, a pack per kind, profile as the core term) holds up. But several requirements contradict each other or depend on things that don't exist yet, and those will force decisions in the middle of implementation.

## 0. Gaps that force decisions later

**The safety net in INV-01 doesn't exist.**
- `coverage.mjs` takes screenshots only when a step fails (`FAIL-*.png`, line 50). There are no baseline screenshots, none are tracked in git, and there's no tool to compare them.
- It has 42 steps, not the 43 the plan cites.
- "Pixel-identical" also needs fixed dates, local cover images and frozen fonts, or it will fail on every run. Hold countdowns and covers loaded from the network change between runs.
- You need to build a baseline-and-compare harness before Step 1.1, or drop the pixel claim.

**The boundary rules contradict the file moves.**
- STRUCT-04 moves Libby into core. But VOCAB-02's pattern `/libby|listen|.../i` bans those words from core string literals, and `libbyStatus.js:91–101` returns `"Libby"`, `"Libby on hold"`. `Holds.jsx:119` says "listening" and `HoldModal.jsx:92` says "Listen".
- Step 1.1 moves `ai.js`, `Holds` and `HoldModal` to core unchanged, but their words don't move out until 1.2. So TEST-01 would fail on 1.1, or it can't be added until 1.2, and the plan doesn't say which.
- You need to decide whether "Libby" is a core word or a pack word. If Libby is core, the brand name is fine but the format words aren't.
- STRUCT-09 bans "library" from core. Core copy today includes "Your library is empty" (`App.jsx:1098`) and "Couldn't load library" (`App.jsx:288`). That's manageable, but those strings aren't in the vocabulary table.
- The core-boundary check is described as a grep, but it has to tell identifiers apart from rendered strings. `addEventListener` appears in `BookCard`, `Recommend`, `shared`, `UpNext` and `bookUtils`. A grep can't do that, so it needs a real parser (AST walk). The plan doesn't say which tool.

**The MCP server can't import a `.jsx` pack.**
- MCP-01 lets `api/_lib/mcp-tools.js` import `src/packs/audiobooks.jsx`. The pack contract includes `badge: { icon: Headphones }`, and FieldDef includes `card: { icon: Mic }`.
- Vercel functions run plain Node ESM. Node won't load `.jsx`, and loading it would pull React and lucide into the function bundle.
- The pack needs splitting into a data-only `.js` file (vocabulary, fields, prompts) that the API can import, plus a client-side file that adds icons and components.

**Provider config is assumed to live on the client, but it runs on the server.**
- `providers.search` is written as a client function, but metadata search runs in `api/_lib/metadata-core.js`.
- The Libby format is hardcoded server-side: `format=audiobook-overdrive,audiobook-mp3` (`metadata-core.js:214`), and the iTunes fallback uses `media=audiobook` (`:137`).
- Phase 4's claim that the format filter is "pack-supplied" requires an API change the plan never specs. You need to decide how the client tells `/api/metadata` which kind it's searching for.

**Some files aren't assigned anywhere.**
- `Recommend.jsx` (the AI recommender screen, which also writes `recommended_by: "AudioLib"` at line 169) is in neither COMP-01 nor COMP-02.
- `metadata.js`, `importBooks.js` and `importPipeline.js` aren't in STRUCT-01.
- `db.js:264–297` holds `listMcpTokens`, `createMcpToken`, `revokeMcpToken` and `deleteMcpToken`. MCP-01 says core must know nothing of MCP, but STRUCT-01 moves "db.js" to core without carving these out.

**`recommended_by: "AudioLib"` appears three times.** It's at `App.jsx:349`, `App.jsx:597` and `Recommend.jsx:169`. HOOK-02 covers only the first.

**There's leftover branding in the app chrome.** `App.jsx:294` sets `document.title = "… · AudioLib.io"`. PACK-03 says packs carry no branding, but the plan never says where this string goes.

**BRAND-02 doesn't cover other hostnames.** Brand comes from `location.hostname`, but nothing maps localhost, `*.vercel.app` previews or the e2e runner (`localhost:5173`). You need a default brand and a way to override it in tests.

**The pack file path is inconsistent.** The plan names both `src/packs/audiobooks.jsx` (a file) and `src/packs/audiobooks/` (a directory, COMP-02). The "Done when" line says only `audiobooks.jsx` contains audiobook words. That's false by design: `AudiblePromo`, `ImportGuides`, `brand/audiolib/Landing`, `index.html` and the MCP server will all contain them too.

**`libbySearchUrl` lands in neither place.** STRUCT-03 keeps it out of core. STRUCT-04 moves Libby into core, and STRUCT-05 changes the function's signature. Its final home is never stated.

## 1. Hidden assumptions

| Assumption | Status |
|---|---|
| `api/` imports `src/` only from `mcp-tools.js` (STRUCT-06) | **Wrong.** `mcp-scope.js:27` also imports `cleanBookFields`. That's the authorization boundary, and FIELD-03 changes its signature to `cleanFields(fields, pack)`. |
| Moving `stats.js` is a no-op | It hardcodes `duration_minutes` (lines 43, 44, 54), and MCP imports `listeningYears`. COMP-05 only covers the `Stats` component. |
| The 43 e2e flows assert on visible copy closely enough to catch copy drift | Not verified. Spot-check how many steps assert on exact text versus selectors or roles. |
| A table rename carries everything with it (Phase 3) | Indexes, constraints, policies and triggers do follow. Function bodies, scripts and cached clients don't. `books` appears about 80 times across `mcp-scope.js` and `scripts/`. The plan lists four places to change. |
| Auth needs "nothing new" | Supabase redirect allow-list and Site URL need storylib.io. Google OAuth authorized domains and consent-screen branding probably do too. `Login.jsx:31` redirects to `window.location.origin`, which is fine, but the allow-list isn't. |
| Host rewrites can serve a different `robots.txt` and `sitemap.xml` per host | `public/robots.txt` and `public/sitemap.xml` exist. Vercel serves real files before applying rewrites, so a host rewrite never reaches them. Those files have to be removed and served by rewrite or a function. |
| `rejected_recommendations` is safe as core | Fine in schema. Note that `mcp-scope.js:32` deliberately excludes it, so adding it is an authorization change, not a refactor. |

## 2. Top risks and failure modes

1. **Rewriting `mcp-scope.js` in Step 1.5.** It's the only authorization boundary, because it uses the service key and RLS doesn't apply. Making `cleanFields` take a pack argument changes the allowlist that decides which columns a connected LLM can write. Add a test that asserts the exact set of writable columns before and after, and fails if `profile_id`, `id` or `account_id` ever becomes writable.
2. **The Phase 3 rename breaks clients mid-deploy.** Open browser tabs and the deployed MCP function keep calling `/rest/v1/books` from the moment the migration runs until the new build is live and tabs reload. Ship a `books` compatibility view (`security_invoker = true`) for one release, or rename only after the code accepts both names. Also confirm PostgREST reloads its schema cache.
3. **`items.kind ... default 'audiobook'` is a footgun.** Any ebook insert that forgets `kind`, from the MCP server, an import or a script, silently becomes an audiobook. After backfill, either drop the default or derive the value from `profiles.kind` with a trigger. Add a CHECK constraint on allowed values too. Free text invites typos like `'ebooks'`.
4. **Step 1.3 is the riskiest step, and only end-to-end tests guard it.** There are no component tests yet. TEST-06 is a SHOULD and only adds tests before 1.4, after the App.jsx split. Make it a MUST and move it before 1.3.
5. **Rewrite order in Phase 2.** The catch-all `/(.*)` storylib rule must come after the existing `/v1/` and `/share/` rewrites, or storylib.io's API proxy and share links break. The JSON sample in the plan omits the existing rules.

## 3. Edge cases and scale

- **Race on profile switch.** `activeIdRef` guards in `App.jsx:280–286` currently stop stale responses from landing after a switch. Splitting into `useProfiles` and `useItems` can lose that guard. Add an e2e step that switches libraries quickly.
- **Auto-recommender running twice.** It's deduplicated by the `autoRecommended` ref inside the component. Moved into `autoRecommend.js` with two hooks, StrictMode double effects or a remount could insert duplicate recommendations. Check whether a unique constraint prevents that.
- **Data the pack doesn't recognise.** In Phase 5, an ebook library opened in AudioLib's chrome may contain rows with `duration_minutes` (imports, hybrid rows). The plan doesn't say whether the ebook pack's card ignores them or shows them.
- **Malformed pack.** PACK-02 checks for missing keys, but not types. A `format` that returns `undefined` renders blank silently.
- **10x traffic.** Nothing here changes the load profile. The `(profile_id, kind)` index is pointless if `kind` is constant per profile (see §4).

## 4. Over-engineering

- **`items.kind` duplicates `profiles.kind`.** The design says "the profile's kind picks the contents", and nothing in the plan needs mixed-kind libraries. Put `kind` only on `profiles` and drop `items.kind`, its index and the kind-conditional CHECKs. If you keep the CHECKs, condition them via the profile, or keep the plain `> 0` checks.
- **The `src/modules/` system (STRUCT-07) can wait.** The only pack lists all three modules, and the ebook pack will want rereads and goals too. A slot-and-registration system with "dormant" behaviour for a case that doesn't exist yet is speculative. Leave them as plain core files for now and extract when a pack actually opts out.
- **HOOK-04's "under 400 lines"** is an arbitrary target that will push code into awkward splits. Use "no inline components; state lives in hooks" instead.
- **Generating MCP schemas from the registry (FIELD-02 / API-01)** is worthwhile, but it's the largest change to the most security-sensitive file. It isn't needed for StoryLib to launch. Defer it to Phase 4 or make it its own step.
- **`badge`** sits in the Phase 1 contract and is unused until Phase 5. Leave it out until then.

## 5. Simpler alternatives

- **Vocabulary:** use a flat strings object with a lookup function, like any i18n library (e.g. `t("statusWantLabel")`), rather than hand-maintained `VOCABULARY_KEYS`. With a typed `en-audiobook.js` file, the completeness test (TEST-03) is just a key-set comparison.
- **Boundary enforcement:** use ESLint `no-restricted-imports` per directory for INV-02, which beats a custom test. Use the existing ESLint parser for the identifier-versus-literal check.
- **Phase 3:** you could skip the rename. A `kind` column on `profiles`, plus `page_count` on `books`, delivers StoryLib with no compatibility window. Renaming to `items` is internal neatness. Do it later, or never, behind a view.
- **Phase 2:** the plan's fallback, two Vercel projects pointing at the same repo, may actually be simpler for per-host `robots`, `sitemap` and `og:` tags. It adds no drift if both build from the same commit.

## 6. Questions to answer before implementing

1. Is "Libby" a core term (brand name allowed in core strings) or pack vocabulary? This decides whether VOCAB-02 can pass at all.
2. Will the pack be split into a data-only `.js` file the API can import and a client `.jsx` file with icons? If so, how do server-side metadata and Libby calls receive the kind?
3. Where do `Recommend.jsx`, `metadata.js`, `importBooks.js`, `importPipeline.js` and the MCP-token functions in `db.js` go?
4. Will you build a screenshot baseline-and-compare harness first? If so, what fixes nondeterminism (clock, covers, fonts)?
5. What do the brand resolver's localhost, preview and test overrides look like?
6. Does `items.kind` need to exist at all, given `profiles.kind`?
7. Phase 3: compatibility view or deploy ordering, and for how long?
8. Has anyone confirmed that Supabase and Google OAuth accept a second origin? Who owns that config change?
9. What test proves `mcp-scope.js`'s writable-column set is unchanged after FIELD-03?
10. Do the CI e2e tests (currently `localhost:5173` with a seeded account) run against both packs by setting a host? That decides whether Phase 4's "run against both apps" is feasible.

**Still needs inspection:** how many of the 42 e2e steps assert on exact text; whether `withStatusEffects` and `goodreadsSearchUrl` are really free of audiobook terms; whether the auto-recommender path has a unique constraint against duplicate inserts; and every string in `ai.js` before it's called "unchanged apart from import paths".
