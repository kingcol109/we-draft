// server/portal/state.js
//
// The real portal as it stands, on the Portal Sim's player pool: shared by
// the team pages (public.js) and the mock portal (mock.js).
//
//   moves      every real move, { key, pid, wdId, name, pos, sub, from, to,
//              status: u|c|w, ms, src }: a We-Draft record wins, then the
//              admin's manual entry, then CFBD (order: public.js's header)
//   moveOf     pool id → his move
//   outlook    pool id → { st, to, ms }: the same, except that a commitment
//              CFBD reports counts before the admin has accepted it
//   boardEntries  the CFBD entries that aren't We-Draft players
const path = require("path");
const { pathToFileURL } = require("url");

const SRC = path.join(__dirname, "../../src/utils");
const load = (rel) => import(pathToFileURL(path.join(SRC, rel)).href);
const normName = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
const toMs = (ts) => (ts?.toMillis ? ts.toMillis() : ts?.toDate ? ts.toDate().getTime() : ts ? Date.parse(ts) || 0 : 0);

async function loadPortalState(db) {
  const [E, M, { expandPool }, { buildFactors }, { mergeConfig }, { attachDraftGrades, attachLocks }, { portalTeamSlug }, { STATE_ABBR }, { packStats }] = await Promise.all([
    load("portalSim/engine.js"), load("portalSim/models.js"), load("portalSim/pool.js"), load("portalSim/factors.js"),
    load("portalSim/config.js"), load("portalSim/attach.js"), load("portalTeams.js"), load("highSchoolMatch.js"), load("portalStats.js"),
  ]);
  const records = require(path.join(SRC, "portalSim/teamRecords.json"));
  const draft = require(path.join(SRC, "draftSim/draftHistory.json"));

  // ── Reads ──
  const [teamsSnap, cfgSnap, locksSnap, gradesSnap, brandSnap] = await Promise.all([
    db.collection("portalSimPool").doc("teams").get(),
    db.collection("config").doc("portalSim").get(),
    db.collection("config").doc("portalGrades").get(),
    db.collection("compSnapshots").doc("_grades").get(),
    db.collection("compSnapshots").doc("_cfbTeams").get(),
  ]);
  const teamsDoc = teamsSnap.data();
  if (!teamsDoc) throw new Error("The Portal Sim pool hasn't been built (scripts/buildPortalSimPool.js).");
  const chunks = await Promise.all(Array.from({ length: teamsDoc.chunks || 0 }, (_, i) => db.collection("portalSimPool").doc(`p${i}`).get().then((s) => s.data())));
  const season = (Number(teamsDoc.season) || new Date().getFullYear()) + 1; // the portal feeds next season
  const admin = cfgSnap.data() || {};
  const locks = locksSnap.data()?.rows || {};
  const fbs = brandSnap.data()?.teams || {};

  const [tpMeta, playersSnap, manualSnap] = await Promise.all([
    db.collection("transferPortal").doc(String(season)).get(),
    db.collection("players").select("First", "Last", "Slug", "School", "PriorSchool", "PortalOriginalSchool", "InPortal", "PortalCycle",
      "PortalEnteredAt", "PortalCommittedAt", "PortalWithdrawnAt", "Declared", "Eligible", "Position", "Height", "Weight", "State", "RecruitYear", "HighSchool", "PortalIgnore").get(),
    db.collection("config").doc("portalManual").get(),
  ]);
  const meta = tpMeta.data() || {};
  const cfbdEntries = (await Promise.all(Array.from({ length: meta.chunks || 0 }, (_, n) => db.collection("transferPortal").doc(`${season}_${n}`).get())))
    .flatMap((s) => s.data()?.entries || []);
  const wdMatched = new Set((meta.matches || []).map((m) => m.key));

  // ── The pool, as the sim loads it ──
  const pool = expandPool(teamsDoc, chunks);
  attachDraftGrades(pool, gradesSnap.data()?.rows);
  attachLocks(pool, locks);
  const bySlug = Object.fromEntries(pool.teams.map((t) => [t.slug, t]));
  const byId = new Map(pool.players.map((p) => [p.id, p]));
  const byWd = new Map(pool.players.filter((p) => p.wdId).map((p) => [p.wdId, p]));
  const byNameTeam = new Map();
  pool.players.forEach((p) => {
    const k = `${normName(p.name)}|${p.team}`;
    byNameTeam.set(k, byNameTeam.has(k) ? null : p); // ambiguous → no match
  });
  const wd = new Map(playersSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
  const slugOfSchool = (name) => (name ? portalTeamSlug(name) : "");

  // ── Real moves ──
  // { key, pid, wdId, name, pos, sub, from, to, status: u|c|w, ms, src }
  const moves = [];
  wd.forEach((p) => {
    if (!p.InPortal && String(p.PortalCycle || "") !== String(season)) return;
    const withdrawn = !p.InPortal && !!p.PortalWithdrawnAt;
    const committed = !p.InPortal && !withdrawn;
    const from = committed ? p.PriorSchool || "" : p.PortalOriginalSchool || p.School || "";
    const pp = byWd.get(p.id);
    moves.push({
      key: `wd:${p.id}`, pid: pp?.id || null, wdId: p.id, name: `${p.First || ""} ${p.Last || ""}`.trim(), pos: pp?.pos || p.Position || "", sub: pp?.sub || "",
      from, to: committed || withdrawn ? p.School || "" : "", status: p.InPortal ? "u" : withdrawn ? "w" : "c",
      ms: toMs(committed ? p.PortalCommittedAt : withdrawn ? p.PortalWithdrawnAt : p.PortalEnteredAt) || toMs(p.PortalEnteredAt), src: "wd",
    });
  });
  // FCS players (graded ones are on "fcs-…" pool teams, attachLocks drops
  // any unlocked since) by name|school, either the We-Draft or CFBD name.
  const fcsByName = new Map();
  const fcsTeams = new Map(pool.teams.filter((t) => t.fcs).map((t) => [t.slug, t]));
  pool.players.forEach((p) => {
    const t = fcsTeams.get(p.team);
    if (!t) return;
    const k = `${normName(p.name)}|${normName(t.school)}`;
    fcsByName.set(k, fcsByName.has(k) ? null : p);
  });
  const boardEntries = [];
  cfbdEntries.forEach((e) => {
    if (wdMatched.has(e.key)) return; // the We-Draft record speaks for him
    const fromSlug = slugOfSchool(e.originSchool);
    const fbsOrigin = !!(fromSlug && bySlug[fromSlug] && !bySlug[fromSlug].fcs);
    const nk = normName(`${e.first} ${e.last}`);
    // FCS (or unmapped) origin with no transfer stars from the admin (not a
    // graded FCS player in the pool): on the board, but flagged x — the page
    // keeps him behind "Show more" (user, 2026-12-03).
    const pp = fbsOrigin ? byNameTeam.get(`${nk}|${fromSlug}`)
      : fcsByName.get(`${nk}|${normName(e.originSchool || "")}`) || fcsByName.get(`${nk}|${normName(e.origin)}`);
    const unrated = !fbsOrigin && !pp;
    if (pp?.wdId && moves.some((m) => m.wdId === pp.wdId)) return;
    const from = e.originSchool || e.origin || "";
    const to = e.destSchool || e.dest || "";
    const status = !to ? "u" : to === from ? "w" : "c";
    const mv = { key: e.key, pid: pp?.id || null, wdId: pp?.wdId || "", name: `${e.first} ${e.last}`.trim(), pos: pp?.pos || e.pos || "", sub: pp?.sub || "", from, to, status, ms: toMs(e.date), src: "cfbd" };
    moves.push(mv);
    boardEntries.push({
      k: e.key, n: mv.name, pos: mv.pos, sub: mv.sub, from, to, st: status, d: mv.ms, id: pp?.id || "",
      s: pp?.stars || null, e: pp?.elig ?? null, ht: pp?.ht || null, wt: pp?.wt || null, state: pp?.state || "",
      ...(unrated ? { x: 1 } : {}),
    });
  });
  // The admin's manual entries (config/portalManual — the Manual Entries
  // tab, for moves CFBD hasn't caught up on). Same precedence as the page
  // (utils/portalData.js manualStands): a We-Draft record wins; CFBD wins
  // only when it has him committed and the entry doesn't; else the entry
  // replaces CFBD's move. Hand-entered players (no pool id) are left to the
  // page's live overlay.
  Object.entries(manualSnap.data()?.entries || {}).forEach(([key, m]) => {
    if (m.wd && moves.some((x) => x.src === "wd" && x.wdId === m.wd)) return;
    if (!m.pid) return;
    const i = moves.findIndex((x) => x.pid === String(m.pid));
    if (i >= 0 && moves[i].status === "c" && m.st === "u") return;
    const mv = { key: `man:${key}`, pid: String(m.pid), wdId: m.wd || "", name: m.n, pos: m.pos, sub: m.sub || "", from: m.from || "", to: m.st === "u" ? "" : m.to || "", status: m.st, ms: m.cd || m.d || 0, src: "manual" };
    if (i >= 0) moves[i] = mv; else moves.push(mv);
  });
  const moveOf = new Map(moves.filter((m) => m.pid).map((m) => [m.pid, m]));
  // Where CFBD already has a We-Draft player committed while his own record
  // still says he's in the portal (the admin hasn't accepted it yet): he's
  // off Targets and the mock right away, his record untouched.
  // pool id → { to, ms }. Dismissed and PortalIgnore'd: not believed.
  const landed = new Map();
  const entryOf = new Map(cfbdEntries.map((e) => [e.key, e]));
  (meta.matches || []).forEach((m) => {
    const e = entryOf.get(m.key);
    const to = e?.destSchool || e?.dest || "";
    if (!to || to === (e.originSchool || e.origin) || m.playerIds.length > 1) return;
    const id = m.playerIds[0];
    const pp = byWd.get(id);
    if (!pp || wd.get(id)?.PortalIgnore || meta.dismissed?.[`${m.key}#${id}`]) return;
    if (moveOf.get(pp.id)?.status === "u") landed.set(pp.id, { to, ms: toMs(e.date) });
  });
  // His status for anything about where he could go: { st: u|c|w, to, ms }, null = never in.
  const outlook = (pid) => {
    const m = moveOf.get(pid);
    if (!m) return null;
    const l = landed.get(pid);
    return l ? { st: "c", to: l.to, ms: l.ms } : { st: m.status, to: m.to, ms: m.ms };
  };
  const factors = buildFactors(records, draft, pool.teams.map((t) => t.school), mergeConfig(admin.config));
  return { E, M, portalTeamSlug, STATE_ABBR, packStats, factors, season, admin, locks, fbs, meta, cfbdEntries, pool, bySlug, byId, byWd, wd, slugOfSchool, moves, boardEntries, moveOf, landed, outlook, manualSnap };
}

module.exports = { loadPortalState, load, normName, toMs };
