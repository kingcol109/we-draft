// src/utils/portalSim/mockDoc.js
//
// The published mock portal: compSnapshots/_portal_mock, one packed string
// (as fields it would pass Firestore's index limit). Written by
// server/portal/mock.js, read by pages/PortalMock.jsx and Portal News.
//
// { season, at, sims, fanRuns,
//   players: [{ id, n, pos, sub, from (school slug), fn (its name, FCS only),
//              s, e, ht, wt, slug, wd, sims (fan signings),
//              to, pct, odds: [[slug, %]] up to 3, full (the school that leads
//              but has no room), toss, was, flip (ms) }],
//   done: [{ …player, pick, pct, odds, to, toName, ms, hit }]
//   runs: { [slug]: fan runs }, popular: { [pos]: [id] },
//   flips: [{ id, n, pos, from, to, ms }],
//   release, signed, editions: [dates], player.ed — mockWeek.js }
export const MOCK_DOC = "_portal_mock";
export const TOSS_UP = 6; // points between first and second
export const THIN_RUNS = 10; // fewer fan runs than this: the school's picks are mostly the sim's
export const packMock = (d) => ({ season: d.season, data: JSON.stringify(d) });
export const unpackMock = (d) => { try { return d?.data ? JSON.parse(d.data) : null; } catch { return null; } };

// Real moves laid over it: a player who's committed comes off the board and
// is marked against his pick, for good; one who withdrew just comes off.
// moveOf(id, wd) → { st: "u" | "c" | "w", to (slug), toName, ms } or null (no
// word: left as he is; gone: true takes those off too — the server, which
// knows everyone in the portal).
export function applyMoves(mock, moveOf, { gone = false } = {}) {
  let changed = false;
  const done = (mock.done || []).filter((d) => {
    const m = moveOf(String(d.id), d.wd);
    const keep = m ? m.st === "c" : !gone;
    if (!keep) changed = true;
    return keep;
  });
  const has = new Set(done.map((d) => String(d.id)));
  const players = mock.players.filter((p) => {
    const m = moveOf(String(p.id), p.wd);
    if (m ? m.st === "u" : !gone) return true;
    changed = true;
    if (m?.st === "c" && p.to && !has.has(String(p.id))) {
      const { to, was, flip, full, toss, ...row } = p;
      done.push({ ...row, pick: to, to: m.to || "", toName: m.toName || "", ms: m.ms || Date.now(), hit: m.to === to ? 1 : 0 });
    }
    return false;
  });
  return changed ? { ...mock, players, done: done.sort((a, b) => b.ms - a.ms) } : mock;
}
