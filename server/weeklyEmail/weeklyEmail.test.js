/** @jest-environment node */
jest.mock("firebase-admin/firestore", () => ({ FieldValue: { serverTimestamp: () => 1, increment: (n) => ({ inc: n }) } }), { virtual: true });
const W = require("./index");
const { checkLink, linkKey, unsubscribeUrl } = require("./links");
const T = require("../../src/utils/weeklyEmail");

// Just enough of Firestore, in memory.
function fakeDb(seed = {}) {
  const store = new Map(Object.entries(seed));
  const merge = (old, d) => Object.fromEntries(Object.entries({ ...old, ...d }).map(([k, v]) => [k, v?.inc != null ? (old?.[k] || 0) + v.inc : v && typeof v === "object" && !Array.isArray(v) && d[k] === v && k === "hours" ? merge(old?.[k], v) : v]));
  let auto = 0;
  const snap = (p) => ({ id: p.split("/").pop(), exists: store.has(p), data: () => (store.has(p) ? { ...store.get(p) } : undefined) });
  const doc = (p) => ({
    id: p.split("/").pop(), path: p, get: async () => snap(p),
    set: async (d, o) => { store.set(p, merge(o?.merge ? store.get(p) : {}, d)); },
    create: async (d) => { if (store.has(p)) throw Object.assign(new Error("exists"), { code: 6 }); store.set(p, { ...d }); },
    update: async (d) => { if (!store.has(p)) throw new Error("none"); store.set(p, merge(store.get(p), d)); },
    delete: async () => { store.delete(p); }, collection: (c) => col(`${p}/${c}`),
  });
  const col = (c, test = () => true) => ({
    doc: (id = `auto${(auto += 1)}`) => doc(`${c}/${id}`),
    where: (f, op, v) => col(c, (d) => test(d) && (op === "in" ? v.includes(d[f]) : d[f] === v)),
    get: async () => ({ docs: [...store.keys()].filter((k) => k.startsWith(`${c}/`) && !k.slice(c.length + 1).includes("/") && test(store.get(k))).map(snap) }),
  });
  return { store, collection: (c) => col(c), runTransaction: (fn) => fn({ get: (r) => r.get(), update: (r, d) => { r.update(d); }, delete: (r) => { r.delete(); } }) };
}

const TUE = Date.parse("2027-01-05T15:00:00Z"); // 10am in New York
const people = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`emailPrefs/u${i}`, { weekly: true, confirmed: true, email: `u${i}@x.com` }]));
const issue = { subject: "This week", preheader: "", blocks: [{ id: "a", type: "text", text: "Hi [mocks](https://we-draft.com/mocks/2027)" }] };
const base = (n, more) => fakeDb({ ...people(n), "emailState/settings": { address: "PO Box 1", from: "updates@we-draft.com" }, "emailIssues/one1": { ...T.cleanIssue(issue), status: "scheduled", rev: 1, sendAt: TUE }, ...more });
const outbox = (over = {}) => { const sent = []; return { sent, name: "T", dailyLimit: 1500, ready: () => "", senders: () => [{ name: "", email: "updates@we-draft.com" }], send: async (m) => { sent.push(m); return { id: "x" }; }, ...over }; };
const run = (db, provider, at = TUE, more = {}) => W.runDue(db, { provider, clock: () => at, ...more });
const it1 = (db) => db.store.get("emailIssues/one1");

beforeAll(() => { process.env.GMAIL_SENDERS = "updates@we-draft.com"; process.env.GMAIL_SERVICE_ACCOUNT_KEY = "x"; });
beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));

