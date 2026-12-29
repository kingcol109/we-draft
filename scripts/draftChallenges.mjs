// scripts/draftChallenges.mjs — the Daily Draft's notes loop, for Claude.
//
// The admin writes instructions in a day's "Notes for Claude" (Admin → Mock
// Draft → Daily Draft). This lists the open ones with the day's whole
// challenge, so Claude can read them and make the change — in the admin, by
// --set, or in code — then answer with --reply (the reply shows under the
// note, and the note's marked done).
//
// Usage (prod Firestore — .env):
//   node --env-file=.env scripts/draftChallenges.mjs --notes              # open notes (read-only)
//   node --env-file=.env scripts/draftChallenges.mjs --list               # the next 21 days (read-only)
//   node --env-file=.env scripts/draftChallenges.mjs --show=2026-12-20    # one day's doc (read-only)
//   node --env-file=.env scripts/draftChallenges.mjs --set=2026-12-20 --json='{"title":"…","rounds":2}'
//        # WRITES: merges those fields into the day (opensAt kept in step with the date)
//   node --env-file=.env scripts/draftChallenges.mjs --reply=2026-12-20 --text="Made it 2 rounds and…"
//        # WRITES: noteReply + noteStatus "done"
// Anything else prints this help and exits without touching anything.
import { createRequire } from "module";
import { etDate, addDays, etDayStart } from "../src/utils/draftChallenge/challenges.js";

const require = createRequire(import.meta.url);
const { getFirestore } = require("./firebaseAdmin");
const { Timestamp, FieldValue } = require("firebase-admin/firestore");

const arg = (k) => {
  const hit = process.argv.find((a) => a === `--${k}` || a.startsWith(`--${k}=`));
  return hit == null ? null : hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
};
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""));
const help = () => {
  console.log("Usage: --notes | --list | --show=YYYY-MM-DD | --set=YYYY-MM-DD --json='{…}' | --reply=YYYY-MM-DD --text='…'");
  process.exit(0);
};

const db = getFirestore();
const col = db.collection("draftChallenges");
const brief = (c) => `${c.date}  [${c.status || "draft"}]  ${c.theme}  ${c.title || "(untitled)"}  teams=${(c.teams || []).join(",")}  ${c.year} r${c.rounds}`;

if (arg("notes")) {
  const snap = await col.where("date", ">=", addDays(etDate(), -7)).get();
  const open = snap.docs.map((d) => d.data()).filter((c) => (c.notes || "").trim() && c.noteStatus !== "done").sort((a, b) => a.date.localeCompare(b.date));
  if (!open.length) console.log("No open notes.");
  open.forEach((c) => {
    const { notes, noteReply, opensAt, updatedAt, ...rest } = c;
    console.log(`\n=== ${c.date} — NOTE ===\n${notes}\n--- the challenge now ---\n${JSON.stringify(rest, null, 2)}`);
  });
} else if (arg("list")) {
  const today = etDate();
  const snap = await col.where("date", ">=", today).where("date", "<=", addDays(today, 21)).get();
  const byDate = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
  for (let i = 0; i <= 21; i++) {
    const d = addDays(today, i);
    console.log(byDate[d] ? brief(byDate[d]) + ((byDate[d].notes || "").trim() && byDate[d].noteStatus !== "done" ? "  ✎ OPEN NOTE" : "") : `${d}  —`);
  }
} else if (isDate(arg("show"))) {
  const snap = await col.doc(arg("show")).get();
  console.log(snap.exists ? JSON.stringify(snap.data(), null, 2) : "No challenge that day.");
} else if (isDate(arg("set")) && typeof arg("json") === "string") {
  const date = arg("set");
  const patch = JSON.parse(arg("json"));
  delete patch.date;
  await col.doc(date).set({ ...patch, date, opensAt: Timestamp.fromDate(etDayStart(date)), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  console.log(`Updated ${date}:`, Object.keys(patch).join(", "));
} else if (isDate(arg("reply")) && typeof arg("text") === "string") {
  await col.doc(arg("reply")).set({ noteReply: arg("text"), noteStatus: "done", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  console.log(`Replied on ${arg("reply")} and marked the note done.`);
} else {
  help();
}
process.exit(0);
