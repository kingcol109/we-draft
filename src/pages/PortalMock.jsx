// src/pages/PortalMock.jsx
//
// The mock portal (user, 2027-01-02): every school run by its own fans, and
// one school a player. utils/portalSim/fanMock.js has how; the data is one
// doc (utils/portalMock.js). A new edition every Monday: picks hold until the
// next, while new entrants and real commitments keep coming in.
//
//   /portal/mock             this week's edition (utils/portalSim/mockWeek.js
//                            storyOf puts what matters first), everyone, or
//                            by team
//   /portal/mock/week/{date} a past Monday's, as it was
//   /portal/mock/{position}  one position (its own page for search)
//   /portal/mock/{team}      a school's mock class, and where its own go
//
// Percentages are how often he lands at a school, half from the runs and
// half from the fans' votes — never a promise, and never money (the sim's
// prices aren't real ones). When a player commits for real he leaves the
// board and is marked against the pick he had.
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import LoadingSpinner from "../components/LoadingSpinner";
import TransferStars from "../components/TransferStars";
import PortalShell, { usePortalRail } from "../components/portal/PortalShell";
import PortalDirectory from "../components/portal/PortalDirectory";
import { BLUE, BODY, CARD, FanHead, GOLD, GREY, HEAD, Headshot, INK, OddsRow, PlayerName, SchoolLogo, Tag, ago, colorOf, schoolName } from "../components/portal/FanBits";
import { MOCK_PATH, THIN_RUNS, fetchMockWeek, fetchPortalMock } from "../utils/portalMock";
import { storyOf } from "../utils/portalSim/mockWeek";
import { HERO_H } from "../utils/portalWindow";
import { joinNames } from "../utils/portalCommits";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { activePortalSeason } from "../utils/eligibility";