test("sends once to everyone signed up and confirmed, one an address", async () => {
  const db = base(3, { "emailPrefs/no": { weekly: false, confirmed: true, email: "n@x.com" }, "emailPrefs/un": { weekly: true, confirmed: false, email: "c@x.com" }, "emailPrefs/dup": { weekly: true, confirmed: true, email: "U0@x.com" } });
  const p = outbox();
  await run(db, p);
  expect(p.sent.map((m) => m.to)).toEqual(["u0@x.com", "u1@x.com", "u2@x.com"]);
  expect(it1(db)).toMatchObject({ status: "sent", counts: { sent: 3, failed: 0, unknown: 0 }, lockUntil: 0 });
  expect(p.sent[0].headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  expect(p.sent[0].html).toContain("utm_campaign=2027-01-05");
  await run(db, p);
  expect(p.sent).toHaveLength(3);
});
test("nothing before its time; a draft never", async () => {
  const p = outbox(), db = base(2);
  await run(db, p, TUE - 1);
  db.store.get("emailIssues/one1").status = "draft";
  await run(db, p);
  expect(p.sent).toHaveLength(0);
});
test("twelve hours late waits for the admin", async () => {
  const p = outbox(), db = base(1);
  await run(db, p, TUE + 13 * 3600000);
  expect([p.sent.length, it1(db).status]).toEqual([0, "stopped"]);
});
test("no mailing address: refused", async () => {
  const p = outbox(), db = base(1, { "emailState/settings": { address: "", from: "updates@we-draft.com" } });
  await run(db, p);
  expect(p.sent).toHaveLength(0);
  expect(it1(db)).toMatchObject({ status: "stopped", note: expect.stringContaining("mailing address") });
});
test("the daily limit pauses it; the rest go later, nobody twice", async () => {
  const p = outbox({ dailyLimit: 2 }), db = base(5);
  await run(db, p);
  expect(it1(db)).toMatchObject({ status: "sending", counts: { sent: 2 } });
  await run(db, p, TUE + 3600000);
  expect(p.sent).toHaveLength(2);
  await run(db, p, TUE + 26 * 3600000);
  await run(db, p, TUE + 52 * 3600000);
  expect(new Set(p.sent.map((m) => m.to)).size).toBe(5);
  expect([p.sent.length, it1(db).status]).toEqual([5, "sent"]);
});
test("a clear failure is retried, an unclear one never", async () => {
  let n = 0;
  const tried = [];
  const p = outbox({ send: async (m) => { tried.push(m.to); n += 1; if (n === 1) throw Object.assign(new Error("no"), { unsent: true }); if (n === 2) throw new Error("timeout"); return {}; } });
  const db = base(3);
  await run(db, p);
  expect(it1(db).status).toBe("sending");
  await run(db, p);
  expect(tried).toEqual(["u0@x.com", "u1@x.com", "u2@x.com", "u0@x.com"]);
  expect(it1(db)).toMatchObject({ status: "sent", counts: { sent: 2, unknown: 1, failed: 0 } });
});
test("'slow down' stops the stretch and costs no try", async () => {
  let busy = true;
  const p = outbox(), send = p.send;
  p.send = async (m) => { if (busy) throw Object.assign(new Error("quota"), { unsent: true, busy: true }); return send(m); };
  const db = base(3);
  for (let i = 0; i < 4; i += 1) await run(db, p);
  busy = false;
  await run(db, p);
  expect([p.sent.length, it1(db).status]).toEqual([3, "sent"]);
});
test("five failures in a row stop it", async () => {
  const p = outbox({ send: async () => { throw Object.assign(new Error("bad key"), { unsent: true }); } }), db = base(9);
  await run(db, p);
  expect(it1(db)).toMatchObject({ status: "stopped", counts: { failed: 5 }, note: expect.stringContaining("bad key") });
});
test("Stop, and an opt-out partway, are obeyed", async () => {
  const db = base(15), p = outbox(), send = p.send;
  p.send = async (m) => { if (m.to === "u0@x.com") await W.unsubscribe(db, "u1", "one1"); if (m.to === "u5@x.com") await W.stopIssue(db, "one1"); return send(m); };
  await run(db, p);
  const to = p.sent.map((m) => m.to);
  expect(to).not.toContain("u1@x.com");
  expect(to.length).toBeLessThan(11);
  expect(it1(db)).toMatchObject({ status: "stopped", unsubs: 1 });
});
test("two runs at once: the second does nothing", async () => {
  const db = base(3), p = outbox();
  let second;
  const send = p.send;
  p.send = async (m) => { second = second || (await run(db, p)); return send(m); };
  await run(db, p);
  expect(second.ran).toBe(false);
  expect(p.sent).toHaveLength(3);
});
test("editing and scheduling", async () => {
  const db = base(1), id = await W.createIssue(db, "one1", TUE);
  expect(await W.saveIssue(db, id, issue, 1)).toBe(2);
  await expect(W.saveIssue(db, id, issue, 1)).rejects.toThrow("another window");
  await expect(W.scheduleIssue(db, id, TUE + 86400000, 2, TUE)).rejects.toThrow("Tuesdays");
  await W.scheduleIssue(db, id, TUE + 7 * 86400000, 2, TUE);
  await expect(W.saveIssue(db, id, issue, 2)).rejects.toThrow("scheduled now");
  await expect(W.deleteIssue(db, id)).rejects.toThrow("Only a draft");
  await W.unschedule(db, id);
  await W.deleteIssue(db, id);
  expect(db.store.has(`emailIssues/${id}`)).toBe(false);
});
test("unsubscribe links are signed for one person", async () => {
  const db = base(1), key = await linkKey(db);
  expect(await linkKey(db)).toBe(key);
  const q = Object.fromEntries(new URL(unsubscribeUrl(key, "u0", "one1")).searchParams);
  expect([checkLink(key, q), checkLink(key, { ...q, u: "u1" }), checkLink(key, { ...q, t: "" })]).toEqual([true, false, false]);
  expect([await W.unsubscribe(db, "u0", "one1"), await W.unsubscribe(db, "u0", "one1")]).toEqual([true, false]);
  expect(it1(db).unsubs).toBe(1);
});
test("New York's Tuesday, either side of the clock change", () => {
  expect(T.easternMs("2027-01-05", "10:00")).toBe(TUE);
  expect(new Date(T.easternMs("2027-07-06", "10:00")).toISOString()).toBe("2027-07-06T14:00:00.000Z");
  expect(T.isTuesday(Date.parse("2027-01-06T03:00:00Z"))).toBe(true);
  expect(T.nextTuesdays(Date.parse("2026-12-30T17:00:00Z"), 2)).toEqual(["2027-01-05", "2027-01-12"]);
});
test("the message is escaped, links are checked", () => {
  const m = T.renderWeekly(T.cleanIssue({ subject: "<S>", blocks: [{ type: "text", text: "<script>x</script> [a](javascript:alert(1)) [b](https://x.com/a?b=1&c=2)" }, { type: "heading", text: "Off", off: true }] }), { campaign: "c" });
  expect(m.html).not.toContain("<script>");
  expect(m.html).not.toContain('href="javascript');
  expect(m.html).toContain('href="https://x.com/a?b=1&amp;c=2"');
  expect(m.html).not.toContain(">Off<");
  expect(m.missing).toEqual(["unsubscribe link", "mailing address"]);
  expect(T.issueProblems(T.cleanIssue({ subject: "S", blocks: [{ type: "text", text: "[a](we-draft.com)" }] }))).toHaveLength(1);
});
