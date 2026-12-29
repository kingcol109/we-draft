// scripts/addPressWriters.cjs
//
// Adds researched writers to Admin → Content → Press (pressWriters), as
// "not reached out" and "not verified". Skips anyone already on the list (same
// name, or same X handle) and never changes an entry that's there.
//   node scripts/addPressWriters.cjs a.json b.json          show what would be added
//   node scripts/addPressWriters.cjs a.json b.json --write  add them
// Each file: [{ name, team ("" = national), outlet, role, handle, source, confidence, check }].
require("dotenv").config();
const fs = require("fs");
const { getFirestore } = require("./firebaseAdmin");

const args = process.argv.slice(2);
const bad = args.filter((a) => a.startsWith("--") && a !== "--write");
if (bad.length) { console.error("Unknown option:", bad.join(" ")); process.exit(1); }
const write = args.includes("--write");
const files = args.filter((a) => !a.startsWith("--"));
const TEAMS = "ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS".split(" ");
const key = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

(async () => {
  const db = getFirestore();
  const have = (await db.collection("pressWriters").get()).docs.map((d) => d.data());
  const names = new Set(have.map((w) => key(w.name)));
  const handles = new Set(have.map((w) => key(w.handle)).filter(Boolean));
  const add = [];
  for (const r of files.flatMap((f) => JSON.parse(fs.readFileSync(f, "utf8")))) {
    const raw = String(r.handle || "").trim().replace(/^@/, "");
    const handle = /^\w{1,15}$/.test(raw) ? `@${raw}` : "";
    const problem = !r.name ? "no name" : r.team && !TEAMS.includes(r.team) ? `unknown team ${r.team}` : names.has(key(r.name)) ? "already there" : handle && handles.has(key(handle)) ? `handle ${handle} already there` : "";
    if (problem) { console.log(`skip ${r.name || "?"} (${r.team || "national"}): ${problem}`); continue; }
    if (raw && !handle) console.log(`bad handle dropped: ${r.name} "${r.handle}"`);
    names.add(key(r.name)); if (handle) handles.add(key(handle));
    const now = new Date();
    add.push({ name: r.name.trim(), team: r.team || "", outlet: r.outlet || "", role: r.role || "", handle, email: "", link: "", notes: r.check ? `Check: ${r.check}` : "", source: r.source || "", confidence: r.confidence || "", verified: false, status: "new", createdAt: now, updatedAt: now });
  }
  const by = {}; add.forEach((w) => { const t = w.team || "national"; (by[t] = by[t] || []).push(w.handle ? 1 : 0); });
  console.log([...TEAMS, "national"].map((t) => `${t} ${(by[t] || []).length}/${(by[t] || []).filter(Boolean).length}`).join("  "));
  console.log(`${add.length} to add, ${add.filter((w) => w.handle).length} with a handle, ${add.filter((w) => w.notes).length} with something to check; ${have.length} already on the list`);
  if (write) {
    const batch = db.batch();
    add.forEach((w) => batch.set(db.collection("pressWriters").doc(), w));
    await batch.commit();
    console.log("Added. On the list now:", (await db.collection("pressWriters").count().get()).data().count);
  }
  process.exit();
})().catch((e) => { console.error(e); process.exit(1); });
