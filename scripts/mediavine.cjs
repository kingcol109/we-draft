// scripts/mediavine.cjs — pull Mediavine reports from this PC.
//
//   node -r dotenv/config scripts/mediavine.cjs <report> [--start YYYY-MM-DD] [--end YYYY-MM-DD]
//        [--site ID] [--sort net_revenue] [--direction desc] [--limit 100] [--all] [--json]
//
// report: me | earnings | pages | adunits | countries | devices | partners | sources | videos
// Read-only. Goes through production's api/mediavine.js with CRON_SECRET from
// .env, so the Mediavine key never has to live on this machine. Prints a
// table (or the raw JSON with --json). Nothing is written anywhere.

const BASE = process.env.WD_API_BASE || "https://we-draft.com";

const args = process.argv.slice(2);
const report = args[0] && !args[0].startsWith("--") ? args[0] : "earnings";
const opt = {};
for (let i = 0; i < args.length; i++) {
  if (!args[i].startsWith("--")) continue;
  const k = args[i].slice(2);
  const next = args[i + 1];
  if (k === "all" || k === "json") opt[k] = true;
  else if (next != null && !next.startsWith("--")) { opt[k] = next; i++; }
}

async function main() {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error("CRON_SECRET isn't in .env.");
  const url = new URL("/api/mediavine", BASE);
  url.searchParams.set("report", report);
  for (const k of ["start", "end", "site", "sort", "direction", "limit", "cursor"]) if (opt[k]) url.searchParams.set(k, opt[k]);
  if (opt.all) url.searchParams.set("all", "1");
  const r = await fetch(url, { headers: { Authorization: `Bearer ${secret}` } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${r.status} ${body.error || ""} ${body.code || ""}`.trim());
  if (opt.json) return console.log(JSON.stringify(body, null, 2));
  if (report === "me") return console.log(JSON.stringify(body, null, 2));
  if (body.meta) console.log(`site ${body.site} · ${body.meta.start_date} → ${body.meta.end_date}`);
  if (Array.isArray(body.data) && body.data.length) console.table(body.data);
  else console.log("(no rows)");
  if (body.totals) { console.log("totals:"); console.table([body.totals]); }
  if (body.pagination?.has_more) console.log(`more rows: --cursor ${body.pagination.next_cursor} (or --all)`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
