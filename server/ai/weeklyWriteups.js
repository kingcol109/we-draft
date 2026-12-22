// server/ai/weeklyWriteups.js
//
// AI write-ups for the Weekly Mock (user, 2026-12-18): made ONCE a week,
// on the admin's button after the week's run is saved (Admin → Mock Draft
// → Weekly Mock, the list) — never when a sim runs, since the admin may
// run it again. The generation rules default to server/ai/defaultRules.js
// (about 4 lines a pick, from everything we know — weeklyContext.js);
// aiWriteups/_rules overrides any field without a deploy. Without an
// OPENAI_API_KEY a run reports what's missing and spends nothing.
//
// Firestore (admin only — firestore.rules; the server writes with the
// Admin SDK):
//   aiWriteups/_rules   { enabled, system, pickPrompt, perCall, maxTokens,
//                         temperature } — pickPrompt gets {picks} (one line
//                         a pick, JSON) and must ask for
//                         { "notes": { "<slot>": "text" } } back
//   aiWriteups/{weekId} { weekId, mockId, year, status, notes: { [slot]:
//                         text }, model, usage: { in, out, calls }, at, by }
//   aiWriteups/_usage   { [YYYY-MM]: { calls, in, out } }
// Kept apart from weeklyMocks (public read): drafts stay private until the
// admin copies them into the mock.

const { FieldValue } = require("firebase-admin/firestore");
const { generate, configured, modelName } = require("./provider");
const { DEFAULT_RULES } = require("./defaultRules");
const { withContext } = require("./weeklyContext");

const COL = "aiWriteups";
// One run a week per mock unless forced (the admin's "again").
const AGAIN_MS = 6 * 24 * 3600 * 1000;

const userError = (status, msg) => Object.assign(new Error(msg), { status, publicMessage: msg });

// The mock's picks, one compact object each (what the prompt sees).
function pickLines(mock) {
  return Object.values(mock?.picks || {}).filter((p) => p.selection)
    .sort((a, b) => a.pickNumber - b.pickNumber)
    .map((p) => ({
      slot: p.slot || String(p.pickNumber), pick: p.pickNumber, round: p.round, team: p.currentTeam,
      via: p.tradedFrom || null, id: p.selection.id || null, slug: p.selection.Slug || "",
      player: `${p.selection.First} ${p.selection.Last}`.trim(),
      pos: p.selection.Position, school: p.selection.School || "",
    }));
}

