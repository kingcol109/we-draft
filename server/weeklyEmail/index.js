// server/weeklyEmail/index.js
//
// The weekly email's issues and the sender (user, 2026-12-30). Used by
// api/weekly-email.js (Admin → Email, and the Tuesday cron).
//
// Server only — no client rules, so nothing here is public:
//   emailIssues/{id}  { subject, preheader, blocks (utils/weeklyEmail.js), rev,
//                       status, sendAt, createdAt, updatedAt, startedAt, sentAt,
//                       lockUntil, note, counts { sent, failed, unknown }, unsubs }
//     status  draft → scheduled → sending → sent; stopped = by the admin, or
//             something needed fixing (note says what). Only a draft can be
//             edited: what was approved is what goes out.
//   emailIssues/{id}/sends/{uid}  { status: sending | sent | failed | unknown,
//                       tries, at, id, error }. Written BEFORE each email, so
//                       nobody gets an issue twice, whatever fails.
//   emailState/settings { address, from }
//   emailState/usage    { hours: { [hour]: emails } }, the last 24 hours'
//   emailState/links    the unsubscribe links' key (links.js)
// Nothing is ever sent that an admin didn't schedule or send.
const { FieldValue } = require("firebase-admin/firestore");
const path = require("path");
const { pathToFileURL } = require("url");
const { activeProvider } = require("./provider");
const { TEST_ISSUE, linkKey, unsubscribeUrl } = require("./links");

const fail = (status, message) => Object.assign(new Error(message), { status });
const template = () => (process.env.JEST_WORKER_ID ? require("../../src/utils/weeklyEmail") : import(pathToFileURL(path.join(__dirname, "../../src/utils/weeklyEmail.js")).href));

const HOUR = 3600000;
const LATE = 12 * HOUR;        // a scheduled issue this late waits for the admin
const MAX_TRIES = 3;           // for an email that surely didn't go
const FAILS_IN_A_ROW = 5;      // then something's wrong with all of them
const issuesOf = (db) => db.collection("emailIssues");
const stateOf = (db, id) => db.collection("emailState").doc(id);

// Who gets it: signed up, address confirmed, one email an address.
async function audience(db) {
  const snap = await db.collection("emailPrefs").where("weekly", "==", true).get();
  const seen = new Set();
  return snap.docs.map((d) => ({ uid: d.id, email: String(d.data().email || "").trim(), ok: d.data().confirmed === true }))
    .filter((p) => { const k = p.email.toLowerCase(); if (!p.ok || !k || seen.has(k)) return false; seen.add(k); return true; });
}

async function settings(db, provider = activeProvider()) {
  const s = (await stateOf(db, "settings").get()).data() || {};
  const senders = provider.senders();
  const from = senders.find((x) => x.email === s.from) || senders.find((x) => x.email.startsWith("updates@")) || senders[0] || null;
  return { address: s.address || "", from, senders };
}
async function saveSettings(db, { address, from }) {
  const clean = String(address || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!activeProvider().senders().some((s) => s.email === from)) throw fail(400, "That isn't one of our sending addresses.");
  await stateOf(db, "settings").set({ address: clean, from });
}

// Everything that stops a real send, in words that say what to fix.
async function blockers(db, issue) {
  const { issueProblems, renderWeekly } = await template();
  const provider = activeProvider();
  const s = await settings(db, provider);
  const { missing } = renderWeekly(issue, { unsubscribeUrl: "https://x.x", address: s.address });
  return [provider.ready(), !s.from && "GMAIL_SENDERS has no address to send from.", ...missing.map((m) => `Add the ${m} in Settings.`), ...issueProblems(issue)].filter(Boolean);
}

async function usage(db, now) {
  const hours = (await stateOf(db, "usage").get()).data()?.hours || {};
  const recent = Object.fromEntries(Object.entries(hours).filter(([h]) => Number(h) > now / HOUR - 25));
  return { recent, total: Object.values(recent).reduce((a, n) => a + n, 0) };
}

