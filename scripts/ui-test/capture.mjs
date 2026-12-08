// Capture mode for the e2e suites (plan R0-01, R0-02).
//
// When UI_TEST_CAPTURE=<dir> is set, coverage.mjs and mobile-audit.mjs write,
// after each step that passes:
//   <dir>/<step>.txt  document.body.innerText, whitespace-normalised
//   <dir>/<step>.png  the viewport
// scripts/ui-test/compare.mjs (npm run test:invariance) runs both suites on the
// baseline tag and on HEAD and compares the two sets of captures.
//
// Capture mode also makes the run deterministic, so that two runs of the same
// code produce identical captures. Without UI_TEST_CAPTURE none of this applies
// and the suites behave exactly as they always have.
//
//   - a fixed clock (2026-06-15T12:00:00Z), UTC, en-US
//   - every off-site image answered with assets/cover.png
//   - Google Fonts answered from the vendored Inter in assets/fonts/, and
//     document.fonts.ready awaited before each capture
//   - reduced motion, animations disabled and the caret hidden in screenshots
//   - before each capture the page is settled: no request in flight for
//     500 ms, then the fake clock is advanced past every app timer (the longest
//     is 4 s, PublicProfile's error message; toasts last 2.6 s), then quiet
//     again. Otherwise background work (the auto-recommender) and toasts are
//     caught at whatever point the step happened to finish.
//   - values that are random per run (ids, tokens) replaced in the text and
//     masked in the screenshot; see VOLATILE below
//   - every scroll position set to the top for the screenshot and restored
//     after it. Playwright scrolls a target into view only if it isn't fully
//     visible at the moment of the click, which depends on timing (a dialog
//     still growing as its data loads), so where a step leaves the scroll is
//     not deterministic. The text capture covers the whole page either way.
//   - Chrome launched with deterministic rendering flags (captureLaunchOptions)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), "assets");

export const CAPTURE_DIR = process.env.UI_TEST_CAPTURE ? path.resolve(process.env.UI_TEST_CAPTURE) : null;
export const FIXED_TIME = "2026-06-15T12:00:00Z";

// Spread into chromium.launch(). Single-threaded software raster and fixed
// colour/text rendering: with GPU and threaded raster, Chrome anti-aliases the
// edges of rounded corners slightly differently from run to run.
export const captureLaunchOptions = CAPTURE_DIR
  ? {
      args: [
        "--disable-gpu", "--disable-gpu-rasterization", "--disable-partial-raster",
        "--num-raster-threads=1", "--force-color-profile=srgb", "--disable-lcd-text",
        "--font-render-hinting=none",
      ],
    }
  : {};

// Spread into browser.newContext(). Empty outside capture mode.
export const captureContextOptions = CAPTURE_DIR
  ? { reducedMotion: "reduce", timezoneId: "UTC", locale: "en-US" }
  : {};

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const TIMER_HORIZON_MS = 5_000;

// Requests in flight per page, for settle().
const inflight = new WeakMap();

