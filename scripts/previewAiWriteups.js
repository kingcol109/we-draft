// scripts/previewAiWriteups.js — try the Weekly Mock AI write-ups on a few
// picks and print them. READ-ONLY: saves nothing (not aiWriteups, not the
// mock) — for checking the rules (server/ai/defaultRules.js) before a run.
//
//   node -r dotenv/config scripts/previewAiWriteups.js [--week=<weeklyMocks id>] [--from=1] [--to=10]
//
// --week defaults to the newest weekly mock. Needs OPENAI_API_KEY in .env.

const { getFirestore } = require("./firebaseAdmin");
const { generate, configured } = require("../server/ai/provider");
const { DEFAULT_RULES } = require("../server/ai/defaultRules");
const { withContext } = require("../server/ai/weeklyContext");
const { pickLines } = require("../server/ai/weeklyWriteups");

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || "").split("=")[1] || d;
const fill = (tpl, vars) => String(tpl || "").replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

(async () => {
  if (!configured()) throw new Error("OPENAI_API_KEY isn't in .env");
  const db = getFirestore();
  const from = Number(arg("from", 1));
  const to = Number(arg("to", 10));
  let weekId = arg("week", "");
  if (!weekId) weekId = (await db.collection("weeklyMocks").orderBy("createdAt", "desc").limit(1).get()).docs[0].id;
  const week = (await db.collection("weeklyMocks").doc(weekId).get()).data();
  const mock = (await db.collection("mockDrafts").doc(String(week.mockId)).get()).data();
  const saved = (await db.collection("aiWriteups").doc("_rules").get()).data() || {};
  const rules = { ...DEFAULT_RULES, ...saved };
  // Context comes from the whole draft (earlier picks, trades); only the range is written.
  const all = await withContext(db, String(week.year), pickLines(mock), mock.trades || week.trades || []);
  const picks = all.filter((p) => p.pick >= from && p.pick <= to).map(({ id, slug, ...rest }) => rest);
  console.log(`${week.name} — picks ${from}–${to}\n`);
  const r = await generate({
    system: fill(rules.system, { year: week.year }),
    prompt: fill(rules.pickPrompt, { year: week.year, name: week.name || "", picks: picks.map((p) => JSON.stringify(p)).join("\n") }),
    json: true, maxTokens: Number(rules.maxTokens) || 5000, temperature: rules.temperature ?? 0.7,
  });
  const notes = JSON.parse(r.text).notes || {};
  picks.forEach((p) => {
    console.log(`${p.pick}. ${p.teamName} — ${p.player}, ${p.pos}, ${p.school}${p.via ? ` (via ${p.via})` : ""}`);
    console.log(`${notes[p.slot] || "(no note)"}\n`);
  });
  console.log(`${r.model} · ${r.usage.in} in / ${r.usage.out} out tokens`);
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
