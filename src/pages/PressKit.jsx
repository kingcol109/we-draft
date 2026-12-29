// src/pages/PressKit.jsx
//
// Writers' kits (user, 2026-12-26): /press/{team} — everything a team's beat
// writer needs from this week's We-Draft.com mock, to send to writers one by
// one. THE GOAL IS LINKS TO THE CLASS MOCK, not to team pages: every copy
// button and citation points at the class mock, never /mocks/{team}. Which
// version (user, 2026-12-26): this week's dated page (/mocks/2027/
// {YYYY-MM-DD}, ?round=n, #pick-N), because a writer quoting a pick needs a
// link that won't change under the article. The dated pages name /mocks/2027
// as their canonical, so links to them credit the main mock. "How to cite"
// also offers the always-current /mocks/2027.
//
// All of it is from the week the mock was published with: the picks, and Fan
// Pulse — what the team's fans drafted in the Draft Sim the week before
// (compSnapshots/weeklyFanPulse_{weekId}, frozen per week, so a number quoted
// Tuesday still reads the same Thursday). Fan numbers are by team, player and
// round — never "at pick N" (user, 2026-12-21: the order moves week to week).
//
// Laid out as views in the press site's frame (components/press/
// PressShell.jsx, user 2026-12-29). Not for search (noindex, follow). No ads
// (adConfig.js NO_AD_ROUTES). The other press pages: PressHome, PressPlayer,
// PressTrends, PressPortal.
import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useLocation } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import {
  SITE, YEAR, MAIN, mockUrl, pickUrl, fmt, pct, ordinal, shortDay, nick, POS_NAMES, windowOf, weekDate, weekPublished,
  share, captionOf, picksTable, teamPicks, teamQuotes, teamChanges, teamTimeline, loadPressQuotes, playerQuotes, EMBEDS, embedUrl, embedCode,
} from "../utils/pressData";
import { teamHeadlines } from "../utils/pressHeadlines";
import { firstPickImageUrl } from "../components/FirstPickGraphic";
import { BLUE, INK, MUTED, useIsMobile } from "../components/MockDraftKit";
import PressShell, { NFL_SORTED, mockCite, refQuery, useBranding } from "../components/press/PressShell";
import { Block, CopyButton, GraphicTile, LOCAL, Loading, Logo, QuoteList, Stat, Stats, Table, UpdatedBadge, card, chip } from "../components/press/PressParts";
import { usePressWeek } from "./PressHome";

export default function PressKit() {
  const { team: param } = useParams();
  const team = String(param || "").toUpperCase();
  const valid = NFL_TEAM_ABBRS.includes(team);
  const branding = useBranding();
  const state = usePressWeek();
  const picks = useMemo(() => teamPicks(state?.week, team), [state, team]);
  const timeline = useMemo(() => (state?.week && valid ? teamTimeline(state, team) : []), [state, team, valid]);
  const b = branding[team] || {};
  const name = NFL_TEAMS[team];
  const tp = state?.pulse?.teams?.[team];
  const swap = { label: "Switch NFL team", value: valid ? team.toLowerCase() : "", to: (t) => `/press/${t}`, options: <>{!valid && <option value="" disabled>Pick a team…</option>}{NFL_SORTED.map((t) => <option key={t} value={t.toLowerCase()}>{NFL_TEAMS[t]}</option>)}</> };
  if (!valid) return <PressShell page="teams" title="Not found | We-Draft.com" canonical={`${SITE}/press/teams`} swap={swap} head={{ title: "No team at this address" }}>{() => <p><Link to="/press/teams" style={{ color: BLUE, fontWeight: 800 }}>See all 32 teams</Link></p>}</PressShell>;
  const sections = [
    ["overview", "Overview"], ["quotes", "Quotes"], ["picks", `Mock picks${picks.length ? ` (${picks.length})` : ""}`], tp && ["fans", "Fan picks"], timeline.length > 1 && ["weeks", "Week by week"],
    picks.length > 0 && ["graphics", "Graphics"], ["embed", "Embed"],
  ].filter(Boolean);
  return (
    <PressShell key={team} page="teams" team={team} name={name} title={`${name} Draft Data for Writers | We-Draft.com`} canonical={`${SITE}/press/${team.toLowerCase()}`} swap={swap} sections={state?.week ? sections : []}
      updated={<UpdatedBadge at={state?.week?.publishedAt} />} cite={mockCite(state?.week)}
      head={{ title: name, sub: state?.week ? `${YEAR} mock published ${weekPublished(state.week)}, driven by fan picks` : "Driven by fan picks, updated every Tuesday", logo: b.LogoDark || b.Logo1, color: b.Color1 }}>
      {(view, go, toView) => (!state ? <Loading /> : !state.week ? <p style={{ color: MUTED }}>This week&apos;s mock isn&apos;t up yet.</p> : <KitBody {...{ view, toView, team, state, branding, picks, timeline }} />)}
    </PressShell>
  );
}

