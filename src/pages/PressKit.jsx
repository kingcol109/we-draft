// src/pages/PressKit.jsx
//
// Writers' kits (user, 2026-12-26): /press, /press/{team} and
// /press/player/{slug} (a prospect's snapshot) — everything a
// team's beat writer needs from this week's We-Draft.com mock, to send to
// writers one by one. THE GOAL IS LINKS TO THE CLASS MOCK, not to team
// pages: every copy button and citation points at the class mock, never
// /mocks/{team}. Which version (user, 2026-12-26): this week's dated page
// (/mocks/2027/{YYYY-MM-DD}, ?round=n, #pick-N), because a writer quoting a
// pick needs a link that won't change under the article. The dated pages
// name /mocks/2027 as their canonical, so links to them credit the main
// mock. The credit box also offers the always-current /mocks/2027.
//
// What a kit shows, all from the week the mock was published with:
//   • the team's picks in this week's mock, with the mock's own notes
//   • Fan Pulse — what the team's fans drafted in the Draft Sim the week
//     before (compSnapshots/weeklyFanPulse_{weekId}, frozen per week, so a
//     number a writer quotes Tuesday still reads the same Thursday)
//   • ready-to-quote sentences, each with its source line
//   • the First Pick graphics (watermarked — free to use)
// Fan numbers are by team, player and round — never "at pick N" (user,
// 2026-12-21: the order moves week to week).
//
// Not for search (noindex, follow): the kits are for the people they're sent
// to. No ads (adConfig.js NO_AD_ROUTES). Built for desktop first — writers
// work at a desk (user, 2026-12-26: phones are secondary here). ?ref= (one per writer) rides along in GA4's page views, and each copy
// sends a "press_copy" event with it.
import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useLocation, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { doc, getDoc, getDocs, collection, query, where, limit } from "firebase/firestore";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { gradeLabel } from "../utils/gradeScale";
import { db } from "../firebase";
import { fetchNflBranding } from "../utils/draftProfileData";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import { loadWeeklyMockSummary, weeklyMockDate } from "../utils/weeklyMockNews";
import {
  SITE, YEAR, MAIN, MAIN_SHORT, mockUrl, pickUrl, fmt, pct, ordinal, shortDay, nick, POS_NAMES, windowOf, weekDate, weekPublished,
  share, quoteParts, creditOf, captionOf, playerCaptionOf, picksTable, copyRich, loadPressWeek, teamPicks, teamQuotes, teamChanges, teamTimeline, loadPressQuotes, playerQuotes, EMBEDS, embedUrl, embedCode,
} from "../utils/pressData";
import { firstPickImageUrl, playerCardImageUrl } from "../components/FirstPickGraphic";
import { BLUE, GOLD, INK, MUTED, CARD_SHADOW, FONT, BODY_FONT, useIsMobile, SectionTitle } from "../components/MockDraftKit";

// The shared data and words live in utils/pressData.js (the Admin's writers'
// email uses them too); re-exported for PressTrends.jsx.
export { SITE, YEAR, MAIN, mockUrl, pickUrl, fmt, pct, ordinal, shortDay, nick, POS_NAMES };

// The graphics' art version: week images are cached for good, so a redesign
// needs a new URL. Up it when pickCard.js changes its look.
const ART = "&a=2";
// npm start draws them itself (setupProxy.js); the live site otherwise.
const LOCAL = typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
const artUrl = (url) => `${LOCAL ? url.replace(SITE, "") : url}${ART}`;

export function track(kind, team) {
  try {
    const ref = new URLSearchParams(window.location.search).get("ref") || "";
    window.gtag?.("event", "press_copy", { kind, team, ref });
  } catch { /* analytics only */ }
}

// html: the same with its links in (pastes as links into a CMS, doc or email).
export function CopyButton({ text, html = "", label = "Copy", kind, team, light = false }) {
  const [done, setDone] = useState(false);
  const copy = () => {
    copyRich(text, html).then(() => { setDone(true); setTimeout(() => setDone(false), 1800); track(kind, team); }, () => {});
  };
  return (
    <button onClick={copy} style={{
      border: `2px solid ${light ? "rgba(255,255,255,0.5)" : "#d8dee8"}`, background: done ? "#1a7f37" : light ? "rgba(255,255,255,0.12)" : "#fff",
      color: done ? "#fff" : light ? "#fff" : BLUE, borderRadius: 999, padding: "5px 12px", fontWeight: 900, fontSize: 12, fontFamily: BODY_FONT, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0,
    }}>{done ? "Copied" : label}</button>
  );
}

// "Updated Dec 22" at the top of every press page: when this week's mock
// (and its fan numbers) went up, and when the next one does.
export function UpdatedBadge({ at, light = false }) {
  const when = at ? weeklyMockDate(at) : "";
  if (!when) return null;
  const days = Math.floor((Date.now() - (at?.toDate ? at.toDate() : new Date(at)).getTime()) / 86400000);
  const fresh = days < 2;
  return (
    <span title="The mock and fan numbers here update every Tuesday" style={{
      display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 900, borderRadius: 999, padding: "4px 10px",
      background: light ? "rgba(255,255,255,0.14)" : fresh ? "#e7f6ec" : "#eef2f8", color: light ? "#fff" : fresh ? "#1a7f37" : "#3a4352",
    }}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      Updated {when}{fresh ? " · new this week" : ""} · next update Tuesday
    </span>
  );
}

// The line above each page: its way back (left), the updated badge (right).
export function TopLine({ back, at }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10, fontSize: 12, fontWeight: 800 }}>
      <span>{back}</span>
      <UpdatedBadge at={at} />
    </div>
  );
}

// ── /press ──

