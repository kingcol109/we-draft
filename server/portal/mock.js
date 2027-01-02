// server/portal/mock.js
//
// The mock portal: compSnapshots/_portal_mock (/portal/mock — pages/
// PortalMock.jsx; the Portal News rows' top three; each team's Targets).
// How it picks: src/utils/portalSim/fanMock.js. Too much work for a Vercel
// function (about 1.5 s a run), so it's scripts/buildPortalMock.mjs on a
// GitHub schedule (.github/workflows/build-portal-mock.yml), which plays the
// runs on every core and hands them to finishMock.
//
// Every time: players who've committed for real come off the board (they're
// on their new school's roster and its money is spent) and are marked
// against the pick he had; everyone else keeps his pick unless another
// school now clearly leads.
//
// Editions come out Mondays (src/utils/portalSim/mockWeek.js): the first
// build after 6 a.m. Eastern re-picks everyone and keeps a copy as
// compSnapshots/_portal_mock_{date}. Every other build holds the picks and
// only adds who's come in. (Before the season's first edition, each build
// picks fresh.)
const { loadPortalState, load } = require("./state");
const { fanSignings } = require("./fanTargets");

const FLIPS_KEPT = 40;
const SIGNED_KEPT = 1500;
const POPULAR = 15;

// What the runs need: { data (initFrenzy's), fans } + the rest for finishMock.
async function prepareMock(db) {
  const state = await loadPortalState(db);
  const { pool, outlook, slugOfSchool, factors, admin, season } = state;
  const { fanBoards } = await load("portalSim/fanMock.js");
  const { INTEREST_DOC, interestOfDoc } = await load("portalSim/interest.js");
  const [fanRuns, interestSnap] = await Promise.all([fanSignings(db, season), db.collection(INTEREST_DOC[0]).doc(INTEREST_DOC[1]).get()]);
  const ids = state.byId;
  pool.players.forEach((p) => {
    const o = outlook(p.id);
    p.live = o?.st === "u" || o?.st === "c";
    p.realTo = o?.st === "c" ? slugOfSchool(o.to) || null : null;
  });
  return { state, fanRuns, job: { data: { pool, factors, tiers: admin.tiers || {}, config: admin.config || {}, interest: interestOfDoc(interestSnap.data()) }, fans: fanBoards(fanRuns, (id) => outlook(id)?.st === "u" && ids.has(id)) } };
}

// applyMoves' word on a player, from the real portal.
const moveFor = ({ outlook, slugOfSchool }) => (id) => { const o = outlook(id); return o ? { st: o.st, to: o.to ? slugOfSchool(o.to) : "", toName: o.to || "", ms: o.ms || Date.now() } : null; };
// Every real commitment, newest first.
const realSignings = ({ pool, outlook, slugOfSchool, bySlug, wd }) => pool.players.flatMap((p) => {
  const o = outlook(p.id);
  if (o?.st !== "c" || !o.to || slugOfSchool(o.to) === p.team) return [];
  return [{ id: p.id, n: p.name, pos: p.pos, sub: p.sub || undefined, from: p.team, fn: bySlug[p.team]?.fcs ? bySlug[p.team].school : undefined, s: p.stars, slug: (p.wdId && wd.get(p.wdId)?.Slug) || undefined, wd: p.wdId || undefined, to: slugOfSchool(o.to), toName: o.to, ms: o.ms || 0 }];
}).sort((a, b) => b.ms - a.ms).slice(0, SIGNED_KEPT);
// Between builds (every portal sync): whoever has committed or withdrawn
// comes off the published mock at once. → the mock as it now stands.
async function settleMock(db, state, { dry = false } = {}) {
  const { packMock, unpackMock, applyMoves, MOCK_DOC } = await load("portalSim/mockDoc.js");
  const ref = db.collection("compSnapshots").doc(MOCK_DOC);
  const mock = unpackMock((await ref.get()).data());
  if (!mock || mock.season !== state.season) return null;
  let next = applyMoves(mock, moveFor(state), { gone: true });
  const signed = realSignings(state);
  if (signed.map((x) => x.id + x.to).join() !== (mock.signed || []).map((x) => x.id + x.to).join()) next = { ...next, signed };
  if (next !== mock && !dry) await ref.set(packMock(next));
  return next;
}

