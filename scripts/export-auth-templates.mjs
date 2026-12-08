// Export the hosted project's auth email templates into
// supabase/templates/audiolib/ (plan R0-08, owner task F-06 step 0).
//
// These files are the INV-1(h) reference: when StoryLib's branching templates
// land (F-06), each must render these byte for byte for an account with no
// signup_brand. So they are written exactly as Supabase returns them — no
// reformatting, no trailing newline added.
//
// Read-only: one GET to the Supabase Management API. Nothing is changed.
//
// Usage:
//   SUPABASE_ACCESS_TOKEN=<personal access token> npm run export:auth-templates
// A token can be made at https://supabase.com/dashboard/account/tokens. If
// `supabase login` stored its token in ~/.supabase/access-token, that is used
// when the variable is unset. SUPABASE_PROJECT_REF and SUPABASE_API_URL
// override the project and the API base (the latter for testing).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRODUCTION_REFS } from "./production-refs.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "supabase", "templates", "audiolib");

// The five templates the plan names, by their Management API field stems.
export const TEMPLATES = ["confirmation", "recovery", "email_change", "magic_link", "invite"];

function token() {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN.trim();
  const file = path.join(homedir(), ".supabase", "access-token");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  return null;
}

async function main() {
  const ref = process.env.SUPABASE_PROJECT_REF ?? [...PRODUCTION_REFS][0];
  const tok = token();
  if (!tok) {
    console.error("No access token. Set SUPABASE_ACCESS_TOKEN (https://supabase.com/dashboard/account/tokens).");
    process.exit(2);
  }
  const res = await fetch(`${process.env.SUPABASE_API_URL ?? "https://api.supabase.com"}/v1/projects/${ref}/config/auth`, {
    headers: { Authorization: `Bearer ${tok}`, Accept: "application/json" },
  });
  if (!res.ok) {
    console.error(`Management API answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
    process.exit(1);
  }
  const config = await res.json();

  mkdirSync(OUT, { recursive: true });
  const manifest = {
    _note: "Exported by scripts/export-auth-templates.mjs (plan R0-08). Each template's file holds Supabase's content byte for byte. file null means the project uses Supabase's built-in default for that email, which is the reference to match.",
    project_ref: ref,
    exported: new Date().toISOString().slice(0, 10),
    templates: {},
  };
  for (const name of TEMPLATES) {
    const content = config[`mailer_templates_${name}_content`];
    const subject = config[`mailer_subjects_${name}`] ?? null;
    let file = null;
    if (typeof content === "string" && content.length) {
      file = `${name}.html`;
      writeFileSync(path.join(OUT, file), content);
    }
    manifest.templates[name] = { subject, file };
    console.log(`${name.padEnd(13)} ${file ? `${content.length} bytes` : "Supabase default"} · subject ${JSON.stringify(subject)}`);
  }
  writeFileSync(path.join(OUT, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`\nWrote ${path.relative(ROOT, OUT)}/`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
