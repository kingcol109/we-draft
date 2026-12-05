// scripts/buildXData.js
//
// We-Draft X's data (the professional terminal, /x): every college player's
// value and every team's room, for the matching model in
// src/utils/xMatch.mjs. Reads only Firestore:
//   schools                    levels (P4 / G5 / FCS), locations
//   config/portalSim.tiers     the admin's team tiers (FBS), else defaults
//   cfbRosters                 rosters, CFBD stats, hometowns, recruiting
//   pffGrades                  PFF season grade + snaps — ADMIN-ONLY input:
//                              it only moves a player's value; no PFF
//                              number is written anywhere
//   portalStars/{teamId}       CFBD id → We-Draft id, transfer stars (2–6)
//   compSnapshots/_grades      community draft grades
//   config/portalGrades        the admin's locked transfer stars
//   compSnapshots/_portal_{slug}  FBS fates, roles, DL/EDGE split, signees,
//                              the Portal Sim's needs
//   instagramContacts          active primary handles (by We-Draft slug)
//
// Writes xData (rules: X members and admins only):
//   xData/meta       { season, builtAt, bands, counts, parts }
//   xData/teams      { teams: [ { id, school, slug, short, level, tier, conf,
//                     st, loc:[lat,lng], logo, c1, need:{g:0..3},
//                     room:{g:"v,v,…" best first} } ] }
//   xData/players_N  { rows: [ packPlayer strings ] } — players with
//                     eligibility left after the season
//   xData/ig         { bySlug: { slug: username } }
//
// Run with:
//   node -r dotenv/config scripts/buildXData.js          (add --dry to only report,
//                                                         --out=file.json to dump what it'd write)

const { getFirestore } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

const DRY = process.argv.includes("--dry");
const PART = 7000;

const slugOf = (name) => String(name || "").toLowerCase().replace(/&/g, "").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const LEAVING = ["x", "n", "p", "t"];