// ── The admin's changes ──
const readIssue = async (db, id) => {
  if (!/^[\w-]{4,64}$/.test(String(id || ""))) throw fail(400, "Missing issue.");
  const d = await issuesOf(db).doc(id).get();
  if (!d.exists) throw fail(404, "That issue doesn't exist any more.");
  return { id, ...d.data() };
};
async function createIssue(db, copyOf, now = Date.now()) {
  const { cleanIssue } = await template();
  const base = cleanIssue(copyOf ? await readIssue(db, copyOf) : { blocks: [{ id: "b1", type: "heading" }, { id: "b2", type: "text" }] });
  const ref = issuesOf(db).doc();
  await ref.create({ ...base, status: "draft", rev: 1, createdAt: now, updatedAt: now });
  return ref.id;
}
// Changes an issue only from one of `allowed` statuses, all or nothing.
async function change(db, id, allowed, make) {
  await readIssue(db, id);
  return db.runTransaction(async (tx) => {
    const ref = issuesOf(db).doc(id);
    const d = (await tx.get(ref)).data();
    if (!d || !allowed.includes(d.status)) throw fail(409, `This issue is ${d?.status || "gone"} now, so that can't be done. Refresh to see it.`);
    const patch = make(d);
    tx.update(ref, patch);
    return { ...d, ...patch };
  });
}
async function saveIssue(db, id, input, rev, now = Date.now()) {
  const { cleanIssue } = await template();
  const next = cleanIssue(input);
  const out = await change(db, id, ["draft"], (d) => {
    if (d.rev !== rev) throw fail(409, "This issue was changed in another window. Refresh before editing it.");
    return { ...next, rev: d.rev + 1, updatedAt: now };
  });
  return out.rev;
}
async function deleteIssue(db, id) {
  const ref = issuesOf(db).doc((await readIssue(db, id)).id);
  await db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).data()?.status !== "draft") throw fail(409, "Only a draft can be deleted.");
    tx.delete(ref);
  });
}
async function mustBeReady(db, id, rev) {
  const issue = await readIssue(db, id);
  if (issue.rev !== rev) throw fail(409, "This issue was changed in another window. Refresh and check it first.");
  const why = await blockers(db, issue);
  if (why.length) throw fail(400, why.join(" "));
}
async function scheduleIssue(db, id, sendAt, rev, now = Date.now()) {
  const { isTuesday } = await template();
  if (!Number.isFinite(sendAt) || sendAt < now + 60000) throw fail(400, "Pick a time that hasn't passed.");
  if (sendAt > now + 60 * 24 * HOUR) throw fail(400, "Pick a Tuesday in the next two months.");
  if (!isTuesday(sendAt)) throw fail(400, "The weekly email goes out on Tuesdays.");
  await mustBeReady(db, id, rev);
  await change(db, id, ["draft"], (d) => {
    if (d.rev !== rev) throw fail(409, "This issue just changed. Check it again first.");
    return { status: "scheduled", sendAt, note: "" };
  });
}
// Back to a draft — also one that was stopped before anyone got it.
const unschedule = (db, id) => change(db, id, ["scheduled", "stopped"], (d) => {
  if (d.startedAt && d.counts) throw fail(409, "Some people already got this one. Duplicate it to change it.");
  return { status: "draft", sendAt: null, note: "" };
});
async function startNow(db, id, rev, now = Date.now()) {
  await mustBeReady(db, id, rev);
  await change(db, id, ["draft", "stopped"], (d) => {
    if (d.rev !== rev) throw fail(409, "This issue just changed. Check it again first.");
    return { status: "sending", sendAt: d.sendAt || now, note: "" };
  });
}
const stopIssue = (db, id) => change(db, id, ["sending", "scheduled"], () => ({ status: "stopped", note: "You stopped it." }));