export function PressIndex() {
  const isMobile = useIsMobile();
  const [branding, setBranding] = useState({});
  const [summary, setSummary] = useState(null);
  useEffect(() => { fetchNflBranding().then(setBranding, () => {}); }, []);
  useEffect(() => { loadWeeklyMockSummary(YEAR).then(setSummary, () => {}); }, []);
  const { search } = useLocation();
  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: isMobile ? "14px 12px 60px" : "24px 24px 60px", fontFamily: BODY_FONT }}>
      <Helmet>
        <title>Press &amp; Writers: Team-by-Team Draft Data | We-Draft</title>
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href={`${SITE}/press`} />
      </Helmet>
      <TopLine back={<span style={{ color: MUTED }}>We-Draft.com press</span>} at={summary?.publishedAt} />
      <div style={{ background: `linear-gradient(120deg, #00305c 0%, ${BLUE} 60%, #1d6fc0 100%)`, borderRadius: 16, padding: isMobile ? "20px 16px" : "30px 32px", color: "#fff", marginBottom: 18 }}>
        <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", textTransform: "uppercase", color: GOLD }}>For writers &amp; creators</div>
        <h1 style={{ fontFamily: FONT, margin: "6px 0 10px", fontSize: isMobile ? 26 : 38, textTransform: "uppercase", lineHeight: 1.05 }}>Team-by-team draft data</h1>
        <p style={{ margin: 0, maxWidth: 680, fontSize: 15, lineHeight: 1.6, opacity: 0.92 }}>
          Every Tuesday, We-Draft.com publishes a 7-round NFL mock draft built from what fans pick in our Draft Sim. Pick your team for its picks,
          what its fans drafted this week, quotes ready to paste and graphics free to use. Please credit We-Draft.com and link to{" "}
          <a href={MAIN} style={{ color: "#fff", fontWeight: 900 }}>our mock draft</a>.
        </p>
      </div>
      <PressSearch search={search} branding={branding} />
      <Link to={`/press/trends${search}`} style={{ display: "flex", alignItems: "center", gap: 16, background: "#fff", borderRadius: 14, boxShadow: CARD_SHADOW, padding: "14px 18px", marginBottom: 18, textDecoration: "none", color: INK, borderLeft: `6px solid ${GOLD}` }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 900, fontSize: 17 }}>This week&apos;s draft trends</div>
          <div style={{ fontSize: 13, color: MUTED, marginTop: 2 }}>Fans&apos; risers and fallers, the most-drafted prospects, mock movers, positions and the most-simmed teams, with quotes ready to paste.</div>
        </div>
        <span style={{ fontWeight: 900, color: BLUE }}>Open ›</span>
      </Link>
      <Link to={`/press/portal${search}`} style={{ display: "flex", alignItems: "center", gap: 16, background: "#fff", borderRadius: 14, boxShadow: CARD_SHADOW, padding: "14px 18px", marginBottom: 18, textDecoration: "none", color: INK, borderLeft: `6px solid ${BLUE}` }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 900, fontSize: 17 }}>College depth charts and the transfer portal</div>
          <div style={{ fontSize: 13, color: MUTED, marginTop: 2 }}>Every FBS team&apos;s 2027 position rooms ranked in its conference and the country, portal gains and losses, quotes and graphics.</div>
        </div>
        <span style={{ fontWeight: 900, color: BLUE }}>Open ›</span>
      </Link>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? 4 : 8}, minmax(0, 1fr))`, gap: 8 }}>
        {[...NFL_TEAM_ABBRS].sort((a, b) => NFL_TEAMS[a].localeCompare(NFL_TEAMS[b])).map((t) => (
          <Link key={t} to={`/press/${t.toLowerCase()}${search}`} title={NFL_TEAMS[t]} style={{ display: "grid", placeItems: "center", gap: 4, padding: "12px 4px", background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, textDecoration: "none", color: INK }}>
            {branding[t]?.Logo1 ? <img src={branding[t].Logo1} alt="" style={{ width: 40, height: 40, objectFit: "contain" }} /> : <div style={{ height: 40 }} />}
            <span style={{ fontSize: 11, fontWeight: 900 }}>{nick(t)}</span>
          </Link>
        ))}
      </div>
      <PressProspects search={search} />
      <div style={{ marginTop: 30 }}><Ask isMobile={isMobile} /></div>
    </div>
  );
}

// One box for everything (user, 2026-12-26): a team (its kit) or any
// prospect in the class (his snapshot). Teams come from the list here; the
// class's prospects from its position snapshots (compSnapshots
// class_{year}_{pos}, read once, the first time something's typed).
const SEARCH_POS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];
function PressSearch({ search, branding }) {
  const [q, setQ] = useState("");
  const [people, setPeople] = useState(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (!q.trim() || people) return;
    setPeople([]);
    Promise.all(SEARCH_POS.map((pos) => getSiteSnapshot(`class_${YEAR}_${pos}`).then((d) => (d?.rows || []).map((r, i) => ({ ...r, pos, posRank: i + 1 }))).catch(() => [])))
      .then((all) => setPeople(all.flat().filter((r) => r.sl)));
  }, [q, people]);
  const needle = q.trim().toLowerCase();
  const teams = needle ? NFL_TEAM_ABBRS.filter((t) => `${NFL_TEAMS[t]} ${t}`.toLowerCase().includes(needle)).slice(0, 4) : [];
  const found = needle.length >= 2 ? (people || []).filter((r) => `${r.F} ${r.L} ${r.s}`.toLowerCase().includes(needle)).sort((a, b) => (a.cr || 999) - (b.cr || 999)).slice(0, 8) : [];
  const results = [
    ...teams.map((t) => ({ key: t, to: `/press/${t.toLowerCase()}${search}`, logo: branding[t]?.Logo1, main: NFL_TEAMS[t], sub: "Team kit" })),
    ...found.map((r) => ({ key: r.i, to: `/press/player/${r.sl}${search}`, logo: r.lg || r.ld, main: `${r.F} ${r.L}`, sub: `${r.pos} · ${r.s}${r.cr ? ` · No. ${r.cr} in the class` : ""}` })),
  ];
  const row = { display: "flex", alignItems: "center", gap: 12, padding: "9px 14px", textDecoration: "none", color: INK, borderTop: "1px solid #eef1f5" };
  return (
    <div style={{ position: "relative", marginBottom: 18 }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a team or a prospect" aria-label="Search a team or a prospect"
        onKeyDown={(e) => { if (e.key === "Enter" && results[0]) navigate(results[0].to); if (e.key === "Escape") setQ(""); }}
        style={{ width: "100%", boxSizing: "border-box", border: "2px solid #d8dee8", borderRadius: 14, padding: "14px 18px", fontSize: 16, fontFamily: BODY_FONT, boxShadow: CARD_SHADOW }} />
      {needle && (
        <div style={{ position: "absolute", left: 0, right: 0, top: "calc(100% + 6px)", zIndex: 20, background: "#fff", borderRadius: 14, boxShadow: "0 12px 32px rgba(0,0,0,0.18)", overflow: "hidden" }}>
          {results.map((r) => (
            <Link key={r.key} to={r.to} style={row}>
              {r.logo ? <img src={r.logo} alt="" style={{ width: 28, height: 28, objectFit: "contain" }} /> : <span style={{ width: 28 }} />}
              <span style={{ flex: 1, fontWeight: 900 }}>{r.main} <span style={{ fontWeight: 700, fontSize: 12, color: MUTED }}>{r.sub}</span></span>
            </Link>
          ))}
          {!results.length && <div style={{ padding: "12px 14px", color: MUTED, fontSize: 14 }}>{people === null || (needle.length >= 2 && !people.length) ? "Searching…" : needle.length < 2 ? "Keep typing…" : "No team or prospect matches."}</div>}
        </div>
      )}
    </div>
  );
}

// Every prospect in this week's mock, in mock order, one a row — each to his
// snapshot (/press/player/{slug}). The first two rounds show; search finds the rest.
function PressProspects({ search }) {
  const [picks, setPicks] = useState(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    loadWeeklyMockSummary(YEAR).then((sum) => (sum?.weekId ? getDoc(doc(db, "weeklyMocks", sum.weekId)) : null))
      .then((s) => setPicks((s?.exists() ? s.data().picks || [] : []).filter((x) => x.player?.Slug).sort((a, b) => a.overall - b.overall)))
      .catch(() => setPicks([]));
  }, []);
  const needle = q.trim().toLowerCase();
  const shown = (picks || []).filter((x) => (needle
    ? `${x.player.First} ${x.player.Last} ${x.player.School} ${x.player.Position}`.toLowerCase().includes(needle)
    : x.round <= 2));
  return (
    <section style={{ marginTop: 30 }}>
      <SectionTitle right={<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a prospect" aria-label="Find a prospect"
        style={{ border: "2px solid #d8dee8", borderRadius: 999, padding: "6px 14px", fontSize: 13, fontFamily: BODY_FONT, width: 220 }} />}>Prospects</SectionTitle>
      <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352" }}>Every prospect in this week&apos;s mock: his grade, his pick, what fans did with him, and a link to his full page.</p>
      {!picks ? <div style={{ color: MUTED }}>Loading…</div> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {shown.map((x) => (
            <Link key={x.slot} to={`/press/player/${x.player.Slug}${search}`} style={{ display: "flex", alignItems: "center", gap: 12, background: "#fff", borderRadius: 10, boxShadow: CARD_SHADOW, padding: "8px 14px", textDecoration: "none", color: INK }}>
              <span style={{ fontFamily: FONT, width: 34, textAlign: "center" }}>{x.overall}</span>
              {x.player.logo ? <img src={x.player.logo} alt="" style={{ width: 26, height: 26, objectFit: "contain" }} /> : <span style={{ width: 26 }} />}
              <span style={{ flex: 1, fontWeight: 900 }}>{x.player.First} {x.player.Last} <span style={{ fontWeight: 700, fontSize: 12, color: MUTED }}>{x.player.Position} · {x.player.School}</span></span>
              <span style={{ fontSize: 12, fontWeight: 800, color: MUTED }}>{nick(x.owner)}</span>
            </Link>
          ))}
          {!shown.length && <div style={{ color: MUTED }}>No prospect matches.</div>}
        </div>
      )}
    </section>
  );
}

// ── /press/{team} ──

export function PressKit() {
  const { team: param } = useParams();
  const team = String(param || "").toUpperCase();
  const valid = NFL_TEAM_ABBRS.includes(team);
  const isMobile = useIsMobile();
  const [branding, setBranding] = useState({});
  const [state, setState] = useState(null); // { summary, week, pulse, prevPulse }
  useEffect(() => { fetchNflBranding().then(setBranding, () => {}); }, []);
  useEffect(() => {
    if (!valid) return undefined;
    let live = true;
    loadPressWeek(db).then((x) => { if (live) setState(x); }, () => { if (live) setState({ summary: null, week: null }); });
    return () => { live = false; };
  }, [valid]);

  if (!valid) {
    return (
      <div style={{ maxWidth: 640, margin: "60px auto", textAlign: "center", fontFamily: BODY_FONT }}>
        <Helmet><title>Not found | We-Draft</title><meta name="robots" content="noindex" /></Helmet>
        <p>No team here. <Link to="/press" style={{ color: BLUE, fontWeight: 800 }}>Pick a team</Link></p>
      </div>
    );
  }
  const b = branding[team] || {};
  const c1 = b.Color1 || BLUE;
  const name = NFL_TEAMS[team];
  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: isMobile ? "14px 12px 60px" : "24px 24px 60px", fontFamily: BODY_FONT, color: INK }}>
      <Helmet>
        <title>{`${name} Draft Data for Writers | We-Draft`}</title>
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href={`${SITE}/press/${team.toLowerCase()}`} />
      </Helmet>
      <TopLine back={<Link to="/press" style={{ color: BLUE, textDecoration: "none" }}>‹ All teams</Link>} at={state?.week?.publishedAt} />
      <header style={{ background: `linear-gradient(120deg, ${c1} 0%, ${c1} 60%, ${b.Color2 || "#00305c"} 140%)`, color: "#fff", borderRadius: 16, padding: isMobile ? "18px 16px" : "26px 28px", display: "flex", alignItems: "center", gap: 16 }}>
        {(b.LogoDark || b.Logo1) && <img src={b.LogoDark || b.Logo1} alt="" style={{ width: isMobile ? 56 : 84, height: isMobile ? 56 : 84, objectFit: "contain", flexShrink: 0 }} />}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", textTransform: "uppercase", opacity: 0.85 }}>Writer&apos;s kit</div>
          <h1 style={{ fontFamily: FONT, margin: "4px 0 6px", fontSize: isMobile ? 24 : 34, textTransform: "uppercase", lineHeight: 1.05 }}>{name} draft data</h1>
          <div style={{ fontSize: 13, fontWeight: 700, opacity: 0.9 }}>
            {state?.week?.publishedAt ? `From the ${YEAR} mock published ${weeklyMockDate(state.week.publishedAt)} · driven by fan picks · updated every Tuesday` : "Driven by fan picks · updated every Tuesday"}
          </div>
        </div>
      </header>
      <div style={{ height: 4, background: GOLD, borderRadius: 2, margin: "0 12px 18px" }} />

      <Credit team={team} isMobile={isMobile} week={state?.week} />
      {!state ? <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Loading…</div>
        : !state.week ? <div style={{ padding: 40, textAlign: "center", color: MUTED }}>This week&apos;s mock isn&apos;t up yet.</div>
          : <KitBody team={team} state={state} branding={branding} isMobile={isMobile} />}
      <p style={{ marginTop: 32, fontSize: 13, color: MUTED, lineHeight: 1.6 }}>
        How the mock and the fan numbers are made, and how to cite them: <Link to="/about" style={{ color: BLUE, fontWeight: 800 }}>About We-Draft.com</Link>.
        Questions or a quote: reach us on X at <a href="https://twitter.com/WeDraftSite" style={{ color: BLUE, fontWeight: 800 }}>@WeDraftSite</a>.
      </p>
    </div>
  );
}

export function Credit({ team, isMobile, week }) {
  const shown = weekPublished(week);
  const credit = creditOf(week);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", background: "#fff8ea", border: `2px solid ${GOLD}`, borderRadius: 14, padding: isMobile ? "12px 14px" : "14px 18px", marginBottom: 22 }}>
      <div style={{ flex: "1 1 280px", fontSize: 14, lineHeight: 1.55 }}>
        <b>Free to quote and use.</b> Please credit <b>We-Draft.com</b> and link to our mock draft. Every link here goes to {shown ? `the ${shown} version` : "this week's version"}, which never changes, so it will match what you write.
        Want a link that always shows the newest mock? Use <a href={MAIN} style={{ color: BLUE, fontWeight: 800 }}>{MAIN_SHORT}</a>.
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <CopyButton text={credit.plain} html={credit.html} label="Copy credit line" kind="credit" team={team} />
        <CopyButton text={MAIN} html={`<a href="${MAIN}">We-Draft.com ${YEAR} NFL mock draft</a>`} label="Copy latest-mock link" kind="latest-link" team={team} />
      </div>
    </div>
  );
}

export function Block({ id, title, isMobile, children, right }) {
  return (
    <section id={id} style={{ marginBottom: 26, scrollMarginTop: 90 }}>
      <SectionTitle isMobile={isMobile} right={right}>{title}</SectionTitle>
      {children}
    </section>
  );
}

// Ready-to-quote lines: [[kind, text, link?]] (text may end in its source
// line, which the page hides). Each copies as plain text with its source and
// link written out, and as HTML with "We-Draft.com" linked.
// A 4th part, when there, is its label (what kind of quote it is).
// flat: inside a card already.
export function QuoteList({ quotes, team, kindPrefix = "quote", note = true, flat = false }) {
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {quotes.map(([kind, text, link, label]) => {
          const q = quoteParts(text, link);
          return (
            <div key={kind} style={{ display: "flex", alignItems: "flex-start", gap: 12, borderRadius: 12, padding: "12px 14px", ...(flat ? { background: "#f5f7fb" } : { background: "#fff", boxShadow: CARD_SHADOW }) }}>
              <p style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 14, lineHeight: 1.6 }}>
                {label && <span style={{ display: "block", fontSize: 11, fontWeight: 900, color: BLUE }}>{label}</span>}
                {q.shown}
              </p>
              <CopyButton text={q.plain} html={q.html} kind={`${kindPrefix}-${kind}`} team={team} />
            </div>
          );
        })}
      </div>
      {note && <p style={{ margin: "8px 2px 0", fontSize: 12, color: MUTED }}>Copied quotes keep their link: paste into an article or email and &ldquo;We-Draft.com&rdquo; arrives linked (plain-text spots get the source and link written out).</p>}
    </>
  );
}

function KitBody({ team, state, branding, isMobile }) {
  const { week, pulse } = state;
  const { search } = useLocation();
  const name = NFL_TEAMS[team];
  const picks = useMemo(() => teamPicks(week, team), [week, team]);
  const date = weekDate(week);
  const tp = pulse?.teams?.[team] || null;
  const window_ = windowOf(pulse);
  const players = pulse?.players || {};
  const who = (id) => players[id] || null;
  // Ready-to-quote lines: each a full sentence, with its source.
  const quotes = useMemo(() => teamQuotes(state, team), [state, team]);
  const table = useMemo(() => picksTable(picks, week), [picks, week]);

  const intro = week.teamIntros?.[team];
  // Each player's quotes, the write-up among them, stay closed until asked
  // for (user, 2026-12-27), so the whole kit is easy to scan: one player by
  // his row, or every pick at once.
  const [facts, setFacts] = useState(null);
  useEffect(() => {
    let live = true;
    setFacts(null);
    loadPressQuotes(db, state.summary.weekId, team).then((x) => { if (live) setFacts(x); });
    return () => { live = false; };
  }, [state, team]);
  const pickQuotes = useMemo(() => Object.fromEntries(picks.map((p) => [p.slot, playerQuotes(state, team, { id: p.player.id, name: `${p.player.First} ${p.player.Last}`, pos: p.player.Position, school: p.player.School }, p, facts)])), [picks, state, team, facts]);
  const [open, setOpen] = useState({});
  const allOpen = picks.length > 0 && picks.every((p) => open[p.slot]);
  const toggleAll = () => setOpen(allOpen ? {} : Object.fromEntries(picks.map((p) => [p.slot, true])));
  const quotesButton = (key, name, count) => (
    <button type="button" aria-expanded={!!open[key]} aria-label={`${open[key] ? "Hide" : "Show"} quotes about ${name}`} onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}
      style={{ border: "none", background: open[key] ? BLUE : "#eef2f8", color: open[key] ? "#fff" : BLUE, borderRadius: 999, padding: "7px 12px", fontWeight: 900, fontSize: 12, fontFamily: BODY_FONT, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>{count} {count === 1 ? "quote" : "quotes"} {open[key] ? "▴" : "▾"}</button>
  );

  // Which picks have an action-shot graphic too (a placed shot).
  const [shots, setShots] = useState([]);
  useEffect(() => {
    let live = true;
    setShots([]); setOpen({});
    Promise.all(picks.map((p) => getDoc(doc(db, "playerPhotos", p.player.id))
      .then((s) => ((s.exists() ? s.data().action || [] : []).some((a) => a?.url && a.firstPick) ? p : null)).catch(() => null)))
      .then((x) => { if (live) setShots(x.filter(Boolean)); });
    return () => { live = false; };
  }, [picks]);
  const changes = useMemo(() => teamChanges(state, team), [state, team]);
  const timeline = useMemo(() => teamTimeline(state, team), [state, team]);
  const jumps = [changes.length > 0 && ["kit-changes", "What changed"], ["kit-picks", "Mock picks"], tp && ["kit-pulse", "Fan Pulse"], timeline.length > 1 && ["kit-weeks", "Week by week"], quotes.length > 0 && ["kit-quotes", "Quotes"], picks.length > 0 && ["kit-graphics", "Graphics"], ["kit-embed", "Embed"], ["kit-ask", "Ask for a number"]].filter(Boolean);
  const graphics = (list, variant) => (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))", gap: 14 }}>
      {list.map((p) => (
        <GraphicTile key={`${variant}-${p.slot}`} team={team} cap={captionOf(p, team, week)} url={(small) => firstPickImageUrl(team, YEAR, small, p.overall, state.summary.weekId, p.player.id, variant)} />
      ))}
    </div>
  );
  const subhead = { margin: "0 2px 8px", fontSize: 14, fontWeight: 900, color: INK };
  return (
    <>
      <nav aria-label="Jump to" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
        {jumps.map(([id, label]) => (
          <button key={id} type="button" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            style={{ border: "none", background: "#eef2f8", color: BLUE, borderRadius: 999, padding: "8px 16px", fontWeight: 900, fontSize: 13, fontFamily: BODY_FONT, cursor: "pointer" }}>{label}</button>
        ))}
      </nav>
      {changes.length > 0 && (
        <Block id="kit-changes" title="What changed this week" isMobile={isMobile}>
          <QuoteList quotes={changes} team={team} kindPrefix="change" note={false} />
        </Block>
      )}
      <Block id="kit-picks" title={`The ${nick(team)} in this week's mock`} isMobile={isMobile}
        right={(
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {picks.length > 0 && <button type="button" aria-expanded={allOpen} onClick={toggleAll} style={{ border: "none", background: "none", padding: 0, fontSize: 12, fontWeight: 900, fontFamily: BODY_FONT, color: BLUE, cursor: "pointer" }}>{allOpen ? "Hide quotes" : "Show all quotes"}</button>}
            <CopyButton text={table.plain} html={table.html} label="Copy all picks as a table" kind="picks-table" team={team} />
            <a href={mockUrl(date)} style={{ fontSize: 12, fontWeight: 900, color: BLUE }}>Full mock ›</a>
          </span>
        )}>
        <p style={{ margin: "0 2px 12px", fontSize: 14, lineHeight: 1.6, color: "#3a4352" }}>
          <b>This mock is driven by fan picks.</b> Each week&apos;s picks lean on who fans draft for each team in our Draft Sim.
        </p>
        {intro && allOpen && <p style={{ margin: "0 2px 12px", fontSize: 15, lineHeight: 1.65, color: "#2a313d" }}>{intro}</p>}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {picks.map((p) => {
            const url = pickUrl(p.round, p.overall, date);
            return (
              <div key={p.slot} style={{ background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, padding: isMobile ? "8px 12px" : "8px 16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 46, textAlign: "center", flexShrink: 0 }}>
                    <div style={{ fontFamily: FONT, fontSize: 22, lineHeight: 1 }}>{p.overall}</div>
                    <div style={{ fontSize: 10, fontWeight: 800, color: MUTED, marginTop: 3 }}>Round {p.round}</div>
                  </div>
                  {p.player.logo && <img src={p.player.logo} alt="" style={{ width: 34, height: 34, objectFit: "contain", flexShrink: 0 }} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 900, fontSize: 16 }}>
                      {p.player.Slug ? <Link to={`/press/player/${p.player.Slug}${search}`} style={{ color: INK }}>{p.player.First} {p.player.Last}</Link> : `${p.player.First} ${p.player.Last}`}{" "}
                      <span style={{ fontSize: 12, color: MUTED }}>{p.player.Position} · {p.player.School}</span>
                    </div>
                    {p.original && p.original !== team && <div style={{ fontSize: 12, color: MUTED }}>Pick from the {NFL_TEAMS[p.original] || p.original}</div>}
                  </div>
                  {quotesButton(p.slot, `${p.player.First} ${p.player.Last}`, pickQuotes[p.slot].length)}
                  <CopyButton text={url} label={isMobile ? "Link" : "Copy link"} kind="pick-link" team={team} />
                </div>
                {open[p.slot] && <div style={{ marginTop: 10 }}><QuoteList flat note={false} quotes={pickQuotes[p.slot]} team={team} kindPrefix="player" /></div>}
              </div>
            );
          })}
          {!picks.length && <div style={{ color: MUTED }}>The {nick(team)} have no picks in this week&apos;s mock.</div>}
        </div>
      </Block>

      {tp && (
        <Block id="kit-pulse" title={`Fan Pulse: what ${nick(team)} fans drafted`} isMobile={isMobile}>
          <p style={{ margin: "0 2px 12px", fontSize: 14, color: "#3a4352", lineHeight: 1.6 }}>
            From the {fmt(tp.sims)} Draft Sim mocks fans ran as the {name} the week of {window_}{tp.rank ? `, the ${ordinal(tp.rank)}-most of any team` : ""}. These picks feed this week&apos;s mock.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))", gap: 8, marginBottom: 12 }}>
            {[["Sims run", fmt(tp.sims)], ["Picks made", fmt(tp.picks)], ["Rank by sims", tp.rank ? `${ordinal(tp.rank)} of 32` : "—"]].map(([k, v]) => (
              <div key={k} style={{ background: "#f5f7fb", borderRadius: 12, padding: "10px 14px" }}>
                <div style={{ fontSize: 10, fontWeight: 900, color: MUTED, textTransform: "uppercase", letterSpacing: "0.08em" }}>{k}</div>
                <div style={{ fontFamily: FONT, fontSize: 22, marginTop: 2 }}>{v}</div>
              </div>
            ))}
          </div>
          {tp.list?.length > 0 && (
            <div style={{ background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, padding: "10px 14px", marginBottom: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Most drafted by {nick(team)} fans <span style={{ color: MUTED, textTransform: "none", letterSpacing: 0 }}>(share of their mocks)</span></div>
              {tp.list.filter(([id]) => who(id)).map(([id, n], i) => {
                const x = who(id);
                const quotes = playerQuotes(state, team, { id, name: x.name, pos: x.pos, school: x.school }, picks.find((p) => p.player.id === id) || null, facts);
                return (
                  <div key={id} style={{ padding: "6px 0", borderTop: i ? "1px solid #eef1f5" : "none", fontSize: 14 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontFamily: FONT, width: 18, color: MUTED }}>{i + 1}</span>
                      <span style={{ flex: 1, minWidth: 0, fontWeight: 800 }}>{x.slug ? <Link to={`/press/player/${x.slug}${search}`} style={{ color: INK }}>{x.name}</Link> : x.name} <span style={{ fontWeight: 700, color: MUTED, fontSize: 12 }}>{x.pos} · {x.school}</span></span>
                      <span style={{ fontWeight: 800 }}>{share(n, tp.sims)}</span>
                      {quotes.length > 0 && quotesButton(`fan-${id}`, x.name, quotes.length)}
                    </div>
                    {open[`fan-${id}`] && <div style={{ margin: "8px 0 4px" }}><QuoteList flat note={false} quotes={quotes} team={team} kindPrefix="player" /></div>}
                  </div>
                );
              })}
            </div>
          )}
          {tp.pos && <PositionMix pos={tp.pos} total={tp.picks} color={branding[team]?.Color1 || BLUE} />}
        </Block>
      )}

      {timeline.length > 1 && <Weeks rows={timeline} team={team} isMobile={isMobile} />}

      {quotes.length > 0 && (
        <Block id="kit-quotes" title="Ready to quote" isMobile={isMobile}>
          <QuoteList quotes={quotes} team={team} />
        </Block>
      )}

      {picks.length > 0 && (
        <Block id="kit-graphics" title="Graphics" isMobile={isMobile}>
          <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352", lineHeight: 1.6 }}>Free to use in articles, videos and posts. Keep the We-Draft.com watermark on them. Each has a caption and alt text ready to paste.</p>
          {shots.length > 0 && <h3 style={subhead}>Headshot graphics</h3>}
          {graphics(picks, "card")}
          {shots.length > 0 && <h3 style={{ ...subhead, marginTop: 22 }}>Action-shot graphics</h3>}
          {graphics(shots, "auto")}
        </Block>
      )}

      <Embed team={team} isMobile={isMobile} />
      <Ask team={team} isMobile={isMobile} />
    </>
  );
}