const SEASON = activePortalSeason();
const SITE = "https://we-draft.com";
const NAVY = "#070d18";
const GREEN = "#2e7d32";
const POSITIONS = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB"];
const SPELLED = { QB: "Quarterback", RB: "Running Back", WR: "Wide Receiver", TE: "Tight End", OL: "Offensive Lineman", EDGE: "Edge Rusher", DL: "Defensive Lineman", LB: "Linebacker", DB: "Defensive Back" };
const pluralOf = (pos) => (/man$/.test(SPELLED[pos]) ? SPELLED[pos].replace(/man$/, "men") : `${SPELLED[pos]}s`);
const PAGE = 50;
const dayText = (date, o = { month: "long", day: "numeric" }) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...o });
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function useIsMobile() {
  const [m, setM] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  useEffect(() => { const f = () => setM(window.innerWidth < 768); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return m;
}
const more = { display: "block", width: "100%", minHeight: 46, marginTop: 10, borderRadius: 10, border: `2px solid ${BLUE}`, background: "#fff", color: BLUE, fontFamily: BODY, fontSize: 15, fontWeight: 900, cursor: "pointer" };

// One player: where he's from, where he lands, and who else is in it.
// side: "from" leaves out his new school (a team's own page), "to" his old.
function MockRow({ p, teams, isMobile, first, side = "", since = Infinity, isNew }) {
  const from = schoolName(teams, p.from, p.fn);
  const to = p.to ? schoolName(teams, p.to) : "";
  const others = (p.odds || []).filter(([slug]) => slug !== p.to).slice(0, 2);
  const c = colorOf(teams?.[p.to]?.Color1, "#c3cad4");
  const tags = (
    <>
      {p.toss && p.to ? <Tag color="#7a4b00" bg="#fff0d1" title="The top two schools are within a few points">Toss-up</Tag> : null}
      {isNew?.(p) ? <Tag color="#fff" bg={GREEN}>New</Tag> : null}
      {p.flip && p.flip >= since ? <Tag color={BLUE} bg="#e8f1ff">New pick, was {schoolName(teams, p.was)}</Tag> : null}
      {p.full ? <Tag title="That school lands him more often, but its mock class is full">{schoolName(teams, p.full)} is full</Tag> : null}
    </>
  );
  const pick = p.to ? (
    <Link to={`${MOCK_PATH}/${p.to}`} style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, textDecoration: "none", color: INK }}>
      <SchoolLogo brand={teams?.[p.to]} name={to} size={isMobile ? 34 : 42} />
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontFamily: HEAD, fontSize: isMobile ? 15 : 17, fontWeight: 900, lineHeight: 1.1 }}>{to}</span>
        <span style={{ display: "block", marginTop: 2, fontFamily: BODY, fontSize: 13, fontWeight: 800, color: GREY, fontVariantNumeric: "tabular-nums" }}>{p.pct}%</span>
      </span>
    </Link>
  ) : <span style={{ fontFamily: BODY, fontSize: 14, fontWeight: 800, color: GREY }}>No pick yet</span>;
  const who = (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "3px 8px" }}>
        <PlayerName p={p} style={{ fontFamily: HEAD, fontSize: isMobile ? 16 : 18, fontWeight: 900, lineHeight: 1.15, color: BLUE }} />
        {p.s ? <TransferStars stars={p.s} size="sm" /> : null}
      </div>
      <div style={{ marginTop: 3, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 6px", fontFamily: BODY, fontSize: 13, fontWeight: 700, color: GREY }}>
        {side !== "to" && <SchoolLogo brand={teams?.[p.from]} name={from} size={18} />}
        <span>{p.sub || p.pos}{side !== "to" ? `, ${from}` : ""}{p.e > 0 ? `, ${p.e} yr${p.e === 1 ? "" : "s"} left` : ""}</span>
      </div>
    </div>
  );
  const rest = others.length > 0 && <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "2px 8px" }}><span style={{ fontFamily: BODY, fontSize: 12, fontWeight: 700, color: GREY }}>Also in it</span><OddsRow odds={others} teams={teams} size={20} /></span>;
  if (isMobile) {
    return (
      <li style={{ padding: "12px 12px", borderTop: first ? "none" : "1px solid #e6ebf2", borderLeft: `5px solid ${c}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Headshot p={p} brand={teams?.[p.from]} size={46} />
          {who}
        </div>
        <div style={{ marginTop: 9, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 16px", paddingLeft: 56 }}>
          {side !== "from" && pick}
          {side === "from" ? <OddsRow odds={p.odds} teams={teams} here={p.to} /> : rest}
          {tags}
        </div>
      </li>
    );
  }
  return (
    <li style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 18px", borderTop: first ? "none" : "1px solid #e6ebf2", borderLeft: `6px solid ${c}` }}>
      <Headshot p={p} brand={teams?.[p.from]} size={54} />
      {who}
      {side !== "from" && <div style={{ width: 220, flexShrink: 0 }}>{pick}</div>}
      <div style={{ width: side === "from" ? 300 : 210, flexShrink: 0, display: "flex", flexWrap: "wrap", gap: 6 }}>{side === "from" ? <OddsRow odds={p.odds} teams={teams} here={p.to} /> : rest}{tags}</div>
    </li>
  );
}

function List({ rows, teams, isMobile, side, since, isNew, page = PAGE }) {
  const [n, setN] = useState(page);
  useEffect(() => setN(page), [rows, page]);
  return (
    <>
      <ol style={{ ...CARD, listStyle: "none", margin: 0, padding: 0, overflow: "hidden" }}>
        {rows.slice(0, n).map((p, i) => <MockRow key={p.id} p={p} teams={teams} isMobile={isMobile} first={!i} side={side} since={since} isNew={isNew} />)}
      </ol>
      {rows.length > n && <button type="button" onClick={() => setN((x) => x + PAGE * 2)} style={more}>Show more ({(rows.length - n).toLocaleString("en-US")} left)</button>}
    </>
  );
}

// Real signings: who, where, and what the mock had.
function Signed({ rows, done, teams, isMobile, page = 8 }) {
  const [all, setAll] = useState(false);
  const had = new Map(done.map((d) => [String(d.id), d]));
  return (
    <>
      <ol style={{ ...CARD, listStyle: "none", margin: 0, padding: 0, overflow: "hidden" }}>
        {(all ? rows : rows.slice(0, page)).map((p, i) => {
          const d = had.get(String(p.id));
          const to = schoolName(teams, p.to, p.toName);
          return (
            <li key={p.id} style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 14, padding: isMobile ? "12px 12px" : "12px 18px", borderTop: i ? "1px solid #e6ebf2" : "none", borderLeft: `6px solid ${colorOf(teams?.[p.to]?.Color1, "#c3cad4")}`, fontFamily: BODY }}>
              <Headshot p={p} brand={teams?.[p.from]} size={isMobile ? 46 : 54} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "3px 8px" }}><PlayerName p={p} style={{ fontFamily: HEAD, fontSize: isMobile ? 16 : 18, fontWeight: 900, lineHeight: 1.15, color: BLUE }} />{p.s ? <TransferStars stars={p.s} size="sm" /> : null}</span>
                <span style={{ display: "block", marginTop: 3, fontSize: 13, fontWeight: 700, color: GREY }}>{p.sub || p.pos}, {schoolName(teams, p.from, p.fn)} to {to}</span>
                {d && <span style={{ display: "block", marginTop: 3, fontSize: 13, fontWeight: 900, color: d.hit ? GREEN : GREY }}>{d.hit ? "✓ The mock had it" : `The mock had ${schoolName(teams, d.pick)}`}</span>}
              </span>
              <SchoolLogo brand={teams?.[p.to]} name={to} size={isMobile ? 40 : 50} />
            </li>
          );
        })}
      </ol>
      {!all && rows.length > page && <button type="button" onClick={() => setAll(true)} style={more}>Show all {rows.length}</button>}
    </>
  );
}

// This week's edition, what matters most first (storyOf's order).
const SECTIONS = {
  signed: (n) => ["Signed for Real", `${n} ${n === 1 ? "player has" : "players have"} picked a school. They're locked in, and those schools have less left to spend.`],
  fresh: (n) => ["New to the Mock", `${n} ${n === 1 ? "player" : "players"} we hadn't placed before.`],
  moved: (n) => ["Picks That Changed", `${n} ${n === 1 ? "player has" : "players have"} a new school since last week.`],
};
function Week({ mock, teams, isMobile, since, onAll }) {
  const story = useMemo(() => storyOf(mock), [mock]);
  return (
    <>
      <section>
        <FanHead isMobile={isMobile}>The Top Signings</FanHead>
        <List rows={story.top} teams={teams} isMobile={isMobile} since={since} isNew={story.isNew} />
      </section>
      {story.sections.map(({ key, rows, total }) => {
        const [title, sub] = SECTIONS[key](total);
        return (
          <section key={key} style={{ marginTop: 28 }}>
            <FanHead isMobile={isMobile} sub={sub}>{title}</FanHead>
            {key === "signed" ? <Signed rows={rows} done={mock.done || []} teams={teams} isMobile={isMobile} /> : <List rows={rows} teams={teams} isMobile={isMobile} since={since} page={8} />}
          </section>
        );
      })}
      {POSITIONS.map((pos) => {
        const shown = new Set([...story.top, ...story.sections.flatMap((x) => x.rows)].map((p) => p.id));
        const rows = mock.players.filter((p) => p.pos === pos && p.to && !shown.has(p.id)).slice(0, 5);
        return rows.length > 0 && (
          <section key={pos} style={{ marginTop: 28 }}>
            <FanHead isMobile={isMobile}>More {pluralOf(pos)}</FanHead>
            <List rows={rows} teams={teams} isMobile={isMobile} since={since} />
            <Link to={`${MOCK_PATH}/${pos.toLowerCase()}`} style={{ display: "block", padding: "13px 4px 0", fontFamily: BODY, fontSize: 15, fontWeight: 900, color: BLUE, textDecoration: "none" }}>Every {SPELLED[pos].toLowerCase()} →</Link>
          </section>
        );
      })}
      <button type="button" onClick={onAll} style={{ ...more, marginTop: 24 }}>See all {mock.players.length.toLocaleString("en-US")} players</button>
    </>
  );
}

// Every school's mock class, best first: stars squared, as the sim ranks.
const classesOf = (players) => {
  const by = {};
  players.forEach((p) => { if (p.to) (by[p.to] = by[p.to] || []).push(p); });
  return Object.entries(by).map(([slug, list]) => ({ slug, list, score: list.reduce((n, p) => n + p.s ** 2, 0) })).sort((a, b) => b.score - a.score || b.list.length - a.list.length);
};
function Teams({ classes, teams, isMobile }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ol style={{ ...CARD, listStyle: "none", margin: 0, padding: 0, overflow: "hidden" }}>
        {(all ? classes : classes.slice(0, 25)).map((c, i) => (
          <li key={c.slug} style={{ borderTop: i ? "1px solid #e6ebf2" : "none", borderLeft: `6px solid ${colorOf(teams?.[c.slug]?.Color1)}` }}>
            <Link to={`${MOCK_PATH}/${c.slug}`} style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 16, padding: isMobile ? "12px 12px" : "12px 18px", textDecoration: "none", color: INK }}>
              <span style={{ width: 28, textAlign: "center", fontFamily: HEAD, fontSize: isMobile ? 16 : 20, fontWeight: 900, color: GREY }}>{i + 1}</span>
              <SchoolLogo brand={teams?.[c.slug]} name={schoolName(teams, c.slug)} size={isMobile ? 38 : 46} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontFamily: HEAD, fontSize: isMobile ? 16 : 19, fontWeight: 900, lineHeight: 1.1 }}>{schoolName(teams, c.slug)}</span>
                <span style={{ display: "block", marginTop: 4, fontFamily: BODY, fontSize: 13, fontWeight: 700, lineHeight: 1.4, color: GREY }}>{c.list.slice(0, 3).map((p) => `${p.n} (${p.pos})`).join(", ")}</span>
              </span>
              <span style={{ flexShrink: 0, textAlign: "right", fontFamily: BODY, fontSize: 13, fontWeight: 800, color: GREY }}><b style={{ display: "block", fontFamily: HEAD, fontSize: isMobile ? 18 : 22, color: INK }}>{c.list.length}</b>signed</span>
            </Link>
          </li>
        ))}
      </ol>
      {!all && classes.length > 25 && <button type="button" onClick={() => setAll(true)} style={more}>Show all {classes.length} teams</button>}
    </>
  );
}

