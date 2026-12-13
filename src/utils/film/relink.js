// src/utils/film/relink.js
//
// A player tagged on film before he was on We-Draft.com is keyed by his CFBD
// id ("cfbd_<id>"); once he's added and linked (cfbdPlayers/{id}
// .wedraftPlayerId), new tags use "wd_<id>" — and he showed up as two people
// in the Film Manager, his old plays missing from every studio (user,
// 2026-12-13: Zina Umeozulu). These move a play's old tag onto his We-Draft
// key. Pure — shared by utils/film/data.js (on link, and healed on read) and
// scripts/relinkFilmPlayers.mjs.

const filled = (v) => v != null && v !== "" && !(Array.isArray(v) && !v.length);

// Two tags of one man on one play → one. The We-Draft tag wins field by field;
// the old one fills what it's missing; traits are combined.
export function mergeTags(keep, old) {
  if (!keep) return old;
  if (!old) return keep;
  const out = { ...old, ...Object.fromEntries(Object.entries(keep).filter(([, v]) => filled(v))) };
  const traits = [...new Set([...(keep.traits || []), ...(old.traits || [])])];
  if (traits.length) out.traits = traits;
  return out;
}

// A play's { players, playerIds } with fromKey's tag moved to `to` (a person:
// { key, wd, cfbd, name, pos, team }). → null when the play doesn't have fromKey.
export function relinkPlay(play, fromKey, to) {
  const players = { ...(play.players || {}) };
  const old = players[fromKey];
  if (!old && !(play.playerIds || []).includes(fromKey)) return null;
  delete players[fromKey];
  const tag = mergeTags(players[to.key], old || null);
  players[to.key] = { ...tag, key: to.key, wd: to.wd, cfbd: tag?.cfbd || to.cfbd || null, name: tag?.name || to.name || "", pos: tag?.pos || to.pos || "", team: tag?.team || to.team || "" };
  const playerIds = [...new Set((play.playerIds || []).map((k) => (k === fromKey ? to.key : k)).concat(to.key))];
  return { players, playerIds };
}

// The CFBD ids behind a list of plays' old keys.
export const cfbdIdsIn = (plays) => [...new Set(plays.flatMap((p) => Object.keys(p.players || {}).concat(p.playerIds || []))
  .filter((k) => k.startsWith("cfbd_")).map((k) => k.slice(5)))];