(async () => {
  const X = await import("../src/utils/xMatch.mjs");
  const db = getFirestore();
  const [schoolSnap, simCfg, rosterSnap, pffSnap, starSnap, gradesDoc, locksDoc, igSnap] = await Promise.all([
    db.collection("schools").get(),
    db.collection("config").doc("portalSim").get(),
    db.collection("cfbRosters").get(),
    db.collection("pffGrades").get(),
    db.collection("portalStars").get(),
    db.collection("compSnapshots").doc("_grades").get(),
    db.collection("config").doc("portalGrades").get(),
    db.collection("instagramContacts").where("active", "==", true).get(),
  ]);
  const tiers = simCfg.data()?.tiers || {};

  // ── Teams ──
  const teams = new Map(); // teamId → team
  schoolSnap.docs.forEach((d) => {
    const s = d.data();
    const level = X.levelOf(s);
    if (!level || s.CFBDTeamId == null || s.CFBDTeamId === "") return;
    const slug = slugOf(s.School);
    const tier = level === "FCS" ? 6 : Number(tiers[slug]) || X.defaultTier(s.School, s.Conference, s.Division);
    teams.set(String(s.CFBDTeamId), {
      id: String(s.CFBDTeamId), school: s.School, slug, short: s.Short || "", level, tier, conf: s.Division === "FBS" ? s.Conference || "Independent" : s.Conference || "FCS",
      st: s.State || "", loc: s.Latitude != null && s.Longitude != null ? [Math.round(Number(s.Latitude) * 100) / 100, Math.round(Number(s.Longitude) * 100) / 100] : null,
      logo: s.LogoDark || s.LogoBlack || s.Logo1 || "", c1: s.Color1 || "",
    });
  });
  // Portal Sim docs (FBS).
  const portalDocs = new Map();
  await Promise.all([...teams.values()].filter((t) => t.level !== "FCS").map(async (t) => {
    const d = await db.collection("compSnapshots").doc(`_portal_${t.slug}`).get();
    if (d.exists) portalDocs.set(t.id, d.data());
  }));

  // ── Inputs by player ──
  const pff = new Map();
  pffSnap.docs.forEach((d) => Object.entries(d.data().players || {}).forEach(([id, r]) => pff.set(id, { g: r.g, sn: r.sn, cat: r.cat })));
  const wdOf = new Map();
  const tStars = new Map(); // CFBD id → [stars, basis]
  starSnap.docs.forEach((d) => Object.entries(d.data().rows || {}).forEach(([id, r]) => {
    if (!Array.isArray(r)) return;
    if (r[5]) wdOf.set(id, r[5]);
    if (r[0]) tStars.set(id, [Number(r[0]), r[1]]);
  }));
  const draft = gradesDoc.data()?.rows || {};
  const locks = locksDoc.data()?.rows || {};
  const lockOf = (id) => { const c = String(locks[id] || ""); return /[am]/.test(c[1] || "") ? Number(c[0]) || null : null; };
  const ig = {};
  igSnap.docs.forEach((d) => { const c = d.data(); if (c.primary !== false && c.playerSlug && c.instagramUsername) ig[c.playerSlug] = c.instagramUsername; });

  // ── Every rostered player ──
  const all = []; // { id, row, team, portal row, g, prod }
  rosterSnap.docs.forEach((d) => {
    const team = teams.get(d.id);
    if (!team) return;
    const pd = portalDocs.get(d.id);
    const byId = new Map((pd?.roster || []).map((r) => [String(r.id), r]));
    (d.data().players || []).forEach((row) => {
      const pr = byId.get(String(row.id)) || null;
      const g = X.groupOf(pr?.pos || row.pos);
      all.push({ id: String(row.id), row, team, pr, g, prod: X.production(g, row.s) });
    });
  });
  // Production percentile within group × division (FBS / FCS), among players who produced.
  const pools = new Map();
  all.forEach((p) => { if (p.prod > 0) { const k = `${p.g}|${p.team.level === "FCS" ? "F" : "B"}`; (pools.get(k) || pools.set(k, []).get(k)).push(p.prod); } });
  pools.forEach((xs) => xs.sort((a, b) => a - b));
  const pctOf = (p) => {
    if (p.g === "OL") return null; // OL: his role stands in
    const xs = pools.get(`${p.g}|${p.team.level === "FCS" ? "F" : "B"}`);
    if (!xs?.length) return null;
    if (p.prod <= 0) return 0;
    let lo = 0; let hi = xs.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < p.prod) lo = m + 1; else hi = m; }
    return lo / xs.length;
  };
  // Values.
  all.forEach((p) => {
    const e = p.pr?.e ?? X.eligLeft(p.row);
    p.e = e;
    const wd = wdOf.get(p.id) || "";
    p.wd = wd;
    // Transfer stars: the admin's lock, else the built ones (portalStars).
    const lk = lockOf(p.id); const auto = tStars.get(p.id);
    p.ts = lk || auto?.[0] || null;
    p.tsEarned = !!lk || auto?.[1] === "d";
    const out = X.playerValue({
      tier: p.team.tier, pff: pff.get(p.id) || null, prodPct: pctOf(p), produced: p.prod > 0, role: p.pr?.role || "",
      rating: p.row.rating, stars: p.row.stars, seasons: e == null ? 2 : 5 - e, draftAvg: wd ? draft[wd]?.[0] ?? null : null, lock: lockOf(p.id),
      ts: p.ts, tsEarned: p.tsEarned,
    });
    p.v = out.v; p.c = out.conf;
    p.fate = p.pr?.f || (p.pr || portalDocs.has(p.team.id) ? "r" : e === 0 ? "x" : "r");
  });

  // ── Bands: this season's starters at each tier ──
  const startersByTier = {};
  const fcsByTeamGroup = new Map();
  all.forEach((p) => {
    if (p.g === "ST" || p.g === "ATH") return;
    if (p.pr?.role === "starter") (startersByTier[p.team.tier] ||= []).push(p.v);
    if (p.team.level === "FCS") { const k = `${p.team.id}|${p.g}`; (fcsByTeamGroup.get(k) || fcsByTeamGroup.set(k, []).get(k)).push(p); }
  });
  fcsByTeamGroup.forEach((list, k) => {
    const g = k.split("|")[1];
    list.sort((a, b) => b.prod - a.prod || b.v - a.v).slice(0, X.STARTERS[g] || 1).filter((p) => p.prod > 0).forEach((p) => (startersByTier[6] ||= []).push(p.v));
  });
  const bands = X.bandsFrom(startersByTier);

  // ── Rooms + needs ──
  const rooms = new Map(); // teamId → { g: [values] }
  const push = (tid, g, v) => { const r = rooms.get(tid) || rooms.set(tid, {}).get(tid); (r[g] ||= []).push(v); };
  all.forEach((p) => { if (!LEAVING.includes(p.fate) && p.e !== 0) push(p.team.id, p.g, p.v); });
  const byPlayer = new Map(all.map((p) => [p.id, p]));
  portalDocs.forEach((pd, tid) => {
    (pd.roster || []).forEach((r) => {
      if (r.f !== "a") return;
      const p = byPlayer.get(String(r.id));
      if (p && p.team.id !== tid) push(tid, X.groupOf(r.pos), p.v);
    });
    (pd.signees || []).forEach((s) => {
      const v = X.playerValue({ tier: teams.get(tid).tier, stars: s.rs, rating: s.rr && s.rr <= 100 ? 0.975 : null, seasons: 1 }).v;
      push(tid, X.groupOf(s.pos), v);
    });
  });
  const teamOut = [];
  teams.forEach((t) => {
    const r = rooms.get(t.id);
    if (!r) return; // no roster
    const pd = portalDocs.get(t.id);
    const split = !!pd; // DL / EDGE split only where the Portal Sim set positions
    if (!split && r.EDGE) { r.DL = [...(r.DL || []), ...r.EDGE]; delete r.EDGE; }
    const need = {}; const room = {};
    Object.keys(r).forEach((g) => r[g].sort((a, b) => b - a));
    X.MATCH_GROUPS.forEach((g) => {
      if (!split && g === "EDGE") return;
      const list = r[g] || [];
      const S = g === "DL" && !split ? 4 : X.STARTERS[g];
      const rn = X.roomNeed(list, S, bands[t.tier].s);
      const sim = pd?.needs ? (g === "ST" ? Math.max(Number(pd.needs.K) || 0, Number(pd.needs.P) || 0) : pd.needs[g]) : null;
      need[g] = sim != null ? Math.round(((Number(sim) + rn) / 2) * 10) / 10 : rn;
      room[g] = list.slice(0, 14).join(",");
    });
    teamOut.push({ ...t, need, room });
  });

  // ── Players with eligibility left ──
  const players = all.filter((p) => p.e == null || p.e > 0).map((p) => X.packPlayer({
    id: p.id, n: `${p.row.first || ""} ${p.row.last || ""}`.trim(), pos: p.pr?.sub || p.row.pos || "", g: p.g, team: p.team.id, e: p.e,
    v: p.v, c: p.c, home: p.row.home || "", homeLoc: Array.isArray(p.row.hl) ? [Math.round(p.row.hl[0] * 100) / 100, Math.round(p.row.hl[1] * 100) / 100] : null,
    rs: p.row.stars || "", role: p.pr?.role || "", f: p.fate === "r" ? "" : p.fate, slug: p.row.slug || "", wd: p.wd, ts: p.ts, stats: X.statsFor(p.g, p.row.s),
  }));
  const parts = Math.ceil(players.length / PART);
  const tierCount = {}; teamOut.forEach((t) => { tierCount[t.tier] = (tierCount[t.tier] || 0) + 1; });
  const counts = { players: players.length, rostered: all.length, teams: teamOut.length, tiers: tierCount, withPff: all.filter((p) => pff.has(p.id)).length, ig: Object.keys(ig).length };
  console.log(`${DRY ? "[dry] " : ""}bands`, JSON.stringify(bands));
  console.log(JSON.stringify(counts), "parts", parts, "teams doc ~", Math.round(JSON.stringify(teamOut).length / 1024), "KB", "players ~", Math.round(JSON.stringify(players).length / 1024), "KB");
  const OUT = (process.argv.find((a) => a.startsWith("--out=")) || "").slice(6);
  if (OUT) require("fs").writeFileSync(OUT, JSON.stringify({ bands, teams: teamOut, players }));
  if (DRY) process.exit(0);

  const col = db.collection("xData");
  for (let i = 0; i < parts; i += 1) await col.doc(`players_${i}`).set({ rows: players.slice(i * PART, (i + 1) * PART) });
  await col.doc("teams").set({ teams: teamOut });
  await col.doc("ig").set({ bySlug: ig });
  await col.doc("meta").set({ season: X.SEASON, builtAt: FieldValue.serverTimestamp(), bands, counts, parts });
  // Old parts past the new count.
  const old = await col.get();
  await Promise.all(old.docs.filter((d) => /^players_\d+$/.test(d.id) && Number(d.id.split("_")[1]) >= parts).map((d) => d.ref.delete()));
  console.log("xData written.");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
