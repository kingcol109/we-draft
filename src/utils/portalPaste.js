// src/utils/portalPaste.js
//
// A pasted list of transfers → who they are (user, 2027-01-02: CFBD lags,
// and plenty of smaller players are missing). components/PortalPasteList.jsx.
//
// Any shape of list: one a line, several a line, bullets, stats, positions,
// "Alabama:" over its players, "… has committed to Texas", "A → B". A name
// counts when it's a name on a real roster (the Portal Sim pool); the school
// on his line, or the heading over it, settles two players with one name.
//
//   parsePortalList(text, { players, teams }) → {
//     found    [{ key, line, name, players: [pool players — more than one:
//               the admin picks], st: u | c | w, to (school slug, or "") }]
//     unknown  [{ line, name, pos, from, st, to }] — lines with somebody on them
//               who isn't on a roster we have
//   }
const clean = (s) => ` ${String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/['’`.]/g, "").replace(/[^a-z0-9&]+/g, " ").trim()} `;
const SUFFIX = / (jr|sr|ii|iii|iv|v) (?=$)/;
const nameKey = (s) => clean(s).replace(SUFFIX, " ").trim();
const COMMIT = / (?:(?:has |have )?(?:committed|commits|commit|commited|commiting|committing|signed|signs|signing|transferring|transfers|transferred|heading|headed|going|landed|lands|pledged|pledges|flips|flipped) (?:to|with|at)|arrow) (?:the )?/;
const WITHDREW = / (withdrew|withdraws|withdrawn|withdrawing|returning to|returns to|staying at|stays at|staying|will return) /;
const POS = { qb: "QB", rb: "RB", hb: "RB", fb: "RB", wr: "WR", te: "TE", ot: "OL", og: "OL", oc: "OL", ol: "OL", iol: "OL", lt: "OL", rt: "OL", lg: "OL", rg: "OL", c: "OL", edge: "EDGE", de: "EDGE", olb: "LB", dl: "DL", dt: "DL", nt: "DL", idl: "DL", lb: "LB", ilb: "LB", mlb: "LB", cb: "DB", s: "DB", fs: "DB", ss: "DB", db: "DB", saf: "DB", safety: "DB", nb: "DB", k: "K", pk: "K", p: "P" };
const MASCOT_OK = /^[\s\d•*\-–—#()[\].:,|]*$/;

export function parsePortalList(text, { players, teams }) {
  const byName = new Map();
  let longest = 2;
  players.forEach((p) => {
    const k = nameKey(p.name);
    if (k.split(" ").length < 2) return;
    longest = Math.max(longest, k.split(" ").length);
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(p);
  });
  // Longest first, so "Texas Tech" isn't read as Texas.
  const schools = teams.map((t) => [clean(t.school), t.slug]).sort((a, b) => b[0].length - a[0].length);
  const schoolsIn = (s) => {
    let rest = s;
    const out = [];
    schools.forEach(([k, slug]) => { const at = rest.indexOf(k); if (at >= 0) { out.push([at, slug]); rest = rest.replace(k, ` ${"#".repeat(Math.max(1, k.length - 2))} `); } });
    return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  };
  const found = new Map();
  const unknown = [];
  let under = ""; // the school heading we're under
  String(text || "").split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    if (!line) return;
    const s = clean(line.replace(/→|➡️?|⟶|->|=>|»/g, " arrow "));
    const head = schools.find(([k]) => s.replace(k, "") !== s && MASCOT_OK.test(s.replace(k, "")));
    if (head) { [, under] = head; return; }
    // Everyone on the line, left to right, the longest name first.
    const words = s.trim().split(" ");
    const here = [];
    for (let i = 0; i < words.length; i += 1) {
      for (let n = Math.min(longest, words.length - i); n >= 2; n -= 1) {
        const k = words.slice(i, i + n).join(" ");
        if (byName.has(k)) { here.push({ k, at: i, end: i + n }); i += n - 1; break; }
      }
    }
    const partOf = (i) => ` ${words.slice(here.length > 1 && i > 0 ? here[i].at : 0, here[i + 1] ? here[i + 1].at : words.length).join(" ")} `;
    const read = (part, name) => {
      const c = COMMIT.exec(part);
      const after = c ? part.slice(c.index + c[0].length - 1) : "";
      const to = c ? schoolsIn(after).filter((slug) => after.trim().startsWith(schools.find((x) => x[1] === slug)[0].trim()))[0] || schoolsIn(after)[0] || "" : "";
      const before = schoolsIn((c ? part.slice(0, c.index + 1) : part).replace(name ? ` ${name} ` : "\u0000", " "));
      return { to, before, st: to ? "c" : WITHDREW.test(part) ? "w" : "u" };
    };
    here.forEach((h, i) => {
      const part = partOf(i);
      const r = read(part, h.k);
      const posWord = part.replace(` ${h.k} `, " ").trim().split(" ").find((w) => POS[w]);
      let list = byName.get(h.k);
      const narrow = (fn) => { if (list.length > 1) { const x = list.filter(fn); if (x.length) list = x; } };
      // (His old school can come after the new one: "to Texas from Akron".)
      const named = new Set([...r.before, ...schoolsIn(part).filter((x) => x !== r.to)]);
      narrow((p) => named.has(p.team));
      narrow((p) => p.team === under);
      narrow((p) => p.pos === POS[posWord]);
      const key = list.map((p) => p.id).join("|");
      const was = found.get(key);
      if (!was || (was.st === "u" && r.st !== "u")) found.set(key, { key, line, name: list[0].name, players: list, st: r.st, to: r.to });
    });
    if (here.length) return;
    // Nobody we know: a guess at the name, for adding him by hand.
    const r = read(s, "");
    const bare = line.replace(/^[\s\d•*\-–—#.)]+/, "").replace(/\([^)]*\)/g, " ");
    const caps = bare.split(/[,|:;–—]| - |→|->/)[0].trim().split(/\s+/).filter((w) => !POS[w.toLowerCase().replace(/[^a-z]/g, "")] || w.length > 4);
    const name = [];
    for (const w of caps) { if (/^[A-Z][\p{L}'’.-]*$/u.test(w) && name.length < 4) name.push(w); else if (name.length) break; }
    const schoolOnly = schoolsIn(clean(name.join(" "))).length > 0;
    if (name.length < 2 || schoolOnly) return;
    const posWord = s.trim().split(" ").find((w) => POS[w]);
    unknown.push({ line, name: name.join(" "), pos: POS[posWord] || "", from: r.before[0] || under, st: r.st, to: r.to });
  });
  return { found: [...found.values()], unknown };
}
