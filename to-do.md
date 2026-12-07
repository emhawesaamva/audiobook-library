# To-do

Last reviewed: 2026-08-18.

---

## 0. StoryLib: waiting on Em (added 2026-12-06)

From `PLAN-ebooks-addition.md` (Part F and Part G, pass 6). Releases R0–R3 can
start without any of these; R4 can't finish without the Google Books key, the
Kindle test and the Libby check.

- [ ] **Google Books API key** → Vercel env `GOOGLE_BOOKS_API_KEY` (F-09). You
      chose Google Books alone as StoryLib's catalogue (2026-12-07); the rerun
      with this key checks it meets every target.
- [ ] **Contact email for Open Library** (F-11). Only needed if Google Books
      misses a target and Open Library has to fill that field. A role address,
      not a personal one.
- [ ] **Kindle paste test** (F-12). Copy one page of Amazon's *Manage Your Content
      and Devices* book list into StoryLib's Paste a list on a preview, and note
      the URL, steps and how many of 20 titles came through.
- [ ] **Libby export check** (F-13). Export a real Libby timeline as JSON and as
      a spreadsheet, and note what the ebook entries say about format (the
      `cover.format` value, and any CSV column that shows it).
- [ ] **Export today's auth emails** from Supabase → Auth → Email templates into
      `supabase/templates/audiolib/` (F-06 step 0). Needed for R0.
- [ ] **Confirm or reverse two calls** made for you:
      - RA-1: unknown pages on audiolib.io stay "not found" after StoryLib launches.
      - RA-2: StoryLib's Admin keeps the shared settings (sign-ups, affiliate tag,
        model) with copy saying they apply to both apps. The alternative is to
        hide them on StoryLib.
- [ ] **Optional:** an independent review of the plan as revised in PR #44.

Later owner tasks (domain, Supabase and Google sign-in settings, Amazon
Associates, branch protection) are in the plan's Part F, tied to R0, R6 and R8.

***

## 1. Known gaps and open questions

### Series headers never show availability
Only volumes are checked, since a header has no status of its own. A header for a
series you want shows no badge at all. An aggregate ("3 of 5 available") would be
better but needs a rule for mixed states.

### The Anthropic → Gemini fallback has never actually run
`app_settings` has no `ai_credit_exhausted` row, so the path has never fired in
production. It has unit tests (`test/messages-core.test.js`), but the real
Anthropic error shape has never been observed. Worth a deliberate test the next
time credit is intentionally exhausted.

***

## 2. Smaller items

- **Bundle size.** The production build emits a >500KB chunk warning. Code-splitting
  the Admin tab and the import pipeline would be the obvious first cut.

- **E2E does not cover** the availability badges (the test account has no library
  code configured, so no lookup fires), the drawer's hover/pin behaviour, or the
  Admin tab (needs an admin-flagged account). OAuth and email-confirmation flows
  are deliberately out of scope — see the header comment in `coverage.mjs`.

- **`libbySearchUrl`'s no-library fallback** points at `overdrive.com/search` with
  no language filter, while every other Libby link is pinned to `language-en`.