async function finishMock(db, { state, fanRuns, job }, runs, { dry = false, release = false } = {}) {
  const { pool, byId, bySlug, outlook, season, wd } = state;
  const { tally, mixVotes, assignMock } = await load("portalSim/fanMock.js");
  const { packMock, unpackMock, applyMoves, MOCK_DOC } = await load("portalSim/mockDoc.js");
  const { initFrenzy } = await load("portalSim/portalFrenzy.js");
  const { editionDate, mockWeekDoc } = await load("portalSim/mockWeek.js");
  const ref = db.collection("compSnapshots").doc(MOCK_DOC);
  const old = unpackMock((await ref.get()).data());
  const prev = old?.season === season ? old : null;
  const at = Date.now();
  // This Monday's edition, if it isn't out yet. (release: now, whatever the day.)
  const last = prev?.release || null;
  const date = editionDate(season, at) || (release ? new Date(at).toLocaleDateString("en-CA", { timeZone: "America/New_York" }) : null);
  const due = !!date && (release || !last || last.date < date);
  const edition = due ? { n: last?.date === date ? last.n : (last?.n || 0) + 1, date, at, prevAt: last?.date === date ? last.prevAt : last?.at || null } : last;
  const hold = !!last && !due;
  const open = pool.players.filter((p) => outlook(p.id)?.st === "u");
  const { odds: played, size, n } = tally(runs, (id) => byId.get(id).pos);
  const signed = Object.fromEntries(Object.entries(fanRuns.signed).map(([slug, t]) => [slug, Object.fromEntries(Object.entries(t).filter(([id]) => byId.get(id)?.team !== slug))]));
  const odds = mixVotes(played, { ...fanRuns, signed });
  const start = initFrenzy(job.data, { seed: 1, fans: job.fans });
  const budgets = Object.fromEntries(Object.values(start.teams).map((t) => [t.slug, t.budget]));
  const wasOf = new Map((prev?.players || []).map((p) => [String(p.id), p]));
  const picks = assignMock({
    players: open.map((p) => ({ id: p.id, pos: p.pos, stars: p.stars || 2 })), odds, size, budgets, hold,
    before: Object.fromEntries([...wasOf].filter(([, p]) => p.to).map(([id, p]) => [id, p.to])),
  });
  const wanted = {};
  Object.values(fanRuns.signed).forEach((t) => Object.entries(t).forEach(([id, e]) => { wanted[id] = (wanted[id] || 0) + e.n; }));
  const row = (p) => ({
    id: p.id, n: p.name, pos: p.pos, sub: p.sub || undefined, from: p.team, s: p.stars, e: p.elig ?? undefined, ht: p.ht || undefined, wt: p.wt || undefined,
    slug: (p.wdId && wd.get(p.wdId)?.Slug) || undefined, wd: p.wdId || undefined, sims: wanted[p.id] || undefined,
    fn: bySlug[p.team]?.fcs ? bySlug[p.team].school : undefined, // (an FCS school has no page to name it)
  });
  const players = open.map((p) => {
    const was = wasOf.get(String(p.id));
    const k = picks[p.id];
    const flipped = was?.to && k && was.to !== k.to;
    return {
      ...row(p), ...(k || {}), ed: last && was ? was.ed || 1 : last ? last.n + 1 : 1, odds: (odds[p.id] || []).slice(0, 3).map(([slug, x]) => [slug, Math.round(x)]).filter((x) => x[1] >= 1),
      ...(flipped ? { was: was.to, flip: at } : was?.flip && at - was.flip < 3 * 86400000 && was.to === k?.to ? { was: was.was, flip: was.flip } : {}),
    };
  }).sort((a, b) => b.s - a.s || (b.sims || 0) - (a.sims || 0) || a.n.localeCompare(b.n));
  // Committed since he had a pick: right or wrong, for good.
  const done = prev ? applyMoves(prev, moveFor(state), { gone: true }).done : [];
  const popular = {};
  players.filter((p) => p.sims).sort((a, b) => b.sims - a.sims).forEach((p) => { const l = (popular[p.pos] = popular[p.pos] || []); if (l.length < POPULAR) l.push(p.id); });
  const flips = players.filter((p) => p.flip === at).map((p) => ({ id: p.id, n: p.n, pos: p.pos, from: p.was, to: p.to, ms: at }));
  const editions = [...new Set([...(due ? [date] : []), ...(prev?.editions || [])])];
  const doc = JSON.parse(JSON.stringify({
    season, at, release: edition || undefined, editions, signed: realSignings(state), sims: n, fanRuns: Object.values(fanRuns.runs).reduce((a, b) => a + b, 0), runs: fanRuns.runs, players, done, popular,
    flips: [...flips, ...(prev?.flips || [])].slice(0, FLIPS_KEPT),
  }));
  const packed = packMock(doc);
  if (packed.data.length > 1000000) throw new Error(`The mock is too big for one doc (${Math.round(packed.data.length / 1024)} KB).`);
  if (!dry) await ref.set(packed);
  if (!dry && due) await db.collection("compSnapshots").doc(mockWeekDoc(date)).set(packed);
  return { doc, edition: due ? `#${edition.n} ${date}` : hold ? `holding #${last.n}` : "before the first", kb: Math.round(packed.data.length / 1024), players: players.length, picked: players.filter((p) => p.to).length, flips: flips.length, done: done.length };
}

module.exports = { prepareMock, finishMock, settleMock };