// How it's done so far, once anyone it had a pick for has committed.
function Record({ done, teams, isMobile }) {
  const [all, setAll] = useState(false);
  if (!done.length) return null;
  const hits = done.filter((d) => d.hit).length;
  const close = done.filter((d) => !d.hit && (d.odds || []).some(([slug]) => slug === d.to)).length;
  return (
    <section style={{ marginTop: 28 }}>
      <FanHead isMobile={isMobile} sub={`Right on ${hits} of ${done.length}${close ? `, with ${close} more going to a school in his top three` : ""}.`}>How the Mock Has Done</FanHead>
      <ol style={{ ...CARD, listStyle: "none", margin: 0, padding: 0, overflow: "hidden" }}>
        {(all ? done : done.slice(0, 8)).map((d, i) => (
          <li key={d.id} style={{ display: "flex", alignItems: "center", gap: isMobile ? 9 : 14, padding: isMobile ? "11px 12px" : "11px 18px", borderTop: i ? "1px solid #e6ebf2" : "none", borderLeft: `6px solid ${d.hit ? GREEN : "#c3cad4"}`, fontFamily: BODY }}>
            <SchoolLogo brand={teams?.[d.to]} name={schoolName(teams, d.to, d.toName)} size={isMobile ? 32 : 38} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <PlayerName p={d} style={{ fontFamily: HEAD, fontSize: isMobile ? 15 : 17, fontWeight: 900, color: BLUE }} />
              <span style={{ display: "block", marginTop: 2, fontSize: 13, fontWeight: 700, color: GREY }}>{d.sub || d.pos}. Committed to {schoolName(teams, d.to, d.toName)}{d.hit ? "" : `, mock had ${schoolName(teams, d.pick)}`}</span>
            </span>
            <span style={{ fontSize: 14, fontWeight: 900, color: d.hit ? GREEN : GREY }}>{d.hit ? "✓ Right" : "Missed"}</span>
          </li>
        ))}
      </ol>
      {!all && done.length > 8 && <button type="button" onClick={() => setAll(true)} style={more}>Show all {done.length}</button>}
    </section>
  );
}