const message = async (issue, { from, address, url }) => {
  const { renderWeekly, easternDate } = await template();
  const m = renderWeekly(issue, { unsubscribeUrl: url, address, campaign: easternDate(issue.sendAt || Date.now()) });
  // Gmail's and Yahoo's own Unsubscribe button, one click (RFC 8058).
  return { from, subject: m.subject, html: m.html, text: m.text, headers: { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
};
// To one address of the admin's; the footer may still have gaps.
async function sendTest(db, id, to, uid) {
  const provider = activeProvider();
  const issue = await readIssue(db, id);
  if (!/^[^\s@<>(),;:"\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(String(to || ""))) throw fail(400, "Enter one email address for the test.");
  if (provider.ready()) throw fail(503, provider.ready());
  const { from, address } = await settings(db, provider);
  if (!from) throw fail(503, "GMAIL_SENDERS has no address to send from.");
  const mail = await message(issue, { from, address, url: unsubscribeUrl(await linkKey(db), uid, TEST_ISSUE) });
  await provider.send({ ...mail, to, subject: `[Test] ${mail.subject || "(no subject)"}` });
}

// ── Sending ──
// One stretch of an issue's sending, up to `budget` ms; the next picks up
// where it stopped. Two never run at once (lockUntil), and each person's
// record is made before their email.
async function runIssue(db, id, { budget = 230000, clock = Date.now, provider = activeProvider() } = {}) {
  const ref = issuesOf(db).doc(id);
  const start = clock();
  const issue = await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    const due = d?.status === "sending" || (d?.status === "scheduled" && d.sendAt <= start);
    if (!due || (d.lockUntil || 0) > start) return null;
    if (d.status === "scheduled" && start - d.sendAt > LATE) {
      tx.update(ref, { status: "stopped", note: "Its time passed without it going out. Check it's still current, then send it." });
      return null;
    }
    const patch = { status: "sending", lockUntil: start + budget + 60000, startedAt: d.startedAt || start };
    tx.update(ref, patch);
    return { ...d, ...patch };
  });
  if (!issue) return { ran: false };

  const done = {}; // status / note to leave behind
  const sends = new Map();
  let hour = {}, used = 0;
  const saveUsage = async () => { if (Object.keys(hour).length) { const h = hour; hour = {}; await stateOf(db, "usage").set({ hours: Object.fromEntries(Object.entries(h).map(([k, n]) => [k, FieldValue.increment(n)])) }, { merge: true }); } };
  try {
    const why = await blockers(db, issue);
    if (why.length) { Object.assign(done, { status: "stopped", note: why.join(" ") }); return { ran: true }; }
    const [people, past, key, s] = await Promise.all([audience(db), ref.collection("sends").get(), linkKey(db), settings(db, provider)]);
    past.docs.forEach((d) => sends.set(d.id, d.data()));
    const u = await usage(db, start);
    used = u.total;
    const todo = people.filter((p) => { const x = sends.get(p.uid); return !x || (x.status === "failed" && x.tries < MAX_TRIES); });
    let streak = 0, finished = true, n = 0;
    for (const p of todo) {
      if (clock() - start > budget) { finished = false; break; }
      if (used >= provider.dailyLimit) { finished = false; done.note = `Reached ${provider.dailyLimit.toLocaleString("en-US")} emails in 24 hours. The rest go out as room opens up.`; break; }
      // Stopped, or they opted out, since this stretch began.
      if (n++ % 10 === 0 && (await ref.get()).data()?.status !== "sending") { finished = false; break; }
      if ((await db.collection("emailPrefs").doc(p.uid).get()).data()?.weekly !== true) continue;
      const rec = ref.collection("sends").doc(p.uid);
      const tries = (sends.get(p.uid)?.tries || 0) + 1;
      const row = { status: "sending", tries, at: clock() };
      if (sends.has(p.uid)) await rec.set(row); else await rec.create(row);
      sends.set(p.uid, row);
      try {
        const out = await provider.send({ ...(await message(issue, { from: s.from, address: s.address, url: unsubscribeUrl(key, p.uid, id) })), to: p.email });
        Object.assign(row, { status: "sent", id: out.id || "" });
        streak = 0;
      } catch (e) {
        // A limit isn't this person's failure: same try again next time.
        if (e.busy) { Object.assign(row, { status: "failed", tries: tries - 1, error: "Waiting: sending limit." }); done.note = "The email service asked us to slow down. The rest go out shortly."; }
        else Object.assign(row, { status: e.unsent ? "failed" : "unknown", error: String(e.message || "").slice(0, 300) });
        streak += 1;
        if (e.busy) { finished = false; await rec.set(row); break; }
      }
      await rec.set(row);
      if (row.status !== "failed") { used += 1; const h = Math.floor(row.at / HOUR); hour[h] = (hour[h] || 0) + 1; if (n % 20 === 0) await saveUsage(); }
      if (streak >= FAILS_IN_A_ROW) { finished = false; Object.assign(done, { status: "stopped", note: `${streak} emails in a row didn't go out. ${row.error}` }); break; }
    }
    const retry = people.some((p) => { const x = sends.get(p.uid); return x?.status === "failed" && x.tries < MAX_TRIES; });
    if (finished && !retry) Object.assign(done, { status: "sent", sentAt: clock(), note: people.length ? "" : "Nobody was signed up." });
    return { ran: true };
  } catch (e) {
    done.note = "Something went wrong partway. It carries on at the next check.";
    throw e;
  } finally {
    await saveUsage().catch((e) => console.error("[weekly-email] usage", e));
    const c = { sent: 0, failed: 0, unknown: 0 };
    sends.forEach((x) => { c[x.status === "sending" ? "unknown" : x.status] += 1; });
    await db.runTransaction(async (tx) => {
      const d = (await tx.get(ref)).data();
      if (!d) return;
      const { status, ...rest } = done;
      // The admin's Stop wins over this run's own ending, unless it finished.
      const next = d.status === "sending" || status === "sent" ? { ...(status ? { status } : {}), ...rest } : {};
      tx.update(ref, { ...next, ...(sends.size ? { counts: c } : {}), lockUntil: 0 });
    });
  }
}
// The cron's: any issue that's due or under way.
async function runDue(db, opts = {}) {
  const now = (opts.clock || Date.now)();
  const snap = await issuesOf(db).where("status", "in", ["scheduled", "sending"]).get();
  const ids = snap.docs.filter((d) => d.data().status === "sending" || d.data().sendAt <= now).sort((a, b) => a.data().sendAt - b.data().sendAt).map((d) => d.id);
  if (!ids.length) return { due: 0 };
  return { due: ids.length, id: ids[0], ...(await runIssue(db, ids[0], opts)) };
}

// ── Unsubscribe ── true when they were on the list.
async function unsubscribe(db, uid, issueId) {
  const ref = db.collection("emailPrefs").doc(uid);
  const was = await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    if (d?.weekly !== true) return false;
    tx.update(ref, { weekly: false, source: "unsubscribe", preChecked: false, at: FieldValue.serverTimestamp() });
    return true;
  });
  if (was) await issuesOf(db).doc(issueId).update({ unsubs: FieldValue.increment(1) }).catch(() => {}); // a deleted issue
  return was;
}

module.exports = { audience, settings, saveSettings, blockers, usage, readIssue, createIssue, saveIssue, deleteIssue, scheduleIssue, unschedule, startNow, stopIssue, sendTest, runIssue, runDue, unsubscribe };