// One graphic: the image (opens full size), then its caption and alt text
// to copy. url(small): its address; cap: captionOf / playerCaptionOf. A graphic that won't load
// takes its tile with it.
function GraphicTile({ team, cap, url, width = "100%" }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  const full = artUrl(url(false));
  return (
    <div style={{ width, fontSize: 13 }}>
      <a href={full} target="_blank" rel="noopener noreferrer" onClick={() => track("graphic", team)} style={{ display: "block", textDecoration: "none", color: BLUE, fontWeight: 900 }}>
        <img src={artUrl(url(true))} alt={cap.alt} loading="lazy" onError={() => setGone(true)} style={{ width: "100%", borderRadius: 12, boxShadow: CARD_SHADOW, display: "block" }} />
        <div style={{ marginTop: 6 }}>Open full size (1080 × 1350) ›</div>
      </a>
      <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
        <CopyButton text={cap.plain} html={cap.html} label="Copy caption" kind="graphic-caption" team={team} />
        <CopyButton text={cap.alt} label="Copy alt text" kind="graphic-alt" team={team} />
      </div>
    </div>
  );
}

// The team in every week's mock so far, newest first (user, 2026-12-27).
function Weeks({ rows, team, isMobile }) {
  const { search } = useLocation();
  const [all, setAll] = useState(false);
  const counts = {};
  rows.forEach((r) => { if (r.pick) counts[r.pick.id] = { n: (counts[r.pick.id]?.n || 0) + 1, name: r.pick.name }; });
  const top = Object.values(counts).sort((a, b) => b.n - a.n)[0];
  const cell = { padding: isMobile ? "8px 6px" : "8px 12px", textAlign: "left", verticalAlign: "top", borderTop: "1px solid #eef1f5" };
  const head = { ...cell, borderTop: "none", fontSize: 11, fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.06em" };
  const person = (p) => (
    <>
      {p.slug ? <Link to={`/press/player/${p.slug}${search}`} style={{ color: INK, fontWeight: 800 }}>{p.name}</Link> : <b>{p.name}</b>}
      <div style={{ fontSize: 12, color: MUTED }}>{p.pos} · {p.school}</div>
    </>
  );
  const shown = all ? rows : rows.slice(0, 5);
  const day = (r) => <a href={mockUrl(r.date)} style={{ color: BLUE, fontWeight: 800 }}>{shortDay(r.date)}</a>;
  const plain = [["Week", "Pick", "First pick", "Pos", "School", "Fan favorite", "Share of fan mocks"], ...rows.map((r) => [r.date, r.pick?.o || "", r.pick?.name || "", r.pick?.pos || "", r.pick?.school || "", r.fav?.name || "", r.fav?.share || ""])].map((x) => x.join("\t")).join("\n") + `\n\nSource: We-Draft.com (${MAIN})`;
  return (
    <Block id="kit-weeks" title="Week by week" isMobile={isMobile} right={<CopyButton text={plain} label="Copy for a spreadsheet" kind="weeks-table" team={team} />}>
      <p style={{ margin: "0 2px 12px", fontSize: 14, color: "#3a4352", lineHeight: 1.6 }}>
        The {nick(team)}&apos; first pick in each of our {rows.length} weekly {YEAR} mocks, and who their fans drafted most the week before.
        {top?.n > 1 && top.n < rows.length ? ` ${top.name} has been the pick most often, in ${top.n} of ${rows.length}.` : ""}
        {rows.some((r) => !r.fan) ? ` Fan picks have driven the mock since ${shortDay([...rows].reverse().find((r) => r.fan)?.date)}.` : ""}
      </p>
      <div style={{ background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: isMobile ? 13 : 14 }}>
          <thead><tr><th style={head}>Week</th><th style={head}>First pick</th><th style={head}>Fan favorite</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.date}>
                <td style={{ ...cell, whiteSpace: "nowrap" }}>{day(r)}</td>
                <td style={cell}>{r.pick ? <div style={{ display: "flex", gap: 10 }}><span style={{ fontFamily: FONT, minWidth: 28 }}>{r.pick.o}</span><div>{person(r.pick)}</div></div> : "—"}</td>
                <td style={cell}>{r.fav ? <div style={{ display: "flex", gap: 10, justifyContent: "space-between" }}><div>{person(r.fav)}</div><b>{r.fav.share}</b></div> : <span style={{ color: MUTED }}>Not enough fan mocks</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 5 && <button type="button" aria-expanded={all} onClick={() => setAll(!all)} style={{ border: "none", background: "none", color: BLUE, fontWeight: 900, fontSize: 13, fontFamily: BODY_FONT, padding: "10px 2px", cursor: "pointer" }}>{all ? "Show the latest 5" : `Show all ${rows.length} weeks`}</button>}
    </Block>
  );
}