const CONTROL = { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 44, boxSizing: "border-box", padding: "0 14px", borderRadius: 10, fontFamily: BODY, fontSize: 14, fontWeight: 900, textDecoration: "none", whiteSpace: "nowrap", flexShrink: 0, cursor: "pointer" };
const pill = (on, c = NAVY) => ({ ...CONTROL, border: `1px solid ${on ? c : "#d5dbe4"}`, background: on ? c : "#fff", color: on ? "#fff" : INK });

export default function PortalMock() {
  const { key = "", date = "" } = useParams();
  const isMobile = useIsMobile();
  const rail = usePortalRail(isMobile);
  const [mock, setMock] = useState(undefined);
  const [teams, setTeams] = useState(null);
  const [view, setView] = useState("week");
  const [q, setQ] = useState("");
  useEffect(() => {
    let live = true;
    setMock(undefined);
    (date ? fetchMockWeek(date) : fetchPortalMock()).then((m) => { if (live) setMock(m); }).catch((e) => { console.error("Mock portal load error:", e); if (live) setMock(null); });
    getSiteSnapshot("_cfbTeams").then((s) => { if (live) setTeams(s?.teams || {}); }).catch(() => { if (live) setTeams({}); });
    return () => { live = false; };
  }, [date]);
  const ready = mock !== undefined && !!teams;
  useEffect(() => { setQ(""); setView("week"); }, [key, date]);
  useEffect(() => {
    window.prerenderReady = false;
    const t = setTimeout(() => { window.prerenderReady = true; }, 8000);
    return () => clearTimeout(t);
  }, [key]);
  useEffect(() => {
    if (!ready) return undefined;
    const f = requestAnimationFrame(() => { window.prerenderReady = true; });
    return () => cancelAnimationFrame(f);
  }, [ready, key]);

  const pos = POSITIONS.includes(key.toUpperCase()) ? key.toUpperCase() : "";
  const slug = key && !pos ? key.toLowerCase() : "";
  const team = slug ? teams?.[slug] : null;
  const T = slug ? schoolName(teams, slug) : "";
  const players = useMemo(() => mock?.players || [], [mock]);
  const counts = useMemo(() => players.reduce((c, p) => ({ ...c, [p.pos]: (c[p.pos] || 0) + 1 }), {}), [players]);
  const classes = useMemo(() => classesOf(players), [players]);
  const listed = useMemo(() => {
    const t = norm(q).trim();
    return players.filter((p) => (!pos || p.pos === pos) && (!t || norm(`${p.n} ${schoolName(teams, p.from, p.fn)} ${p.to ? schoolName(teams, p.to) : ""}`).includes(t)));
  }, [players, pos, q, teams]);
  const landed = useMemo(() => (slug ? players.filter((p) => p.to === slug) : []), [players, slug]);
  const leaving = useMemo(() => (slug ? players.filter((p) => p.from === slug) : []), [players, slug]);

  if (slug && teams && Object.keys(teams).length && !team) return <Navigate to={MOCK_PATH} replace />;

  const edition = mock?.release || null;
  const since = edition?.n > 1 ? edition.at : Infinity; // a pick changed for this edition
  const url = `${SITE}${MOCK_PATH}${date ? `/week/${date}` : key ? `/${key.toLowerCase()}` : ""}`;
  const topNames = (rows) => joinNames(rows.slice(0, 3).map((p) => `${p.n}${p.to && !slug ? ` to ${schoolName(teams, p.to)}` : ""}`));
  const title = slug ? `${T} Transfer Portal Predictions ${SEASON}: Mock Portal Class | We-Draft.com`
    : pos ? `${pos} Transfer Portal Predictions ${SEASON}: Where Every ${SPELLED[pos]} Lands | We-Draft.com`
      : date ? `${SEASON} Mock Transfer Portal: ${/^\d{4}-\d\d-\d\d$/.test(date) ? dayText(date) : ""} Edition | We-Draft.com`
        : `${SEASON} Transfer Portal Predictions: Mock Portal for Every Player | We-Draft.com`;
  const lead = ready ? topNames((slug ? landed : pos ? players.filter((p) => p.pos === pos) : players).filter((p) => p.to)) : "";
  const description = slug ? `Who ${T} lands in the ${SEASON} mock transfer portal${lead ? `: ${lead}` : ""}. Every school is run by its own fans, with odds for each player and where ${T}'s own transfers go.`
    : `Where ${pos ? `every ${SPELLED[pos].toLowerCase()}` : "every player"} in the ${SEASON} transfer portal lands, with each school run by its own fans${lead ? `: ${lead}` : ""}. Odds, toss-ups and how the picks have done.`;
  const ldRows = (slug ? landed : pos ? listed : players).filter((p) => p.to).slice(0, 25);
  const ld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": `${url}#webpage`, url, name: title.replace(/ \| We-Draft\.com$/, ""), description, inLanguage: "en-US", isPartOf: { "@type": "WebSite", "@id": `${SITE}/#website`, url: `${SITE}/`, name: "We-Draft.com" }, ...(mock?.at ? { dateModified: new Date(mock.at).toISOString() } : {}) },
    ...(ldRows.length ? [{ "@type": "ItemList", name: title.split(" | ")[0], numberOfItems: ldRows.length, itemListElement: ldRows.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.n, description: `${p.pos}, ${schoolName(teams, p.from, p.fn)} to ${schoolName(teams, p.to)}` })) }] : []),
    { "@type": "BreadcrumbList", itemListElement: [["Home", "/"], ["Transfer Portal", "/portal"], ["Mock Portal", MOCK_PATH], ...(key ? [[slug ? T : pos, `${MOCK_PATH}/${key.toLowerCase()}`]] : [])].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${SITE}${path}` })) },
  ] };

  const c1 = colorOf(team?.Color1, NAVY);
  const c2 = colorOf(team?.Color2, GOLD);
  const runs = mock?.runs?.[slug] || 0;
  const hero = (
    <header style={{ position: "relative", overflow: "hidden", boxSizing: "border-box", minHeight: isMobile ? HERO_H.phone : HERO_H.desktop, display: "flex", alignItems: "center", gap: isMobile ? 12 : 20, borderRadius: 14, color: "#fff", padding: isMobile ? "14px 16px" : "14px 26px", background: `linear-gradient(110deg, rgba(0,0,0,0.15), rgba(0,0,0,0.5)), ${c1}`, borderBottom: `6px solid ${c2}` }}>
      {slug && <SchoolLogo brand={team} name={T} size={isMobile ? 54 : 74} dark />}
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1 style={{ margin: 0, fontFamily: HEAD, fontSize: isMobile ? 24 : 36, fontWeight: 900, lineHeight: 1, letterSpacing: "-0.02em", textTransform: "uppercase" }}>{slug ? `${T} Mock Portal` : pos ? `${pos} Mock Portal` : `${SEASON} Mock Portal`}</h1>
        <div style={{ marginTop: 7, fontFamily: BODY, fontSize: isMobile ? 14 : 16, fontWeight: 700, lineHeight: 1.35 }}>{slug ? `Who ${T} lands, and where its own players go` : "Every school run by its own fans. Every player lands in one place."}</div>
        {mock?.at && <div style={{ marginTop: 5, fontFamily: BODY, fontSize: 13, fontWeight: 700, color: "rgba(255,255,255,0.8)" }}>{edition ? `Week ${edition.n}, ${dayText(edition.date)}` : ""}{date ? "" : `${edition ? ". " : ""}Updated ${ago(mock.at)}`}</div>}
      </div>
    </header>
  );
  const how = (
    <section style={{ ...CARD, marginTop: 28, padding: isMobile ? 16 : "20px 24px", fontFamily: BODY }}>
      <h2 style={{ margin: 0, fontFamily: HEAD, fontSize: isMobile ? 17 : 20, fontWeight: 900, color: INK }}>How the mock works</h2>
      <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 1.65, color: "#3a4352" }}>
        Each school goes after the players its own fans sign in the <Link to="/portalsim" style={{ color: BLUE, fontWeight: 800 }}>Transfer Portal Sim</Link>{mock?.fanRuns ? ` (${mock.fanRuns.toLocaleString("en-US")} runs so far)` : ""}. We run the whole portal {mock?.sims || "hundreds of"} times with every school playing at once. A player&apos;s percentage is how often he lands at a school, blended with how often its fans pick him. Then each player gets one school, and no school signs more than its roster has room for.
      </p>
      <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 1.65, color: "#3a4352" }}>A new mock comes out every Monday. Until the next one the picks stay put. New players get a pick as they enter, and anyone who signs for real is locked in at his new school.</p>
      <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 1.65, color: "#3a4352" }}>Where a school has few fan runs, its picks lean on what its roster needs. Run your team&apos;s portal to change that.</p>
    </section>
  );

  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={url} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={url} />
        <meta property="og:site_name" content="We-Draft.com" />
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content={title} />
        <meta name="twitter:description" content={description} />
        {ready && <script type="application/ld+json">{JSON.stringify(ld)}</script>}
      </Helmet>
      <PortalShell rail={rail} isMobile={isMobile}>
        {hero}
        {slug ? (
          <nav aria-label="Mock portal" style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "12px 0 20px" }}>
            <Link to={MOCK_PATH} style={pill(false)}>← Full mock</Link>
            <Link to={`/portal/${slug}/targets`} style={pill(false)}>{isMobile ? "Targets" : `${T} targets`}</Link>
            <Link to={`/portalsim/${slug}`} style={{ ...CONTROL, background: c1, color: "#fff", border: `1px solid ${c1}` }}>{isMobile ? "Run it yourself" : `Run the ${T} portal`}</Link>
          </nav>
        ) : (
          <nav aria-label="Position" style={{ display: "flex", gap: 6, margin: "12px 0 10px", overflowX: "auto", scrollbarWidth: "none" }}>
            <Link to={MOCK_PATH} aria-current={!pos ? "page" : undefined} style={pill(!pos)}>All</Link>
            {POSITIONS.map((p) => <Link key={p} to={`${MOCK_PATH}/${p.toLowerCase()}`} aria-current={p === pos ? "page" : undefined} style={pill(p === pos)}>{p}{ready && counts[p] ? <span style={{ marginLeft: 6, fontSize: 12, opacity: 0.7 }}>{counts[p]}</span> : null}</Link>)}
          </nav>
        )}
        {!ready ? <LoadingSpinner label="Loading" size={36} minHeight="320px" /> : !mock ? (
          <div style={{ ...CARD, padding: "40px 20px", textAlign: "center", fontFamily: BODY, fontSize: 15, fontWeight: 700, color: GREY }}>The mock portal isn&apos;t ready yet. <Link to="/portal" style={{ color: BLUE }}>See who&apos;s in the portal</Link></div>
        ) : slug ? (
          <>
            <section>
              <FanHead isMobile={isMobile} sub={runs >= THIN_RUNS ? `From ${runs.toLocaleString("en-US")} runs by ${T} fans.` : runs ? `Only ${runs} ${T} run${runs === 1 ? "" : "s"} so far, so these are mostly the sim's picks.` : `No ${T} fans have run the portal yet, so these are the sim's picks.`}>{T} Lands {landed.length}</FanHead>
              {landed.length ? <List rows={landed} teams={teams} isMobile={isMobile} side="from" since={since} /> : <div style={{ ...CARD, padding: "28px 20px", textAlign: "center", fontFamily: BODY, fontWeight: 700, color: GREY }}>Nobody yet.</div>}
            </section>
            {leaving.length > 0 && (
              <section style={{ marginTop: 28 }}>
                <FanHead isMobile={isMobile}>Where {T}&apos;s Players Go</FanHead>
                <List rows={leaving} teams={teams} isMobile={isMobile} side="to" since={since} />
              </section>
            )}
            <Record done={(mock.done || []).filter((d) => d.to === slug || d.from === slug || d.pick === slug)} teams={teams} isMobile={isMobile} />
          </>
        ) : (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "0 0 14px" }}>
              {!pos && (
                <div role="group" aria-label="View" style={{ display: "flex", gap: 6 }}>
                  <button type="button" aria-pressed={view === "week"} onClick={() => setView("week")} style={pill(view === "week", BLUE)}>{edition ? "This week" : "Top"}</button>
                  <button type="button" aria-pressed={view === "players"} onClick={() => setView("players")} style={pill(view === "players", BLUE)}>Everyone</button>
                  <button type="button" aria-pressed={view === "teams"} onClick={() => setView("teams")} style={pill(view === "teams", BLUE)}>By team</button>
                </div>
              )}
              {(pos || view === "players") && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a player or school" aria-label="Find a player or school" style={{ flex: "1 1 200px", minHeight: 44, boxSizing: "border-box", border: "1px solid #c9d3e1", borderRadius: 10, padding: "0 12px", fontFamily: BODY, fontSize: 16, fontWeight: 600, color: INK }} />}
            </div>
            {!pos && view === "week" ? <Week mock={mock} teams={teams} isMobile={isMobile} since={since} onAll={() => { setView("players"); window.scrollTo({ top: 0 }); }} />
              : !pos && view === "teams" ? <Teams classes={classes} teams={teams} isMobile={isMobile} />
              : listed.length ? <List rows={listed} teams={teams} isMobile={isMobile} since={since} />
                : <div style={{ ...CARD, padding: "28px 20px", textAlign: "center", fontFamily: BODY, fontWeight: 700, color: GREY }}>{q ? "No one matches that." : `No ${pluralOf(pos).toLowerCase()} in the portal right now.`}</div>}
            <Record done={(mock.done || []).filter((d) => !pos || d.pos === pos)} teams={teams} isMobile={isMobile} />
          </>
        )}
        {ready && mock && !slug && !pos && (date || (mock.editions || []).length > 1) && (
          <nav aria-label="Every edition" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 28 }}>
            {date ? <Link to={MOCK_PATH} style={pill(false)}>Latest mock</Link> : mock.editions.filter((x) => x !== edition?.date).map((x) => <Link key={x} to={`${MOCK_PATH}/week/${x}`} style={pill(false)}>{dayText(x, { month: "short", day: "numeric" })}</Link>)}
          </nav>
        )}
        {ready && mock && how}
        {ready && <PortalDirectory teams={teams} current={slug} mine={team?.Conference || ""} base={MOCK_PATH} color={BLUE} isMobile={isMobile} title="Every Team's Mock Portal" />}
      </PortalShell>
    </>
  );
}