async function networkQuiet(page, quietMs = 500, maxMs = 15_000) {
  const start = Date.now();
  let quietSince = null;
  while (Date.now() - start < maxMs) {
    if ((inflight.get(page) ?? 0) === 0) {
      quietSince ??= Date.now();
      if (Date.now() - quietSince >= quietMs) return;
    } else {
      quietSince = null;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function settle(page) {
  await networkQuiet(page);
  await page.clock.runFor(TIMER_HORIZON_MS);
  await networkQuiet(page);
  await page.evaluate(() => document.fonts.ready);
}

// Call once on the page, before the first navigation.
export async function setupCapture(page) {
  if (!CAPTURE_DIR) return;
  mkdirSync(CAPTURE_DIR, { recursive: true });
  inflight.set(page, 0);
  const done = () => inflight.set(page, Math.max(0, (inflight.get(page) ?? 0) - 1));
  page.on("request", () => inflight.set(page, (inflight.get(page) ?? 0) + 1));
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  await page.clock.install({ time: new Date(FIXED_TIME) });

  const fontCss = readFileSync(path.join(ASSETS, "fonts", "inter.css"), "utf8");
  await page.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/css; charset=utf-8", body: fontCss }));
  await page.route("https://fonts.gstatic.com/**", (route) => {
    const file = path.basename(new URL(route.request().url()).pathname);
    try {
      route.fulfill({ status: 200, contentType: "font/woff2", body: readFileSync(path.join(ASSETS, "fonts", file)) });
    } catch {
      route.fulfill({ status: 404, body: "" });
    }
  });

  const cover = readFileSync(path.join(ASSETS, "cover.png"));
  await page.route(
    (url) => !LOCAL_HOSTS.has(url.hostname) && url.protocol.startsWith("http") &&
      !/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname),
    (route) => {
      if (route.request().resourceType() === "image") {
        return route.fulfill({ status: 200, contentType: "image/png", body: cover });
      }
      return route.fallback();
    }
  );
}

// Values that differ on every run of the same code. Each is replaced in the
// text capture and its element masked in the screenshot. Add to this list only
// with a reason; anything else that differs between two runs is a bug in the
// determinism, not something to hide.
export const VOLATILE = [
  // Library ids in share links (share dialog, settings).
  { name: "uuid", re: /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, replace: "<uuid>" },
  // MCP access tokens, shown once on creation.
  { name: "token", re: /alib_[A-Za-z0-9_-]{43}/g, replace: "<token>" },
];

// Elements whose text matches a VOLATILE pattern, so the screenshot can mask
// them. Leaf-most elements only, to keep the masked area small.
async function volatileLocators(page) {
  const sources = VOLATILE.map((v) => v.re.source);
  const marked = await page.evaluate((sources) => {
    const res = sources.map((s) => new RegExp(s, "i"));
    const hits = [];
    const all = document.body.querySelectorAll("*");
    for (const el of all) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("");
      const val = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : "";
      if (res.some((r) => r.test(own) || r.test(val))) {
        el.setAttribute("data-capture-volatile", "");
        hits.push(true);
      }
    }
    return hits.length;
  }, sources);
  return marked ? [page.locator("[data-capture-volatile]")] : [];
}

export function normaliseText(text) {
  let out = text
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
  for (const v of VOLATILE) out = out.replace(v.re, v.replace);
  return `${out}\n`;
}

const safeName = (name) => name.replace(/[^a-z0-9._-]/gi, "_");

// Call after a step passes.
export async function captureStep(page, name) {
  if (!CAPTURE_DIR) return;
  const base = path.join(CAPTURE_DIR, safeName(name));
  try {
    await settle(page);
    const text = await page.evaluate(() => document.body.innerText);
    writeFileSync(`${base}.txt`, normaliseText(text));
    const mask = await volatileLocators(page);
    await page.evaluate(() => {
      const scrolled = [];
      for (const el of [document.scrollingElement, ...document.querySelectorAll("body *")]) {
        if (el && (el.scrollTop || el.scrollLeft)) scrolled.push([el, el.scrollTop, el.scrollLeft]);
      }
      window.__captureScroll = scrolled;
      for (const [el] of scrolled) { el.scrollTop = 0; el.scrollLeft = 0; }
    });
    await page.screenshot({ path: `${base}.png`, animations: "disabled", caret: "hide", mask });
    await page.evaluate(() => {
      for (const [el, top, left] of window.__captureScroll ?? []) { el.scrollTop = top; el.scrollLeft = left; }
      delete window.__captureScroll;
      document.querySelectorAll("[data-capture-volatile]").forEach((el) => el.removeAttribute("data-capture-volatile"));
    });
  } catch (e) {
    // A capture that can't be taken is reported by compare.mjs as missing.
    console.log(`  [capture FAILED] ${name}: ${e.message.split("\n")[0]}`);
  }
}