// The box for an article: a preview, and its code to copy (api/press-embed.js).
function Embed({ team, isMobile }) {
  const { search } = useLocation();
  const ref = (new URLSearchParams(search).get("ref") || "").replace(/[^A-Za-z0-9_-]/g, "");
  const [show, setShow] = useState(EMBEDS[0][0]);
  const height = EMBEDS.find(([k]) => k === show)[2];
  const url = embedUrl(team, show, ref);
  return (
    <Block id="kit-embed" title="Put it in your article" isMobile={isMobile}>
      <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352", lineHeight: 1.6 }}>Paste this code into your article and the box updates itself every Tuesday. Please keep the credit link under it. If your site doesn&apos;t allow embeds, use a graphic instead.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {EMBEDS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} style={{ border: "none", borderRadius: 999, padding: "8px 16px", fontWeight: 900, fontSize: 13, fontFamily: BODY_FONT, cursor: "pointer", background: show === k ? BLUE : "#eef2f8", color: show === k ? "#fff" : BLUE }}>{label}</button>
        ))}
        <CopyButton text={embedCode(team, show, ref)} label="Copy embed code" kind={`embed-${show}`} team={team} />
      </div>
      <iframe key={show} src={LOCAL ? url.replace(SITE, "") : url} title={`${NFL_TEAMS[team]} embed preview`} height={height} loading="lazy" style={{ border: 0, width: "100%", maxWidth: 640, display: "block" }} />
    </Block>
  );
}

