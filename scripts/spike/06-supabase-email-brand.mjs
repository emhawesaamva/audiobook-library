// R4-00 item 6 — does {{ .Data.signup_brand }} render in Supabase auth emails?
// LOCAL STACK ONLY. Never point this at a hosted project.
//
// Usage: node scripts/spike/06-supabase-email-brand.mjs <supabase-workdir>
//
// <supabase-workdir> is a throwaway copy of this repo's supabase/ folder with
// its own project_id, enable_confirmations = true, and confirmation/recovery
// templates pointing at supabase/templates/*.html (the repo's config.toml is
// not edited; see docs/ebook-sources-spike.md, item 6, for the exact diff).
// For each template variant the script writes the templates, restarts the
// stack, then for each case (signup_brand absent / "storylib"):
//   - POST /auth/v1/signup  (data: { signup_brand } when present)
//   - POST /auth/v1/recover
// and reads both emails back from the local mail viewer (Mailpit).
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { save } from "./common.mjs";

const WORKDIR = process.argv[2];
if (!WORKDIR) throw new Error("usage: 06-supabase-email-brand.mjs <supabase-workdir>");
const API = "http://127.0.0.1:54321";
const MAIL = "http://127.0.0.1:54324";

// Each variant is one candidate way of writing the branch in a template.
// AUDIOLIB/STORYLIB markers make the rendered branch unambiguous.
const VARIANTS = {
  "eq": `{{ if eq .Data.signup_brand "storylib" }}BRAND=STORYLIB{{ else }}BRAND=AUDIOLIB{{ end }} raw=[{{ .Data.signup_brand }}] link={{ .ConfirmationURL }}`,
  "index-eq": `{{ if eq (index .Data "signup_brand") "storylib" }}BRAND=STORYLIB{{ else }}BRAND=AUDIOLIB{{ end }} link={{ .ConfirmationURL }}`,
  "truthy": `{{ if .Data.signup_brand }}BRAND=STORYLIB{{ else }}BRAND=AUDIOLIB{{ end }} link={{ .ConfirmationURL }}`,
};

const sh = (cmd) => execSync(cmd, { cwd: WORKDIR, stdio: ["ignore", "pipe", "pipe"] }).toString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function anonKey() {
  const out = sh("supabase status -o env");
  const m = out.match(/^ANON_KEY="?([^"\n]+)"?/m) ?? out.match(/^PUBLISHABLE_KEY="?([^"\n]+)"?/m);
  if (!m) throw new Error("no anon key in supabase status");
  return m[1];
}

async function mailFor(email, subject) {
  for (let i = 0; i < 20; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    const msg = (list.messages ?? []).find((m) => m.Subject === subject);
    if (msg) {
      const full = await (await fetch(`${MAIL}/api/v1/message/${msg.ID}`)).json();
      return (full.HTML || full.Text || "").replace(/\s+/g, " ").trim();
    }
    await sleep(500);
  }
  return null;
}

const results = {};
for (const [name, body] of Object.entries(VARIANTS)) {
  writeFileSync(join(WORKDIR, "supabase/templates/confirmation.html"), body + "\n");
  writeFileSync(join(WORKDIR, "supabase/templates/recovery.html"), body + "\n");
  console.error(`variant ${name}: restarting stack…`);
  try { sh("supabase stop --no-backup"); } catch { /* not running */ }
  sh("supabase start -x studio,imgproxy,vector,logflare,edge-runtime,realtime,storage-api,postgres-meta,supavisor");
  const key = anonKey();
  const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  results[name] = { template: body };
  for (const brand of [null, "storylib"]) {
    const email = `spike-${name}-${brand ?? "none"}-${Date.now()}@example.test`;
    const signup = await fetch(`${API}/auth/v1/signup`, {
      method: "POST", headers,
      body: JSON.stringify({ email, password: "spike-password-123", ...(brand ? { data: { signup_brand: brand } } : {}) }),
    });
    const signupBody = await signup.text();
    const confirmation = await mailFor(email, "Confirm signup");
    await sleep(1500); // max_frequency = 1s
    const recover = await fetch(`${API}/auth/v1/recover`, { method: "POST", headers, body: JSON.stringify({ email }) });
    const recoverBody = await recover.text();
    const recovery = await mailFor(email, "Reset password");
    const branch = (t) => (t ? (t.match(/BRAND=(\w+)/)?.[1] ?? "no marker") : "no email");
    results[name][brand ?? "absent"] = {
      signupStatus: signup.status,
      signupError: signup.ok ? null : signupBody.slice(0, 300),
      confirmationBranch: branch(confirmation),
      confirmationSample: confirmation?.slice(0, 200) ?? null,
      recoverStatus: recover.status,
      recoverError: recover.ok ? null : recoverBody.slice(0, 300),
      recoveryBranch: branch(recovery),
      recoverySample: recovery?.slice(0, 200) ?? null,
    };
    console.log(`${name.padEnd(9)} brand=${String(brand).padEnd(8)} signup ${signup.status} -> ${branch(confirmation).padEnd(9)} | recover ${recover.status} -> ${branch(recovery)}`);
  }
}
sh("supabase stop --no-backup");
console.log(JSON.stringify(results, null, 2));
console.error("saved", save("06-supabase-email-brand.json", { ranAt: new Date().toISOString(), results }));
