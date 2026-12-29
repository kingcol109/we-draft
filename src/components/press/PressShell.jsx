// src/components/press/PressShell.jsx
//
// The frame every /press page sits in (user, 2026-12-29: /press should feel
// like its own website, and "easier to find shit rather than having to
// scroll"): a bar with one search for everything, and a sidebar with the
// press site's pages, then the open page's own parts, which change with the
// page. Each part is a view (?view=), so a writer goes straight to it and
// nothing is stacked below. "How to cite" and "Ask us" are on every page.
// Function over form: plain tables, thin lines, no hero art.
//
// Desktop first (user, 2026-12-26): on a phone the sidebar becomes two rows
// of buttons that scroll sideways. ?ref= (one per writer) stays on every link.
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { fetchNflBranding } from "../../utils/draftProfileData";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../../utils/coachHistory";
import { MAIN, MAIN_SHORT, YEAR, creditOf, weekPublished } from "../../utils/pressData";
import { textOn } from "../../utils/teamColors";
import { BLUE, BODY_FONT, GOLD, INK, MUTED, useIsMobile } from "../MockDraftKit";
import { Ask, Block, CopyButton, LINE, Logo, card } from "./PressParts";

const PAGES = [
  ["home", "Home", "/press"],
  ["teams", "NFL teams", "/press/teams"],
  ["prospects", "Draft prospects", "/press/prospects"],
  ["trends", "Draft trends", "/press/trends"],
  ["college", "College rosters", "/press/portal"],
];
export const NFL_SORTED = [...NFL_TEAM_ABBRS].sort((a, b) => NFL_TEAMS[a].localeCompare(NFL_TEAMS[b]));

// The current link's query with some of it changed (null drops one).
export function withQuery(search, change) {
  const q = new URLSearchParams(search);
  Object.entries(change).forEach(([k, v]) => (v == null || v === "" ? q.delete(k) : q.set(k, v)));
  const s = q.toString();
  return s ? `?${s}` : "";
}
// Only what follows a writer from page to page.
export const refQuery = (search) => withQuery("", { ref: new URLSearchParams(search).get("ref") });

export function useBranding() {
  const [b, setB] = useState({});
  useEffect(() => { let live = true; fetchNflBranding().then((x) => { if (live) setB(x); }, () => {}); return () => { live = false; }; }, []);
  return b;
}

