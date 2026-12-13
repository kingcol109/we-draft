// scripts/relinkFilmPlayers.mjs
//
// Film Manager: one man, one key (user, 2026-12-13). Finds every play still
// tagged under a CFBD key ("cfbd_<id>") whose CFBD row is now linked to a
// We-Draft player, and moves the tag onto "wd_<id>" (merged when the play has
// both) — plus the filmGames focus lists and the filmGames/_players index.
// The app does the same on its own now (utils/film/data.js healPlays /
// relinkFilmPerson); this is the backfill, and a check.
//
//   node -r dotenv/config scripts/relinkFilmPlayers.mjs           (report only)
//   node -r dotenv/config scripts/relinkFilmPlayers.mjs --write   (writes prod)

import { createRequire } from "module";
import { FieldValue } from "firebase-admin/firestore";
import { cfbdIdsIn, relinkPlay } from "../src/utils/film/relink.js";

const require = createRequire(import.meta.url);
const { getFirestore } = require("./firebaseAdmin");
const write = process.argv.includes("--write");
const db = getFirestore();

const plays = (await db.collection("filmPlays").get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const ids = cfbdIdsIn(plays);
const wd = {};
for (let i = 0; i < ids.length; i += 300) {
  const snaps = await db.getAll(...ids.slice(i, i + 300).map((id) => db.collection("cfbdPlayers").doc(id)));
  snaps.forEach((s) => { if (s.exists && s.data().wedraftPlayerId) wd[s.id] = s.data().wedraftPlayerId; });
}
console.log(`${plays.length} plays · ${ids.length} CFBD keys · ${Object.keys(wd).length} of them linked to We-Draft players`);

const moves = new Map(); // old key → person
const changed = [];
plays.forEach((p) => {
  let cur = p;
  Object.keys(p.players || {}).concat(p.playerIds || []).filter((k) => k.startsWith("cfbd_") && wd[k.slice(5)]).forEach((k) => {
    const old = cur.players?.[k] || {};
    const to = { key: `wd_${wd[k.slice(5)]}`, wd: wd[k.slice(5)], cfbd: k.slice(5), name: old.name || "", pos: old.pos || "", team: old.team || "" };
    const next = relinkPlay(cur, k, to);
    if (next) { cur = { ...cur, ...next }; if (!moves.has(k)) moves.set(k, to); }
  });
  if (cur !== p) changed.push(cur);
});
const per = {};
changed.forEach((p) => Object.values(p.players).forEach((t) => { if (moves.has(`cfbd_${t.cfbd}`) && t.key === moves.get(`cfbd_${t.cfbd}`).key) per[t.key] = (per[t.key] || 0) + 1; }));
[...moves].forEach(([from, to]) => console.log(`  ${to.name || "?"}: ${from} → ${to.key} (${per[to.key] || 0} plays touched)`));

const index = db.collection("filmGames").doc("_players");
const games = (await db.collection("filmGames").get()).docs.filter((d) => !d.id.startsWith("_"));
const focusFix = games.filter((g) => (g.data().focus || []).some((x) => moves.has(x.key)));
console.log(`${changed.length} plays to update · ${focusFix.length} games' focus lists`);

if (!write) { console.log("Report only — pass --write to save."); process.exit(0); }
for (let i = 0; i < changed.length; i += 400) {
  const b = db.batch();
  changed.slice(i, i + 400).forEach((p) => b.update(db.collection("filmPlays").doc(p.id), { players: p.players, playerIds: p.playerIds, updatedAt: FieldValue.serverTimestamp() }));
  await b.commit();
}
for (const g of focusFix) {
  const seen = new Set();
  const focus = g.data().focus.map((x) => {
    const to = moves.get(x.key);
    return to ? { key: to.key, name: x.name || to.name, pos: x.pos || to.pos, team: x.team || to.team, wd: to.wd, cfbd: to.cfbd } : x;
  }).filter((x) => (seen.has(x.key) ? false : seen.add(x.key)));
  await g.ref.update({ focus });
}
if (moves.size) {
  const players = {};
  const aliases = {};
  const cur = (await index.get()).data()?.players || {};
  [...moves].forEach(([from, to]) => {
    players[from] = FieldValue.delete();
    players[to.key] = { ...(cur[from] || {}), ...(cur[to.key] || {}), key: to.key, wd: to.wd, cfbd: to.cfbd, name: cur[to.key]?.name || cur[from]?.name || to.name };
    aliases[from] = to.key;
  });
  await index.set({ players, aliases }, { merge: true });
}
console.log("Saved.");
process.exit(0);