// Sentences a note must never keep, whatever the model writes (user,
// 2026-12-22: "While specific stats for his college performance aren't
// available…"): talk about missing data, and calling a pick a reach.
const BANNED = [
  /\b(aren'?t|are not|isn'?t|is not|wasn'?t|were not|weren'?t|not)\s+(yet\s+)?(available|provided|listed|reported|known|given|on hand)\b/i,
  /\b(unavailable|unknown|not reported|no stats|without stats|lack of (stats|data|numbers)|limited (data|stats|information))\b/i,
  /\b(specific|detailed)\s+(stats|statistics|numbers|data)\b/i,
  /\bdata\b/i,
  /\breach\b/i,
  // Made-up team talk (user, 2026-12-22: "well-suited for the Falcons'
  // offensive scheme") — we pass nothing about schemes or systems.
  /\b(scheme|system|philosophy|identity|culture)\b/i,
];
// Where he "should" have gone — only allowed when the pick came with a
// valueRead (the rules say so; gpt-4o-mini writes it anyway).
const VALUE_TALK = [
  /\b(ahead of|behind|within|inside|outside|in) (that|his|the) (range|projection)\b/i,
  /\b(expectations?|expected|projected|anticipated)\b/i,
  /\b(aligns|in line|lines up|consistent) with (his|their|the) (board|grade|rank|ranking|projection|community)/i,
  /\bright where\b/i,
  /\b(earlier|later) than\b/i,
];
// → the note with every banned sentence cut (null when nothing is left).
// allowValue: the pick had a valueRead, so where-he-went lines may stay.
// weaknesses: the community's (communityWeaknesses) — a sentence naming one
// is cut unless it frames it as something to work on ("raw … but has the
// tools", "questions about …", "the community flagged …"); praise for a
// weakness ("his ability to make plays off-script") goes.
const termOf = (w) => String(w).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function namesWeakness(sentence, weaknesses) {
  const s = termOf(sentence);
  if (/\b(community|but|though|although|while|despite|still|raw|questions?|concerns?|work on|needs?|refin\w*|develop\w*|polish\w*|improv\w*|seasoning|talk about|flagged|knock)\b/.test(s)) return false;
  return weaknesses.some((w) => { const t = termOf(w); return t && new RegExp(`\\b${t.replace(/ /g, "\\s*")}\\b`).test(s); });
}
// A count he doesn't have ("the first quarterback off the board" for the
// second QB): positionOrder says which one he is.
const ORDINAL_RE = /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th))\b(?=[^.]{0,40}\b(off the board|taken|selected|drafted|picked|off the board))/i;
function wrongCount(sentence, positionOrder) {
  const m = ORDINAL_RE.exec(sentence);
  if (!m) return false;
  if (/\b(pick|overall|round|year|season)\b/i.test(sentence.slice(m.index, m.index + 30))) return false;
  return !positionOrder || !String(positionOrder).toLowerCase().startsWith(m[1].toLowerCase());
}
function cleanNote(text, { allowValue = true, weaknesses = [], positionOrder = null } = {}) {
  // A sentence ends at . ! ? + space + a capital or quote — not inside
  // "We-Draft.com", "No. 4" or after "Jr.".
  const sentences = String(text).trim().split(/(?<!\b(?:No|Jr|Sr|St|vs|Mr|Dr)\.)(?<=[.!?]["”’)]*)\s+(?=[A-Z"“])/);
  const banned = allowValue ? BANNED : [...BANNED, ...VALUE_TALK];
  const kept = sentences.map((s) => s.trim()).filter((s) => s && !banned.some((re) => re.test(s)) && !namesWeakness(s, weaknesses) && !wrongCount(s, positionOrder));
  return kept.length ? kept.join(" ") : null;
}

const fill = (tpl, vars) => String(tpl || "").replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

// What a run would need, and whether it has it.
async function readiness(db) {
  const rules = { ...DEFAULT_RULES, ...((await db.collection(COL).doc("_rules").get()).data() || {}) };
  const missing = [
    !configured() && "OPENAI_API_KEY",
    !rules.pickPrompt && "aiWriteups/_rules.pickPrompt",
    rules.enabled === false && "aiWriteups/_rules.enabled",
  ].filter(Boolean);
  return { rules, missing, model: rules.model || modelName() };
}

