// src/utils/portalSim/wire.js
//
// The Portal Sim's Wire (user, 2026-12-16: "update the desk to a wire
// function that reports top activity around the country") — replaces the
// analyst desk (desk.js, kept but off) in the same feed (components/
// draftSim/SimFeed.jsx). One voice, the We-Draft Wire, reporting the top
// activity nationally each cycle (a step of the sim: an opening window, a
// portal window, Market Watch) — at most five posts a cycle, lists of five
// (user, 2026-12-16: "wire needs to chill out"). See wirePosts below.
// Every post carries `overall` = the cycle number; usePortalSim queues them
// to land one at a time, then the cycle's ad last. Pure: wirePosts(state,
// events, ctx) → posts in display order (newest first).

export const WIRE = {
  id: "wire", name: "We-Draft Wire", handle: "@WeDraftSite", role: "Portal Wire", verified: true, enabled: true,
  color: "#0055a5", avatar: "/wd-icon.png",
};

const money = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n || 0)}`);
const starsOf = (p) => `${p.stars || 0}★`;

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const MAX_POSTS = 5; // a cycle's posts, at most (user, 2026-12-16: "chill out")
const TOP = 5;       // lines in a list

// ctx: { team (the user's), seq (mutable counter), cycle (mutable, the last
// cycle number used) }.
// At most MAX_POSTS a cycle, in this order of importance — the rest wait for
// nothing, they're just dropped:
//   BREAKING     the cycle's single biggest 5★ move
//   COMMITS      the window's wrap line as its title, the top 5 commitments
//   PORTAL       the top 5 players who entered
//   NFL          the top 5 headed to the draft
//   MY TEAM      the user's own moves, in one post (the My Team tab)
//   SPENDERS     the top 3 schools by NIL
export function wirePosts(state, events, ctx) {
  const school = (slug) => state.teams[slug]?.school || slug;
  const withP = (kind) => events.filter((e) => e.kind === kind).map((e) => ({ e, p: state.players[e.pid] })).filter(({ p }) => p);
  const declared = withP("declared").filter(({ e }) => e.reason !== "exhausted");
  const entered = withP("entered");
  const commits = withP("committed");
  const wrap = events.find((e) => e.kind === "wrap");
  if (!declared.length && !entered.length && !commits.length && !wrap) return [];

  ctx.cycle = (ctx.cycle || 0) + 1;
  const cycle = ctx.cycle;
  const posts = [];
  const add = (tag, text, lines, extra = {}) => posts.push({ tag, text, lines, extra });
  const mine = (e) => e.to === ctx.team || e.team === ctx.team;
  const byValue = (a, b) => (b.p.stars || 0) - (a.p.stars || 0) || (b.e.nil || b.p.ask || 0) - (a.e.nil || a.p.ask || 0);

  // BREAKING: the one biggest 5★ move.
  const fiveC = commits.filter(({ p }) => p.stars >= 5).sort(byValue)[0];
  const fiveE = entered.filter(({ p }) => p.stars >= 5).sort(byValue)[0];
  if (fiveC) add("BREAKING", `${starsOf(fiveC.p)} ${fiveC.p.pos} ${fiveC.p.name} commits to ${school(fiveC.e.to)}`, [`From ${school(fiveC.e.team)} · NIL ${money(fiveC.e.nil)}`], { userInvolved: mine(fiveC.e) });
  else if (fiveE) add("BREAKING", `${starsOf(fiveE.p)} ${fiveE.p.pos} ${fiveE.p.name} enters the portal from ${school(fiveE.e.team)}`, null, { userInvolved: mine(fiveE.e) });

  // COMMITS: the wrap as the title, the top five under it.
  if (wrap || commits.length) {
    const n = wrap ? wrap.n : commits.length;
    const title = wrap?.last
      ? `The portal is closed: ${plural(n, "commitment")} in the final window, ${plural(wrap.u, "player")} unsigned`
      : wrap ? `Portal window ${wrap.w} closes with ${n ? plural(n, "commitment") : "no commitments"} nationwide`
        : `${plural(n, "commitment")} nationwide`;
    add("COMMITS", title, commits.sort(byValue).slice(0, TOP).map(({ e, p }) => `${starsOf(p)} ${p.pos} ${p.name}: ${school(e.team)} → ${school(e.to)} · ${money(e.nil)}`));
  }

  // PORTAL: the top five who went in.
  if (entered.length) add("PORTAL", `${plural(entered.length, "player")} entered the portal`, entered.sort(byValue).slice(0, TOP).map(({ e, p }) => `${starsOf(p)} ${p.pos} ${p.name} (${school(e.team)})`));

  // NFL: the top five headed to the draft.
  const nfl = declared.filter(({ p }) => p.dg != null).sort((a, b) => a.p.dg - b.p.dg).slice(0, TOP);
  if (declared.length) add("NFL", `${plural(declared.length, "player")} declared for the draft`, nfl.map(({ e, p }) => `${p.pos} ${p.name} (${school(e.team)})`));

  // MY TEAM: the user's own moves, one post.
  const myLines = [
    ...commits.filter(({ e }) => e.to === ctx.team).sort(byValue).map(({ p, e }) => `Signed ${starsOf(p)} ${p.pos} ${p.name} · ${money(e.nil)}`),
    ...commits.filter(({ e }) => e.team === ctx.team && e.to !== ctx.team).sort(byValue).map(({ p, e }) => `Lost ${p.pos} ${p.name} to ${school(e.to)}`),
    ...entered.filter(({ e }) => e.team === ctx.team).sort(byValue).map(({ p }) => `${p.pos} ${p.name} entered the portal`),
    ...declared.filter(({ e }) => e.team === ctx.team).map(({ p }) => `${p.pos} ${p.name} declared for the draft`),
  ];
  if (myLines.length) add("MY TEAM", school(ctx.team), myLines.slice(0, TOP).concat(myLines.length > TOP ? [`+${myLines.length - TOP} more`] : []), { userInvolved: true });

  // SPENDERS: the top three schools by NIL this cycle.
  const spend = {};
  commits.forEach(({ e }) => { const x = (spend[e.to] = spend[e.to] || { n: 0, nil: 0 }); x.n += 1; x.nil += e.nil || 0; });
  const spenders = Object.entries(spend).filter(([, x]) => x.n >= 2).sort((a, b) => b[1].nil - a[1].nil).slice(0, 3);
  if (spenders.length) add("BIG SPENDERS", "Who spent the most", spenders.map(([slug, x]) => `${school(slug)}: ${plural(x.n, "commit")} · ${money(x.nil)}`));

  return posts.slice(0, MAX_POSTS).map(({ tag, text, lines, extra }) => {
    ctx.seq = (ctx.seq || 0) + 1;
    return { id: `w${ctx.seq}`, analyst: WIRE, text: `${tag} · ${text}`, lines: lines?.length ? lines : undefined, overall: cycle, ...extra };
  });
}