// "Need a number we don't show?" → api/press-request.js → Admin → Content → Press.
export function Ask({ team = "", isMobile }) {
  const { pathname, search } = useLocation();
  const [x, setX] = useState({ name: "", outlet: "", email: "", question: "", website: "" });
  const [status, setStatus] = useState(""); // "" | sending | sent | an error to show
  const set = (k) => (e) => setX((o) => ({ ...o, [k]: e.target.value }));
  const send = async (e) => {
    e.preventDefault();
    setStatus("sending");
    try {
      const r = await fetch("/api/press-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...x, team, page: pathname, ref: new URLSearchParams(search).get("ref") || "" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "");
      setStatus("sent");
      track("request", team);
    } catch (err) { setStatus(err.message && err.message !== "Failed to fetch" ? err.message : "It didn't send. Please try again."); }
  };
  const input = { width: "100%", boxSizing: "border-box", border: "2px solid #d8dee8", borderRadius: 10, padding: "10px 12px", fontSize: 16, fontFamily: BODY_FONT, marginTop: 4 };
  const label = { display: "block", fontSize: 13, fontWeight: 800 };
  return (
    <Block id="kit-ask" title="Need a number we don't show?" isMobile={isMobile}>
      {status === "sent" ? <div role="status" style={{ background: "#e7f6ec", color: "#14532d", borderRadius: 12, padding: "14px 16px", fontWeight: 800 }}>Got it. We&apos;ll reply by email.</div> : (
        <form onSubmit={send} style={{ background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, padding: isMobile ? 14 : 18, display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))", gap: 12 }}>
          <p style={{ gridColumn: "1 / -1", margin: 0, fontSize: 14, color: "#3a4352", lineHeight: 1.6 }}>Tell us what you&apos;re working on and we&apos;ll look it up, free. For example: how often do {team ? nick(team) : "Jets"} fans take a quarterback in the first round?</p>
          <label style={label}>Your name<input required maxLength={80} autoComplete="name" value={x.name} onChange={set("name")} style={input} /></label>
          <label style={label}>Where you write<input maxLength={120} autoComplete="organization" value={x.outlet} onChange={set("outlet")} style={input} /></label>
          <label style={label}>Email<input required type="email" maxLength={160} autoComplete="email" value={x.email} onChange={set("email")} style={input} /></label>
          <label style={{ ...label, gridColumn: "1 / -1" }}>What do you need, and by when?<textarea required maxLength={1500} rows={3} value={x.question} onChange={set("question")} style={{ ...input, resize: "vertical" }} /></label>
          {/* A trap for bots: people never see or reach it. */}
          <input tabIndex={-1} aria-hidden="true" autoComplete="off" name="website" value={x.website} onChange={set("website")} style={{ position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 }} />
          <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <button type="submit" disabled={status === "sending"} style={{ border: "none", background: BLUE, color: "#fff", borderRadius: 999, padding: "10px 22px", fontWeight: 900, fontSize: 14, fontFamily: BODY_FONT, cursor: "pointer" }}>{status === "sending" ? "Sending…" : "Send"}</button>
            {status && status !== "sending" && <span role="alert" style={{ color: "#b42318", fontWeight: 800, fontSize: 13 }}>{status}</span>}
            <span style={{ fontSize: 12, color: MUTED }}>We only use your email to answer you.</span>
          </div>
        </form>
      )}
    </Block>
  );
}

function PositionMix({ pos, total, color }) {
  const rows = Object.entries(pos).filter(([k]) => POS_NAMES[k]).sort((a, b) => b[1] - a[1]);
  return (
    <div style={{ background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, padding: "10px 14px" }}>
      <div style={{ fontSize: 11, fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Their picks by position</div>
      {rows.map(([k, n]) => (
        <div key={k} style={{ display: "flex", alignItems: "center", gap: 10, margin: "4px 0", fontSize: 13 }}>
          <span style={{ width: 40, fontWeight: 900 }}>{k}</span>
          <div style={{ flex: 1, background: "#eef1f5", borderRadius: 6, height: 12, overflow: "hidden" }}>
            <div style={{ width: `${pct(n, total)}%`, height: "100%", background: color }} />
          </div>
          <span style={{ width: 40, textAlign: "right", fontWeight: 800 }}>{pct(n, total)}%</span>
        </div>
      ))}
    </div>
  );
}

// ── /press/player/{slug} ──
//
// A prospect's snapshot for writers (user, 2026-12-26): where he goes in
// this week's mock, what fans did with him in the Draft Sim, his community
// grade and rank, size and traits — then his full page (/player/{slug}),
// which this one points to. Community data only (never PFF).
export function PressPlayer() {
  const { slug } = useParams();
  const { search } = useLocation();
  const [p, setP] = useState(undefined);
  const [extra, setExtra] = useState(null); // { week, pulse, row, grade, photo }
  const [branding, setBranding] = useState({});
  useEffect(() => { fetchNflBranding().then(setBranding, () => {}); }, []);
  useEffect(() => {
    let live = true;
    setP(undefined); setExtra(null);
    getDocs(query(collection(db, "players"), where("Slug", "==", slug), limit(1))).then(async (snap) => {
      if (!live) return;
      if (snap.empty) { setP(null); return; }
      const pl = { id: snap.docs[0].id, ...snap.docs[0].data() };
      setP(pl);
      const summary = await loadWeeklyMockSummary(YEAR);
      const get = (path) => getDoc(doc(db, ...path)).then((s) => (s.exists() ? s.data() : null)).catch(() => null);
      const [week, pulse, cls, grades, photo] = await Promise.all([
        summary?.weekId ? get(["weeklyMocks", summary.weekId]) : null,
        summary?.weekId ? get(["compSnapshots", `weeklyFanPulse_${summary.weekId}`]) : null,
        getSiteSnapshot(`class_${pl.Eligible}_${pl.Position}`).catch(() => null),
        getSiteSnapshot("_grades").catch(() => null),
        get(["playerPhotos", pl.id]),
      ]);
      if (!live) return;
      const rows = cls?.rows || [];
      const at = rows.findIndex((r) => r.i === pl.id);
      setExtra({ weekId: summary?.weekId || "", week, pulse, row: at >= 0 ? { ...rows[at], posRank: at + 1, posOf: rows.length } : null, grade: grades?.rows?.[pl.id] || null, photo: photo?.headshot?.url || "" });
    }).catch(() => live && setP(null));
    return () => { live = false; };
  }, [slug]);

  const wrap = (children) => (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "24px 24px 60px", fontFamily: BODY_FONT, color: INK }}>
      <Helmet>
        <title>{p ? `${p.First} ${p.Last} Draft Snapshot for Writers | We-Draft` : "Prospect for Writers | We-Draft"}</title>
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href={`${SITE}/press/player/${slug}`} />
      </Helmet>
      <TopLine back={<Link to={`/press${search}`} style={{ color: BLUE, textDecoration: "none" }}>‹ Press home</Link>} at={extra?.week?.publishedAt} />
      {children}
    </div>
  );
  if (p === undefined) return wrap(<div style={{ padding: 40, textAlign: "center", color: MUTED }}>Loading…</div>);
  if (p === null) return wrap(<div style={{ padding: 40, textAlign: "center", color: MUTED }}>No prospect at this address.</div>);

  const name = `${p.First} ${p.Last}`;
  const pageUrl = `${SITE}/player/${p.Slug}`;
  const mockPick = (extra?.week?.picks || []).find((x) => x.player?.id === p.id) || null;
  const weekId = extra?.weekId || "";
  const date = weekDate(extra?.week);
  const published = weekPublished(extra?.week);
  const fan = extra?.pulse?.players?.[p.id] || null;
  const g = extra?.grade;
  const label = g ? gradeLabel(g[0]) : null;
  const split = (v) => (v ? String(v).split("|").filter(Boolean) : []);
  const strengths = split(g?.[2]), weaknesses = split(g?.[3]);
  const row = extra?.row;
  const pulse = extra?.pulse;
  const win = pulse ? (shortDay(pulse.from).split(" ")[0] === shortDay(pulse.to).split(" ")[0] ? `${shortDay(pulse.from)}–${shortDay(pulse.to).split(" ")[1]}` : `${shortDay(pulse.from)}–${shortDay(pulse.to)}`) : "";

  const quotes = [];
  if (mockPick) quotes.push(["mock", `We-Draft.com's fan-driven ${YEAR} NFL mock draft${published ? ` (${published})` : ""} has ${name} (${p.Position}, ${p.School}) going No. ${mockPick.overall} to the ${NFL_TEAMS[mockPick.owner] || mockPick.owner}.`, pickUrl(mockPick.round, mockPick.overall, date)]);
  if (label && row) quotes.push(["grade", `Fans on We-Draft.com grade ${name} as ${/^[aeiou]/i.test(label) ? "an" : "a"} ${label.toLowerCase()} prospect, the No. ${row.cr} player in the ${p.Eligible} class and No. ${row.posRank} at ${p.Position}.`, pageUrl]);
  const list = (a) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`).toLowerCase();
  if (strengths.length && weaknesses.length) quotes.push(["traits", `In their scouting evaluations on We-Draft.com, fans rate ${list(strengths)} as ${name}'s top strengths, and flag ${list(weaknesses)} as the areas he needs to improve.`, pageUrl]);
  if (fan?.n) {
    const top = (fan.t || [])[0];
    quotes.push(["fans", `Fans drafted ${name} ${fmt(fan.n)} times in We-Draft.com's Draft Sim the week of ${win}${fan.adp ? `, at an average of pick ${Math.round(fan.adp)}` : ""}${top ? `, most often for the ${NFL_TEAMS[top[0]] || top[0]}` : ""}.`, mockUrl(date)]);
  }

  const tile = (k, v) => (
    <div key={k} style={{ background: "#f5f7fb", borderRadius: 12, padding: "10px 14px" }}>
      <div style={{ fontSize: 10, fontWeight: 900, color: MUTED, textTransform: "uppercase", letterSpacing: "0.08em" }}>{k}</div>
      <div style={{ fontFamily: FONT, fontSize: 18, marginTop: 2 }}>{v}</div>
    </div>
  );
  return wrap(
    <>
      <header style={{ background: `linear-gradient(120deg, #00305c 0%, ${BLUE} 60%, #1d6fc0 100%)`, color: "#fff", borderRadius: 16, padding: "22px 26px 0", display: "flex", alignItems: "flex-end", gap: 16, minHeight: 170 }}>
        <div style={{ flex: 1, minWidth: 0, paddingBottom: 20 }}>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", textTransform: "uppercase", color: GOLD }}>Prospect snapshot · for writers</div>
          <h1 style={{ fontFamily: FONT, margin: "6px 0 6px", fontSize: 36, textTransform: "uppercase", lineHeight: 1.02 }}>{name}</h1>
          <div style={{ fontSize: 15, fontWeight: 800, opacity: 0.92 }}>{p.Position} · {p.School} · {p.Eligible} class{p.Height ? ` · ${p.Height}` : ""}{p.Weight ? `, ${p.Weight} lb` : ""}</div>
        </div>
        {extra?.photo && <img src={extra.photo} alt="" style={{ width: 210, display: "block", flexShrink: 0 }} />}
      </header>
      <div style={{ height: 4, background: GOLD, borderRadius: 2, margin: "0 12px 18px" }} />

      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", background: "#fff8ea", border: `2px solid ${GOLD}`, borderRadius: 14, padding: "14px 18px", marginBottom: 22 }}>
        <div style={{ flex: "1 1 300px", fontSize: 14, lineHeight: 1.55 }}>
          <b>His full scouting profile:</b> community grade history, fans' scouting reports, measurables and film, at <a href={pageUrl} style={{ color: BLUE, fontWeight: 800 }}>we-draft.com/player/{p.Slug}</a>. Please link it when you cite him.
        </div>
        <CopyButton text={pageUrl} label="Copy his page link" kind="player-link" team={p.Slug} />
        <a href={pageUrl} style={{ background: BLUE, color: "#fff", borderRadius: 999, padding: "6px 14px", fontWeight: 900, fontSize: 12, textDecoration: "none" }}>Open his page ›</a>
      </div>

      <Block title="At a glance">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
          {tile("Community grade", label || "Not graded yet")}
          {tile(`${p.Eligible} class rank`, row ? `No. ${row.cr}` : "—")}
          {tile(`${p.Position} rank`, row ? `No. ${row.posRank} of ${row.posOf}` : "—")}
        </div>
        {(strengths.length > 0 || weaknesses.length > 0) && (
          <div style={{ marginTop: 12 }}>
            {strengths.length > 0 && <TraitRow label="Fans' top strengths" items={strengths} color="#1a7f37" />}
            {weaknesses.length > 0 && <TraitRow label="Fans' top weaknesses" items={weaknesses} color="#b42318" />}
          </div>
        )}
      </Block>

      <Block title="In this week's mock" right={<a href={MAIN} style={{ fontSize: 12, fontWeight: 900, color: BLUE }}>Full mock ›</a>}>
        <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352" }}>Our mock is driven by fan picks in the Draft Sim.</p>
        {mockPick ? (
          <div style={{ background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, padding: "12px 16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ fontFamily: FONT, fontSize: 26, width: 50, textAlign: "center" }}>{mockPick.overall}</div>
              {branding[mockPick.owner]?.Logo1 && <img src={branding[mockPick.owner].Logo1} alt="" style={{ width: 36, height: 36, objectFit: "contain" }} />}
              <div style={{ flex: 1, fontWeight: 900, fontSize: 16 }}>{NFL_TEAMS[mockPick.owner] || mockPick.owner} <span style={{ fontSize: 12, color: MUTED }}>Round {mockPick.round}</span></div>
              <CopyButton text={pickUrl(mockPick.round, mockPick.overall, date)} label="Copy link" kind="player-pick-link" team={mockPick.owner} />
            </div>
            {mockPick.note && <p style={{ margin: "8px 0 0", fontSize: 14, lineHeight: 1.6, color: "#3a4352" }}>{mockPick.note}</p>}
          </div>
        ) : <div style={{ color: MUTED, fontSize: 14 }}>Not in this week&apos;s {YEAR} mock.</div>}
      </Block>

      {extra && (
        <Block title="Graphic">
          <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352", lineHeight: 1.6 }}>Free to use in articles, videos and posts. Keep the We-Draft.com watermark on it.</p>
          <GraphicTile team={p.Slug} cap={playerCaptionOf(p)} url={(small) => playerCardImageUrl(p.id, small, weekId)} width={300} />
        </Block>
      )}

      {fan?.n > 0 && (
        <Block title="What fans did with him this week">
          <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352" }}>Draft Sim picks the week of {win}, the week this mock was built from.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, marginBottom: 10 }}>
            {tile("Times drafted", fmt(fan.n))}
            {tile("Average pick", fan.adp ? Math.round(fan.adp) : "—")}
            {tile("Most often by", fan.t?.[0] ? nick(fan.t[0][0]) : "—")}
          </div>
          {fan.t?.length > 0 && (
            <div style={{ background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, padding: "10px 14px" }}>
              <div style={{ fontSize: 11, fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Teams fans drafted him to</div>
              {fan.t.map(([t, n], i) => (
                <div key={t} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0", borderTop: i ? "1px solid #eef1f5" : "none", fontSize: 14 }}>
                  {branding[t]?.Logo1 && <img src={branding[t].Logo1} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />}
                  <Link to={`/press/${t.toLowerCase()}${search}`} style={{ flex: 1, fontWeight: 800, color: INK, textDecoration: "none" }}>{NFL_TEAMS[t] || t}</Link>
                  <span style={{ fontWeight: 800 }}>{fmt(n)}× · {pct(n, fan.n)}%</span>
                </div>
              ))}
            </div>
          )}
        </Block>
      )}

      {quotes.length > 0 && (
        <Block title="Ready to quote">
          <QuoteList quotes={quotes.map(([kind, text, link]) => [kind, `${text} (Source: We-Draft.com, ${link})`])} team={p.Slug} kindPrefix="player-quote" />
        </Block>
      )}
    </>
  );
}

function TraitRow({ label, items, color }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center", marginBottom: 6 }}>
      <span style={{ fontSize: 11, fontWeight: 900, color, textTransform: "uppercase", letterSpacing: "0.06em", marginRight: 4 }}>{label}</span>
      {items.map((t) => <span key={t} style={{ background: "#f5f7fb", borderRadius: 999, padding: "2px 9px", fontSize: 12, fontWeight: 700, color: "#3a4352" }}>{t}</span>)}
    </div>
  );
}
