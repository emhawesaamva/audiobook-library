// R4-00 item 4 — Libby search deep link for ebooks.
// Usage: node scripts/spike/04-libby-deeplink.mjs [libraryKey]   (default lapl)
//
// Opens candidate libbyapp.com search URLs in headless Chromium (Playwright,
// already a devDependency) and records where Libby lands, the final URL after
// its own client-side rewriting, and the visible text near the results, so the
// segment that yields ebook results is evidence rather than a guess. The
// audiobook URL the app builds today (bookUtils.libbySearchUrl) is the control.
// Screenshots go to scripts/spike/out/libby-*.png.
import { chromium } from "playwright";
import { OUT_DIR, UA, save } from "./common.mjs";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const LIB = process.argv[2] ?? "lapl";
const q = encodeURIComponent("Project Hail Mary Andy Weir");
const base = `https://libbyapp.com/search/${LIB}/search`;
const CANDIDATES = {
  "audiobooks (app today)": `${base}/scope-auto/audiobooks/query-${q}/language-en/page-1`,
  "ebooks (plan's guess)": `${base}/scope-auto/ebooks/query-${q}/language-en/page-1`,
  "no format segment": `${base}/scope-auto/query-${q}/language-en/page-1`,
  "format-ebook-overdrive": `${base}/scope-auto/query-${q}/format-ebook-overdrive/language-en/page-1`,
  // Libby labels ebook results "Book: …" and its audiobook chip reads
  // "audiobooks", so its own word for the ebook filter is a candidate too.
  "books": `${base}/scope-auto/books/query-${q}/language-en/page-1`,
  "ebook (singular)": `${base}/scope-auto/ebook/query-${q}/language-en/page-1`,
  "magazines (control)": `${base}/scope-auto/magazines/query-${q}/language-en/page-1`,
};

mkdirSync(OUT_DIR, { recursive: true });
const browser = await chromium.launch();
// Libby is a browser app; a bare non-browser UA may be refused, so keep the
// browser token and append the generic spike name (no personal details).
const ctx = await browser.newContext({ userAgent: `Mozilla/5.0 (compatible; ${UA})`, locale: "en-US" });
const results = {};
for (const [label, url] of Object.entries(CANDIDATES)) {
  const page = await ctx.newPage();
  const out = { url };
  try {
    const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    out.httpStatus = resp?.status() ?? null;
    await page.waitForTimeout(12000); // Libby boots its SPA and runs the search client-side
    out.finalUrl = page.url();
    const text = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ").trim();
    out.textSample = text.slice(0, 600);
    out.mentions = {
      eBook: (text.match(/\beBooks?\b/gi) ?? []).length,
      bookItems: (text.match(/\bBook: '/g) ?? []).length,
      audiobookItems: (text.match(/\bAudiobook: '/g) ?? []).length,
      titlesHeader: text.match(/(\d+) TITLES IN Search Results (.{0,40}?) english/)?.slice(1, 3) ?? null,
      audiobook: (text.match(/\baudiobooks?\b/gi) ?? []).length,
      projectHailMary: (text.match(/Project Hail Mary/gi) ?? []).length,
    };
    const shot = join(OUT_DIR, `libby-${label.replace(/[^a-z0-9]+/gi, "-")}.png`);
    await page.screenshot({ path: shot });
    out.screenshot = shot.replace(/^.*scripts\//, "scripts/");
  } catch (e) {
    out.error = e.message.split("\n")[0];
  }
  results[label] = out;
  console.log(`\n## ${label}\n${JSON.stringify(out, null, 2)}`);
  await page.close();
  await new Promise((r) => setTimeout(r, 1500));
}
await browser.close();
console.error("saved", save(`04-libby-deeplink-${LIB}.json`, { ranAt: new Date().toISOString(), results }));