// One box for everything: an NFL team, a college, or any prospect in the
// class. The lists are read once, the first time something's typed.
const SEARCH_POS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];
export function PressSearch({ big = false }) {
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const branding = useBranding();
  const [q, setQ] = useState("");
  const [people, setPeople] = useState(null);
  const [colleges, setColleges] = useState([]);
  const asked = useRef(false);
  useEffect(() => { setQ(""); }, [pathname]);
  useEffect(() => {
    if (!q.trim() || asked.current) return;
    asked.current = true;
    getSiteSnapshot("_cfbTeams").then((d) => setColleges(Object.entries(d?.teams || {}).map(([slug, t]) => ({ slug, ...t }))), () => {});
    Promise.all(SEARCH_POS.map((pos) => getSiteSnapshot(`class_${YEAR}_${pos}`).then((d) => (d?.rows || []).map((r) => ({ ...r, pos }))).catch(() => [])))
      .then((all) => setPeople(all.flat().filter((r) => r.sl)));
  }, [q]);
  const needle = q.trim().toLowerCase();
  const ref = refQuery(search);
  const has = (t) => t.toLowerCase().includes(needle);
  const results = needle.length < 2 ? [] : [
    ...NFL_SORTED.filter((t) => has(`${NFL_TEAMS[t]} ${t}`)).slice(0, 4).map((t) => ({ key: t, to: `/press/${t.toLowerCase()}${ref}`, logo: branding[t]?.Logo1, main: NFL_TEAMS[t], sub: "NFL team" })),
    ...colleges.filter((t) => has(`${t.School} ${t.Mascot || ""}`)).slice(0, 4).map((t) => ({ key: t.slug, to: `/press/portal/${t.slug}${ref}`, logo: t.Logo1, main: t.School, sub: "College roster" })),
    ...(people || []).filter((r) => has(`${r.F} ${r.L} ${r.s}`)).sort((a, b) => (a.cr || 9999) - (b.cr || 9999)).slice(0, 7).map((r) => ({ key: r.i, to: `/press/player/${r.sl}${ref}`, logo: r.lg || r.ld, main: `${r.F} ${r.L}`, sub: `${r.pos} · ${r.s}` })),
  ];
  return (
    <div role="search" style={{ position: "relative", flex: "1 1 260px", minWidth: 0, maxWidth: big ? 720 : 520 }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search an NFL team, a college or a prospect" aria-label="Search an NFL team, a college or a prospect"
        onKeyDown={(e) => { if (e.key === "Enter" && results[0]) navigate(results[0].to); if (e.key === "Escape") setQ(""); }}
        style={{ width: "100%", boxSizing: "border-box", border: `2px solid ${big ? BLUE : "#b9c4d4"}`, borderRadius: 8, padding: big ? "12px 14px" : "9px 12px", fontSize: 16, fontFamily: BODY_FONT, background: "#fff", color: INK }} />
      {needle && (
        <div style={{ ...card, position: "absolute", left: 0, right: 0, top: "calc(100% + 4px)", zIndex: 30, boxShadow: "0 12px 32px rgba(0,0,0,0.18)", overflow: "hidden" }}>
          {results.map((r) => (
            <Link key={r.key} to={r.to} onClick={() => setQ("")} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", textDecoration: "none", color: INK, borderTop: "1px solid #eef1f5" }}>
              <Logo src={r.logo} /><span style={{ flex: 1, fontWeight: 800 }}>{r.main}</span><span style={{ fontSize: 12, fontWeight: 700, color: MUTED }}>{r.sub}</span>
            </Link>
          ))}
          {!results.length && <div style={{ padding: "11px 12px", color: MUTED, fontSize: 14 }}>{needle.length < 2 ? "Keep typing…" : people === null ? "Searching…" : "No team or prospect matches."}</div>}
        </div>
      )}
    </div>
  );
}

// The NFL credit: this week's dated mock, or the one that's always newest.
export const mockCite = (week) => {
  const c = creditOf(week);
  const shown = weekPublished(week);
  return {
    plain: c.plain, html: c.html,
    about: <>Please credit <b>We-Draft.com</b> and link to our mock draft. Links and quotes here go to {shown ? `the ${shown} version` : "this week's version"}, which never changes, so it will still match what you wrote. For a link that always shows the newest mock, use <a href={MAIN} style={{ color: BLUE, fontWeight: 800 }}>{MAIN_SHORT}</a>.</>,
    more: <CopyButton text={MAIN} html={`<a href="${MAIN}">We-Draft.com ${YEAR} NFL mock draft</a>`} label="Copy newest-mock link" kind="latest-link" />,
  };
};

// page: which of PAGES is open. head: { title, sub, logo, color, photo }.
// sections: [[id, label]], the page's parts; the first is where it opens.
// cite: { plain, html, about, more }. updated: the badge. swap: { label,
// value, options (nodes), to(value) } — another team, same part.
// children: (view, go) => the open part. go(view, more query).
export default function PressShell({ page, title, canonical, head, sections = [], cite, updated, swap, team = "", askTeam, name = "", children }) {
  const isMobile = useIsMobile();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const ref = refQuery(search);
  const asked = new URLSearchParams(search).get("view") || "";
  const known = [...sections.map(([id]) => id), "cite", "ask"];
  const view = known.includes(asked) ? asked : sections[0]?.[0] || "";
  const toView = (id, more = {}) => `${pathname}${withQuery(ref, { view: id === sections[0]?.[0] ? null : id, ...more })}`;
  const top = useRef(null);
  const go = (id, more) => navigate(toView(id, more));
  // A new part starts at its top, when the page was scrolled past it.
  const was = useRef(view);
  useEffect(() => {
    if (was.current === view) return;
    was.current = view;
    const y = top.current?.getBoundingClientRect().top;
    if (y < 0) window.scrollTo(0, window.scrollY + y - 90);
  }, [view]);

  const color = head?.color || "#0b2545";
  const ink = textOn(color);
  const item = (on, accent = BLUE) => ({
    display: "block", padding: isMobile ? "8px 12px" : "8px 12px", borderRadius: 7, textDecoration: "none", fontSize: 14, fontWeight: on ? 900 : 700, whiteSpace: "nowrap",
    color: on ? BLUE : INK, background: on ? "#e6effa" : isMobile ? "#fff" : "transparent", boxShadow: on && !isMobile ? `inset 4px 0 0 ${accent}` : "none", ...(isMobile ? { border: `1px solid ${on ? BLUE : LINE}`, flexShrink: 0 } : {}),
  });
  const heading = { fontSize: 12, fontWeight: 900, color: MUTED, padding: "0 12px 5px" };
  const strip = { display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6 };
  const help = [["cite", "How to cite"], ["ask", "Ask us for a number"]];
  const pages = PAGES.map(([id, label, to]) => <Link key={id} to={`${to}${ref}`} aria-current={id === page ? "page" : undefined} style={item(id === page)}>{label}</Link>);
  const parts = sections.length > 1 ? sections.map(([id, label]) => <Link key={id} to={toView(id)} aria-current={view === id ? "true" : undefined} style={item(view === id, GOLD)}>{label}</Link>) : null;
  const helps = help.map(([id, label]) => <Link key={id} to={toView(id)} aria-current={view === id ? "true" : undefined} style={item(view === id, GOLD)}>{label}</Link>);
  const swapper = swap && (
    <select aria-label={swap.label} value={swap.value} onChange={(e) => navigate(`${swap.to(e.target.value)}${withQuery(ref, { view: view === sections[0]?.[0] ? null : view, pos: new URLSearchParams(search).get("pos") })}`)}
      style={{ width: isMobile ? "auto" : "100%", border: "1px solid #b9c4d4", borderRadius: 7, padding: "7px 8px", fontSize: 14, fontWeight: 700, fontFamily: BODY_FONT, background: "#fff", color: INK }}>{swap.options}</select>
  );

  return (
    <div style={{ maxWidth: 1320, margin: "0 auto", padding: isMobile ? "10px 12px 50px" : "16px 24px 60px", fontFamily: BODY_FONT, color: INK, textAlign: "left" }}>
      <Helmet><title>{title}</title><meta name="robots" content="noindex, follow" /><link rel="canonical" href={canonical} /></Helmet>
      <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 20, flexWrap: "wrap", paddingBottom: 12, marginBottom: isMobile ? 10 : 16, borderBottom: `3px solid ${BLUE}` }}>
        <Link to={`/press${ref}`} style={{ color: INK, textDecoration: "none", fontSize: 20, fontWeight: 900, whiteSpace: "nowrap", width: isMobile ? "auto" : 216 }}>We-Draft.com <span style={{ color: BLUE }}>Press</span></Link>
        <PressSearch />
        <span style={{ marginLeft: "auto" }}>{updated}</span>
      </div>
      <div style={{ display: isMobile ? "block" : "grid", gridTemplateColumns: "216px minmax(0, 1fr)", gap: 24, alignItems: "start" }}>
        {isMobile ? (
          <div style={{ marginBottom: 10 }}>
            <nav aria-label="Press pages" style={strip}>{pages}</nav>
            {swapper && <div style={{ margin: "2px 0 8px" }}>{swapper}</div>}
            <nav aria-label="On this page" style={strip}>{parts}{helps}</nav>
          </div>
        ) : (
          <aside style={{ position: "sticky", top: 84, maxHeight: "calc(100vh - 100px)", overflowY: "auto" }}>
            <nav aria-label="Press pages">{pages}</nav>
            {(parts || swapper) && (
              <nav aria-label="On this page" style={{ borderTop: `1px solid ${LINE}`, marginTop: 12, paddingTop: 12 }}>
                <div style={heading}>{name || "On this page"}</div>
                {swapper && <div style={{ padding: "0 0 6px" }}>{swapper}</div>}
                {parts}
              </nav>
            )}
            <nav aria-label="Help" style={{ borderTop: `1px solid ${LINE}`, marginTop: 12, paddingTop: 12 }}>{helps}</nav>
          </aside>
        )}
        <main style={{ minWidth: 0 }}>
          {head && (
            <header style={{ background: color, color: ink, borderRadius: 10, padding: isMobile ? "12px 14px" : "0 18px", minHeight: isMobile ? 0 : 84, display: "flex", alignItems: "center", gap: 14, marginBottom: 16, overflow: "hidden" }}>
              {head.logo && <Logo src={head.logo} size={isMobile ? 42 : 56} />}
              <div style={{ flex: 1, minWidth: 0, padding: isMobile ? 0 : "12px 0" }}>
                <h1 style={{ margin: 0, fontSize: isMobile ? 21 : 27, fontWeight: 900, lineHeight: 1.15 }}>{head.title}</h1>
                {head.sub && <div style={{ fontSize: 14, fontWeight: 700, marginTop: 3, lineHeight: 1.4 }}>{head.sub}</div>}
              </div>
              {head.photo && !isMobile && <img src={head.photo} alt="" style={{ height: 96, alignSelf: "flex-end", display: "block", flexShrink: 0 }} />}
              {cite && !isMobile && <CopyButton light={ink === "#ffffff" || ink === "#fff"} text={cite.plain} html={cite.html} label="Copy credit line" kind="credit" team={team} />}
            </header>
          )}
          <div ref={top}>
            {view === "cite" ? (
              <Block title="How to cite us">
                <div style={{ ...card, padding: "14px 16px", fontSize: 15, lineHeight: 1.65, maxWidth: 820 }}>
                  <p style={{ margin: "0 0 10px" }}><b>Everything here is free to quote and use.</b> {cite?.about}</p>
                  <p style={{ margin: "0 0 12px" }}>Copied quotes bring their link with them: paste one into an article or email and &ldquo;We-Draft.com&rdquo; arrives linked. Please keep the We-Draft.com mark on graphics.</p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{cite && <CopyButton text={cite.plain} html={cite.html} label="Copy credit line" kind="credit" team={team} />}{cite?.more}</div>
                  <p style={{ margin: "14px 0 0" }}>How our numbers are made: <Link to="/about" style={{ color: BLUE, fontWeight: 800 }}>About We-Draft.com</Link>. Reach us on X at <a href="https://twitter.com/WeDraftSite" style={{ color: BLUE, fontWeight: 800 }}>@WeDraftSite</a>.</p>
                </div>
              </Block>
            ) : view === "ask" ? <Ask team={askTeam ?? team} isMobile={isMobile} /> : children(view, go, toView)}
          </div>
        </main>
      </div>
    </div>
  );
}