// action "status": { ready, missing, model, last } for a week.
// action "preview": the prompts a run would send (nothing sent).
// action "run": generate and save (once a week unless force).
async function handle(db, action, { weekId, force = false } = {}, by = null) {
  const ready = await readiness(db);
  if (action === "status" && !weekId) return { ready: !ready.missing.length, missing: ready.missing, model: ready.model };
  if (!weekId) throw userError(400, "Which weekly mock?");
  const week = (await db.collection("weeklyMocks").doc(String(weekId)).get()).data();
  if (!week) throw userError(404, "No such weekly mock.");
  const lastSnap = await db.collection(COL).doc(String(weekId)).get();
  const last = lastSnap.exists ? lastSnap.data() : null;
  const lastAt = last?.at?.toMillis ? last.at.toMillis() : null;
  if (action === "status") return { ready: !ready.missing.length, missing: ready.missing, model: ready.model, last: last ? { status: last.status, at: lastAt, count: Object.keys(last.notes || {}).length, usage: last.usage || null } : null };

  const mock = (await db.collection("mockDrafts").doc(String(week.mockId)).get()).data();
  const lines = pickLines(mock);
  if (!lines.length) throw userError(400, "That mock has no picks.");
  // Everything we know about each pick; the prompt doesn't need our ids.
  // Last week's published mock of this class, for "last week we had …".
  const lastWeek = await db.collection("weeklyMocks").where("year", "in", [String(week.year), Number(week.year)]).get()
    .then((q) => q.docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((w) => w.id !== String(weekId) && w.publishedAt && (!week.publishedAt || w.publishedAt.toMillis() < week.publishedAt.toMillis()))
      .sort((a, b) => b.publishedAt.toMillis() - a.publishedAt.toMillis())[0] || null)
    .catch(() => null);
  const lastMock = lastWeek?.mockId ? (await db.collection("mockDrafts").doc(String(lastWeek.mockId)).get()).data() : null;
  const picks = (await withContext(db, String(week.year), lines, mock.trades || week.trades || [], lastMock ? pickLines(lastMock) : [])).map(({ id, slug, ...rest }) => rest);
  const rules = ready.rules || {};
  const bySlot = Object.fromEntries(picks.map((p) => [p.slot, p]));
  const perCall = Math.max(4, Math.min(64, Number(rules.perCall) || 32));
  const calls = chunks(picks, perCall).map((group) => ({
    system: fill(rules.system, { year: week.year }),
    prompt: fill(rules.pickPrompt, { year: week.year, name: week.name || "", picks: group.map((p) => JSON.stringify(p)).join("\n") }),
    slots: group.map((p) => p.slot),
  }));
  if (action === "preview") return { ready: !ready.missing.length, missing: ready.missing, model: ready.model, calls: calls.length, picks: picks.length, sample: calls[0] || null };
  if (action !== "run") throw userError(400, "Unknown action.");

  if (ready.missing.length) return { ready: false, missing: ready.missing, model: ready.model };
  if (!force && lastAt && Date.now() - lastAt < AGAIN_MS && last.status === "done") {
    throw userError(409, "This week's write-ups are already made. Use “again” to redo them.");
  }

  const ref = db.collection(COL).doc(String(weekId));
  await ref.set({ weekId: String(weekId), mockId: week.mockId, year: String(week.year), status: "running", at: FieldValue.serverTimestamp(), by }, { merge: true });
  const notes = {};
  const usage = { in: 0, out: 0, calls: 0 };
  let model = ready.model;
  try {
    // Three at a time.
    for (let i = 0; i < calls.length; i += 3) {
      const results = await Promise.all(calls.slice(i, i + 3).map((c) => generate({
        system: c.system, prompt: c.prompt, json: true, model: rules.model || null, maxTokens: Number(rules.maxTokens) || 4000, temperature: rules.temperature ?? 0.7,
      })));
      for (const [k, r] of results.entries()) {
        usage.in += r.usage.in;
        usage.out += r.usage.out;
        usage.calls += 1;
        model = r.model;
        let parsed = {};
        try { parsed = JSON.parse(r.text); } catch { parsed = {}; }
        const want = new Set(calls[i + k].slots);
        Object.entries(parsed.notes || {}).forEach(([slot, text]) => {
          const clean = want.has(slot) && typeof text === "string" ? cleanNote(text, { allowValue: !!bySlot[slot]?.context?.valueRead, weaknesses: bySlot[slot]?.context?.communityWeaknesses || [], positionOrder: bySlot[slot]?.context?.draftSoFar?.positionOrder }) : null;
          if (clean) notes[slot] = clean.slice(0, 1200);
        });
      }
    }
  } catch (e) {
    await ref.set({ status: "failed", error: String(e.publicMessage || e.message).slice(0, 300), usage }, { merge: true });
    throw e;
  }
  const month = new Date().toISOString().slice(0, 7);
  await Promise.all([
    ref.set({ status: "done", notes, model, usage, at: FieldValue.serverTimestamp(), by }, { merge: false }),
    db.collection(COL).doc("_usage").set({ [month]: { calls: FieldValue.increment(usage.calls), in: FieldValue.increment(usage.in), out: FieldValue.increment(usage.out) } }, { merge: true }),
  ]);
  return { ready: true, status: "done", count: Object.keys(notes).length, of: picks.length, usage, model };
}

module.exports = { handle, pickLines, readiness, cleanNote };