function KitBody({ view, toView, team, state, branding, picks, timeline }) {
  const isMobile = useIsMobile();
  const { week, pulse } = state;
  const { search } = useLocation();
  const ref = refQuery(search);
  const name = NFL_TEAMS[team];
  const date = weekDate(week);
  const tp = pulse?.teams?.[team] || null;
  const who = (id) => pulse?.players?.[id] || null;
  const quotes = useMemo(() => teamQuotes(state, team), [state, team]);
  const changes = useMemo(() => teamChanges(state, team), [state, team]);
  const table = useMemo(() => picksTable(picks, week), [picks, week]);
  const [facts, setFacts] = useState(undefined); // null: none saved for this week
  useEffect(() => { let live = true; loadPressQuotes(db, state.summary.weekId, team).then((x) => { if (live) setFacts(x); }); return () => { live = false; }; }, [state, team]);
  const [grades, setGrades] = useState(null); // every player's community grade and traits
  useEffect(() => { let live = true; getSiteSnapshot("_grades").then((d) => { if (live) setGrades(d?.rows || null); }, () => {}); return () => { live = false; }; }, []);
  // The week's news, and the rest without what a headline already says.
  const headlines = useMemo(() => (facts === undefined ? [] : teamHeadlines(state, team, facts)), [state, team, facts]);
  const rest = useMemo(() => { const said = new Set(headlines.map(([k]) => k)); return [...changes, ...quotes].filter(([k]) => !said.has(k)); }, [headlines, changes, quotes]);
  const newsBlock = (right) => headlines.length > 0 && <Block title="Headlines" right={right}><QuoteList quotes={headlines} team={team} kindPrefix="headline" note={false} /></Block>;
  // Everyone the kit names, with his quotes: the mock's picks, then the
  // fans' most-drafted who aren't among them.
  const people = useMemo(() => {
    const fromMock = picks.map((p) => ({ id: p.player.id, name: `${p.player.First} ${p.player.Last}`, pos: p.player.Position, school: p.player.School, slug: p.player.Slug, logo: p.player.logo, pick: p }));
    const had = new Set(fromMock.map((x) => x.id));
    const fromFans = (tp?.list || []).filter(([id]) => !had.has(id) && pulse?.players?.[id]).map(([id]) => ({ id, ...pulse.players[id], pick: null }));
    return [...fromMock, ...fromFans].map((x) => ({ ...x, quotes: playerQuotes(state, team, { id: x.id, name: x.name, pos: x.pos, school: x.school, slug: x.slug }, x.pick, facts, grades) }));
  }, [picks, tp, pulse, state, team, facts, grades]);
  // Each player's quotes stay closed until asked for (user, 2026-12-27).
  const [open, setOpen] = useState({});
  const quotesButton = (x) => x.quotes.length > 0 && (
    <button type="button" aria-expanded={!!open[x.id]} aria-label={`${open[x.id] ? "Hide" : "Show"} quotes about ${x.name}`} onClick={() => setOpen((o) => ({ ...o, [x.id]: !o[x.id] }))} style={{ ...chip(!!open[x.id]), padding: "5px 11px", fontSize: 12 }}>{x.quotes.length} {x.quotes.length === 1 ? "quote" : "quotes"} {open[x.id] ? "▴" : "▾"}</button>
  );
  // Which picks have an action-shot graphic too (a placed shot).
  const [shots, setShots] = useState([]);
  const wantShots = view === "graphics";
  useEffect(() => {
    if (!wantShots) return undefined;
    let live = true;
    Promise.all(picks.map((p) => getDoc(doc(db, "playerPhotos", p.player.id))
      .then((s) => ((s.exists() ? s.data().action || [] : []).some((a) => a?.url && a.firstPick) ? p : null)).catch(() => null)))
      .then((x) => { if (live) setShots(x.filter(Boolean)); });
    return () => { live = false; };
  }, [picks, wantShots]);

  const playerLink = (slug, label) => (slug ? <Link to={`/press/player/${slug}${ref}`} style={{ color: INK }}>{label}</Link> : label);
  const person = (x, left, sub, right) => (
    <div key={x.id} style={{ ...card, padding: "8px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {left}
        <div style={{ flex: 1, minWidth: 0, fontWeight: 900, fontSize: 16 }}>{playerLink(x.slug, x.name)} <span style={{ fontSize: 13, fontWeight: 700, color: MUTED }}>{x.pos} · {x.school}</span>{sub && <div style={{ fontSize: 12, fontWeight: 700, color: MUTED }}>{sub}</div>}</div>
        {right}
        {quotesButton(x)}
      </div>
      {open[x.id] && <div style={{ marginTop: 10 }}><QuoteList flat note={false} quotes={x.quotes} team={team} kindPrefix="player" /></div>}
    </div>
  );
  const byId = Object.fromEntries(people.map((x) => [x.id, x]));
  const showAll = (ids) => {
    const every = ids.length > 0 && ids.every((id) => open[id]);
    return <button type="button" aria-expanded={every} onClick={() => setOpen(every ? {} : Object.fromEntries(ids.map((id) => [id, true])))} style={{ ...chip(false), padding: "5px 11px", fontSize: 12 }}>{every ? "Hide all quotes" : "Show all quotes"}</button>;
  };
  const listGap = { display: "flex", flexDirection: "column", gap: 6 };
  const all = (id, label) => <Link to={toView(id)} style={{ color: BLUE, fontWeight: 900, fontSize: 13, textDecoration: "none" }}>{label} ›</Link>;

  if (view === "overview") {
    const first = picks[0];
    const fav = tp?.top && who(tp.top[0]);
    const pos = Object.entries(tp?.pos || {}).filter(([k]) => POS_NAMES[k]).sort((a, b) => b[1] - a[1])[0];
    return (
      <>
        <Stats min={200}>
          <Stat label="First pick in this week's mock" value={first ? `${first.player.First} ${first.player.Last}` : "No picks"} sub={first && `No. ${first.overall} · ${first.player.Position} · ${first.player.School}`} />
          {fav && <Stat label="Fans' most-drafted player" value={fav.name} sub={`In ${share(tp.top[1], tp.sims)} of their mocks · ${fav.pos}`} />}
          {pos && <Stat label="Fans' most-drafted position" value={POS_NAMES[pos[0]].replace(/^./, (c) => c.toUpperCase())} sub={`${pct(pos[1], tp.picks)}% of their picks`} />}
          {tp && <Stat label={`Fan mocks, ${windowOf(pulse)}`} value={fmt(tp.sims)} sub={tp.rank ? `${ordinal(tp.rank)}-most of the 32 teams` : ""} />}
        </Stats>
        {newsBlock(all("quotes", "All quotes"))}
        {facts !== undefined && !headlines.length && rest.length > 0 && <Block title="Ready to quote" right={all("quotes", "All quotes")}><QuoteList quotes={rest.slice(0, 3)} team={team} note={false} /></Block>}
        {picks.length > 0 && (
          <Block title="First three rounds" right={all("picks", `All ${picks.length} picks`)}>
            <div style={listGap}>{picks.filter((p) => p.round <= 3).map((p) => person(byId[p.player.id], <PickNo p={p} />, "", <CopyButton text={pickUrl(p.round, p.overall, date)} label={isMobile ? "Link" : "Copy link"} kind="pick-link" team={team} />))}</div>
          </Block>
        )}
      </>
    );
  }
  if (view === "picks") {
    return (
      <Block title="Picks in this week's mock" note="Each week's picks lean on who fans draft for each team in our Draft Sim."
        right={<span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>{showAll(picks.map((p) => p.player.id))}<CopyButton text={table.plain} html={table.html} label="Copy as a table" kind="picks-table" team={team} /><a href={mockUrl(date)} style={{ fontSize: 13, fontWeight: 900, color: BLUE }}>Full mock ›</a></span>}>
        {week.teamIntros?.[team] && <p style={{ ...card, margin: "0 0 10px", padding: "12px 14px", fontSize: 14, lineHeight: 1.65 }}>{week.teamIntros[team]}</p>}
        <div style={listGap}>
          {picks.map((p) => person(byId[p.player.id], <PickNo p={p} logo />, p.original && p.original !== team ? `Pick from the ${NFL_TEAMS[p.original] || p.original}` : "", <CopyButton text={pickUrl(p.round, p.overall, date)} label={isMobile ? "Link" : "Copy link"} kind="pick-link" team={team} />))}
          {!picks.length && <div style={{ color: MUTED }}>The {nick(team)} have no picks in this week&apos;s mock.</div>}
        </div>
      </Block>
    );
  }
  if (view === "fans" && tp) {
    return (
      <>
        <Stats>
          <Stat label="Mocks fans ran" value={fmt(tp.sims)} sub={windowOf(pulse)} />
          <Stat label="Rank by mocks" value={tp.rank ? `${ordinal(tp.rank)} of 32` : "—"} />
          <Stat label="Picks they made" value={fmt(tp.picks)} />
        </Stats>
        {tp.list?.length > 0 && (
          <Block title={`Who ${nick(team)} fans drafted most`} note={`The share of the Draft Sim mocks fans ran as the ${name}, ${windowOf(pulse)}, that took him.`}>
            <div style={listGap}>{tp.list.filter(([id]) => byId[id]).map(([id, n], i) => person(byId[id], <b style={{ width: 20, color: MUTED }}>{i + 1}</b>, "", <b style={{ fontSize: 16 }}>{share(n, tp.sims)}</b>))}</div>
          </Block>
        )}
        {tp.pos && <PositionMix pos={tp.pos} total={tp.picks} color={branding[team]?.Color1 || BLUE} />}
      </>
    );
  }
  if (view === "weeks") return <Weeks rows={timeline} team={team} isMobile={isMobile} />;
  if (view === "quotes") {
    if (facts === undefined) return <Loading />;
    return (
      <>
        {newsBlock()}
        <Block title={`About the ${nick(team)}`}><QuoteList quotes={rest} team={team} /></Block>
        <Block title="About each player" right={showAll(people.map((x) => x.id))} note="His write-up, our mock, fans' scouting traits, the Draft Sim, his stats when they stand out, and draft history when it's worth a line.">
          <div style={listGap}>{people.map((x) => person(x, <Logo src={x.logo} size={26} />, x.pick ? `No. ${x.pick.overall} in this week's mock` : "One of fans' most-drafted players"))}</div>
        </Block>
      </>
    );
  }
  if (view === "graphics") {
    const graphics = (list, variant) => (
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill, minmax(230px, 1fr))", gap: 14 }}>
        {list.map((p) => <GraphicTile key={`${variant}-${p.slot}`} team={team} cap={captionOf(p, team, week)} url={(small) => firstPickImageUrl(team, YEAR, small, p.overall, state.summary.weekId, p.player.id, variant)} />)}
      </div>
    );
    return (
      <>
        {shots.length > 0 && <Block title="Action-shot graphics">{graphics(shots, "auto")}</Block>}
        <Block title="Headshot graphics" note="Free to use in articles, videos and posts. Keep the We-Draft.com mark on them. Each has a caption and alt text ready to paste.">{graphics(picks, "card")}</Block>
      </>
    );
  }
  return <Embed team={team} />;
}

const PickNo = ({ p, logo }) => (
  <>
    <div style={{ width: 66, flexShrink: 0 }}><div style={{ fontWeight: 900, fontSize: 17, lineHeight: 1.2, whiteSpace: "nowrap" }}>No. {p.overall}</div><div style={{ fontSize: 12, fontWeight: 700, color: MUTED }}>Round {p.round}</div></div>
    {logo && <Logo src={p.player.logo} size={28} />}
  </>
);

// The team in every week's mock so far, newest first (user, 2026-12-27).
function Weeks({ rows, team, isMobile }) {
  const ref = refQuery(useLocation().search);
  const counts = {};
  rows.forEach((r) => { if (r.pick) counts[r.pick.id] = { n: (counts[r.pick.id]?.n || 0) + 1, name: r.pick.name }; });
  const top = Object.values(counts).sort((a, b) => b.n - a.n)[0];
  const person = (p) => (
    <>
      {p.slug ? <Link to={`/press/player/${p.slug}${ref}`} style={{ color: INK, fontWeight: 800 }}>{p.name}</Link> : <b>{p.name}</b>}
      <div style={{ fontSize: 12, color: MUTED }}>{p.pos} · {p.school}</div>
    </>
  );
  const day = (r) => <a href={mockUrl(r.date)} style={{ color: BLUE, fontWeight: 800 }}>{shortDay(r.date)}</a>;
  const plain = [["Week", "Pick", "First pick", "Pos", "School", "Fan favorite", "Share of fan mocks"], ...rows.map((r) => [r.date, r.pick?.o || "", r.pick?.name || "", r.pick?.pos || "", r.pick?.school || "", r.fav?.name || "", r.fav?.share || ""])].map((x) => x.join("\t")).join("\n") + `\n\nSource: We-Draft.com (${MAIN})`;
  return (
    <Block title="Week by week" right={<CopyButton text={plain} label={isMobile ? "Copy" : "Copy for a spreadsheet"} kind="weeks-table" team={team} />}
      note={`The ${nick(team)}' first pick in each of our ${rows.length} weekly ${YEAR} mocks, and who their fans drafted most the week before.${top?.n > 1 && top.n < rows.length ? ` ${top.name} has been the pick most often, in ${top.n} of ${rows.length}.` : ""}${rows.some((r) => !r.fan) ? ` Fan picks have driven the mock since ${shortDay([...rows].reverse().find((r) => r.fan)?.date)}.` : ""}`}>
      <Table cols={[{ k: "week", label: "Week", nowrap: true }, { k: "no", label: "Pick", num: true }, { k: "first", label: "First pick" }, { k: "fav", label: "Fans' most drafted" }, { k: "share", label: "Share of fan mocks", num: true }]}
        rows={rows.map((r) => ({ key: r.date, cells: { week: day(r), no: r.pick?.o ?? "—", first: r.pick ? person(r.pick) : "—", fav: r.fav ? person(r.fav) : <span style={{ color: MUTED }}>Not enough fan mocks</span>, share: r.fav?.share ?? "—" } }))} />
    </Block>
  );
}

// The box for an article: a preview, and its code to copy (api/press-embed.js).
function Embed({ team }) {
  const { search } = useLocation();
  const ref = (new URLSearchParams(search).get("ref") || "").replace(/[^A-Za-z0-9_-]/g, "");
  const [show, setShow] = useState(EMBEDS[0][0]);
  const height = EMBEDS.find(([k]) => k === show)[2];
  const url = embedUrl(team, show, ref);
  return (
    <Block title="Put it in your article">
      <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352", lineHeight: 1.6 }}>Paste this code into your article and the box updates itself every Tuesday. Please keep the credit link under it. If your site doesn&apos;t allow embeds, use a graphic instead.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {EMBEDS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} style={chip(show === k)}>{label}</button>
        ))}
        <CopyButton text={embedCode(team, show, ref)} label="Copy embed code" kind={`embed-${show}`} team={team} />
      </div>
      <iframe key={show} src={LOCAL ? url.replace(SITE, "") : url} title={`${NFL_TEAMS[team]} embed preview`} height={height} loading="lazy" style={{ border: 0, width: "100%", maxWidth: 640, display: "block" }} />
    </Block>
  );
}

function PositionMix({ pos, total, color }) {
  const rows = Object.entries(pos).filter(([k]) => POS_NAMES[k]).sort((a, b) => b[1] - a[1]);
  return (
    <Block title="Their picks by position"><div style={{ background: "#fff", borderRadius: 12, border: "1px solid #dbe2ec", padding: "10px 14px" }}>
      {rows.map(([k, n]) => (
        <div key={k} style={{ display: "flex", alignItems: "center", gap: 10, margin: "4px 0", fontSize: 13 }}>
          <span style={{ width: 40, fontWeight: 900 }}>{k}</span>
          <div style={{ flex: 1, background: "#eef1f5", borderRadius: 6, height: 12, overflow: "hidden" }}>
            <div style={{ width: `${pct(n, total)}%`, height: "100%", background: color }} />
          </div>
          <span style={{ width: 40, textAlign: "right", fontWeight: 800 }}>{pct(n, total)}%</span>
        </div>
      ))}
    </div></Block>
  );
}

