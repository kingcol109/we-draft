// src/pages/PressTrends.jsx
//
// /press/trends (user, 2026-12-26): the site's trends this week for draft
// writers in general, not one team: what fans did in the Draft Sim the
// week before this Tuesday's mock, compared with the week before that,
// and how this week's mock moved from last week's. Part of the writers'
// kits (PressKit.jsx): same look, no ads, noindex, copy buttons, quotes
// whose links go to this week's dated mock (it never changes).
//
// Read: config/weeklyMock (via loadWeeklyMockSummary), this week's and
// last week's weeklyMocks docs, and their frozen fan snapshots
// (compSnapshots/weeklyFanPulse_{weekId}). Fan numbers are by player, team
// and position, never "at pick N" (user, 2026-12-21: the order moves).
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { db } from "../firebase";
import { fetchNflBranding } from "../utils/draftProfileData";
import { NFL_TEAMS } from "../utils/coachHistory";
import { BLUE, GOLD, INK, MUTED, CARD_SHADOW, FONT, BODY_FONT, useIsMobile } from "../components/MockDraftKit";
import {
  SITE, YEAR, mockUrl, pickUrl, fmt, pct, ordinal, nick, POS_NAMES, windowOf, weekDate, weekPublished,
  loadPressWeek, trendsOf, trendQuotes, picksTable, pctChange, MIN_DRAFTED, TOP_MOVES,
} from "../utils/pressData";
import { CopyButton, Block, Credit, QuoteList, TopLine } from "./PressKit";

const GREEN = "#1a7f37";
const RED = "#b42318";
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const posPlural = (pos) => POS_NAMES[pos] || pos;

export default function PressTrends() {
  const isMobile = useIsMobile();
  const { search } = useLocation();
  const [branding, setBranding] = useState({});
  const [state, setState] = useState(null);
  useEffect(() => { fetchNflBranding().then(setBranding, () => {}); }, []);
  useEffect(() => {
    let live = true;
    loadPressWeek(db).then((x) => { if (live) setState(x); }, () => { if (live) setState({ week: null }); });
    return () => { live = false; };
  }, []);

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: isMobile ? "14px 12px 60px" : "24px 24px 60px", fontFamily: BODY_FONT, color: INK }}>
      <Helmet>
        <title>NFL Draft Trends for Writers | We-Draft</title>
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href={`${SITE}/press/trends`} />
      </Helmet>
      <TopLine back={<Link to={`/press${search}`} style={{ color: BLUE, textDecoration: "none" }}>‹ Press home</Link>} at={state?.week?.publishedAt} />
      <header style={{ background: `linear-gradient(120deg, #00305c 0%, ${BLUE} 60%, #1d6fc0 100%)`, color: "#fff", borderRadius: 16, padding: isMobile ? "18px 16px" : "26px 28px" }}>
        <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", textTransform: "uppercase", color: GOLD }}>For draft writers</div>
        <h1 style={{ fontFamily: FONT, margin: "6px 0 8px", fontSize: isMobile ? 26 : 36, textTransform: "uppercase", lineHeight: 1.05 }}>This week&apos;s draft trends</h1>
        <div style={{ fontSize: 14, fontWeight: 700, opacity: 0.92, lineHeight: 1.55, maxWidth: 680 }}>
          {state?.pulse ? `What fans drafted in our Draft Sim ${windowOf(state.pulse)}, against the week before, and how the ${YEAR} mock published ${weekPublished(state.week)} moved from last week's. Updated every Tuesday.` : "Updated every Tuesday."}
        </div>
      </header>
      <div style={{ height: 4, background: GOLD, borderRadius: 2, margin: "0 12px 18px" }} />
      <Credit team="trends" isMobile={isMobile} week={state?.week} />
      {!state ? <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Loading…</div>
        : !state.week || !state.pulse ? <div style={{ padding: 40, textAlign: "center", color: MUTED }}>This week&apos;s trends aren&apos;t up yet.</div>
          : <TrendsBody state={state} branding={branding} isMobile={isMobile} search={search} />}
      <p style={{ marginTop: 32, fontSize: 13, color: MUTED, lineHeight: 1.6 }}>
        How the mock and the fan numbers are made, and how to cite them: <Link to="/about" style={{ color: BLUE, fontWeight: 800 }}>About We-Draft.com</Link>.
        Team-by-team data: <Link to={`/press${search}`} style={{ color: BLUE, fontWeight: 800 }}>pick a team</Link>.
      </p>
    </div>
  );
}

function TrendsBody({ state, branding, isMobile, search }) {
  const { week, prevWeek, pulse } = state;
  const date = weekDate(week);
  const published = weekPublished(week);
  const prevPublished = weekPublished(prevWeek);
  const win = windowOf(pulse);
  const t = useMemo(() => trendsOf(state), [state]);
  const quotes = useMemo(() => trendQuotes(state, t), [state, t]);
  const tot = t.tot;
  const nameOf = (pl) => `${pl.First} ${pl.Last}`;
  const moversTable = useMemo(() => picksTable([...t.climbers, ...t.drops].sort((a, b) => a.overall - b.overall), week, { teamCol: true, extra: [{ head: "Last week", cell: (x) => x.was }] }), [t, week]);

  const tile = (k, v, sub) => (
    <div key={k} style={{ background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, padding: "12px 14px" }}>
      <div style={{ fontSize: 10, fontWeight: 900, color: MUTED, textTransform: "uppercase", letterSpacing: "0.08em" }}>{k}</div>
      <div style={{ fontFamily: FONT, fontSize: 26, marginTop: 2 }}>{v}</div>
      {sub && <div style={{ fontSize: 12, fontWeight: 800, color: MUTED }}>{sub}</div>}
    </div>
  );
  const delta = (n, unit = "") => (n == null ? null : <span style={{ color: n > 0 ? GREEN : n < 0 ? RED : MUTED }}>{n > 0 ? "▲" : n < 0 ? "▼" : "–"} {Math.abs(n)}{unit} vs last week</span>);
  const playerLink = (slug, label) => (slug ? <Link to={`/press/player/${slug}${search}`} style={{ color: INK }}>{label}</Link> : label);
  const row = (key, left, main, sub, right) => (
    <div key={key} style={{ display: "flex", alignItems: "center", gap: 12, background: "#fff", borderRadius: 10, boxShadow: CARD_SHADOW, padding: "8px 14px" }}>
      <span style={{ fontFamily: FONT, width: 30, textAlign: "center", color: MUTED }}>{left}</span>
      <span style={{ flex: 1, minWidth: 0, fontWeight: 900 }}>{main} {sub && <span style={{ fontWeight: 700, fontSize: 12, color: MUTED }}>{sub}</span>}</span>
      {right}
    </div>
  );
  const list = (items) => <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{items}</div>;
  const pill = (text, color) => <span style={{ fontSize: 13, fontWeight: 900, color, whiteSpace: "nowrap" }}>{text}</span>;
  const teamTag = (abbr) => (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 800, color: MUTED, whiteSpace: "nowrap" }}>
      {branding[abbr]?.Logo1 && <img src={branding[abbr].Logo1} alt="" style={{ width: 20, height: 20, objectFit: "contain" }} />}{nick(abbr)}
    </span>
  );
  const posRows = Object.entries(t.fanPos).filter(([k]) => POS_NAMES[k]).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <Block title="The week in numbers" isMobile={isMobile}>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? 2 : 4}, minmax(0, 1fr))`, gap: 8 }}>
          {tile("Draft Sim mocks", fmt(tot.sims), delta(t.simsChange, "%"))}
          {tile("Picks made", fmt(tot.picks), delta(t.picksChange, "%"))}
          {tile("Mocks finished", fmt(tot.completed), tot.sims ? `${pct(tot.completed, tot.sims)}% of those started` : null)}
          {tile("Most-simmed team", t.teams[0] ? nick(t.teams[0].team) : "—", t.teams[0] ? `${fmt(t.teams[0].sims)} mocks` : null)}
        </div>
        <p style={{ margin: "8px 2px 0", fontSize: 12, color: MUTED }}>Draft Sim week {win}, the week this mock was built from. Every class counts toward mocks and picks; the rest is the {YEAR} class.</p>
      </Block>

      {quotes.length > 0 && (
        <Block title="Ready to quote" isMobile={isMobile}>
          <QuoteList quotes={quotes} team="trends" kindPrefix="trend" />
        </Block>
      )}

      {t.risers.length > 0 && (
        <Block title="Fans' risers" isMobile={isMobile}>
          <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352" }}>Prospects whose average draft position among Draft Sim users moved up the most from last week (drafted at least {MIN_DRAFTED} times both weeks).</p>
          {list(t.risers.map((x, i) => row(x.id, i + 1, playerLink(x.slug, x.name), `${x.pos} · ${x.school}`, pill(`ADP ${x.was} → ${x.adp}`, GREEN))))}
        </Block>
      )}
      {t.fallers.length > 0 && (
        <Block title="Fans' fallers" isMobile={isMobile}>
          <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352" }}>Prospects fans took later than the week before.</p>
          {list(t.fallers.map((x, i) => row(x.id, i + 1, playerLink(x.slug, x.name), `${x.pos} · ${x.school}`, pill(`ADP ${x.was} → ${x.adp}`, RED))))}
        </Block>
      )}

      <Block title="Most drafted this week" isMobile={isMobile}>
        {list(t.most.map((x, i) => row(x.id, i + 1, playerLink(x.slug, x.name), `${x.pos} · ${x.school}${x.adp ? ` · ADP ${x.adp}` : ""}`,
          <span style={{ display: "flex", alignItems: "center", gap: 12 }}>{x.t?.[0] && teamTag(x.t[0][0])}<span style={{ fontWeight: 900, fontSize: 13, whiteSpace: "nowrap" }}>{fmt(x.n)}×</span></span>)))}
      </Block>

      {prevWeek && (t.climbers.length > 0 || t.drops.length > 0) && (
        <Block title="Mock movers" isMobile={isMobile} right={(
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            <CopyButton text={moversTable.plain} html={moversTable.html} label="Copy as a table" kind="trend-movers-table" team="trends" />
            <a href={mockUrl(date)} style={{ fontSize: 12, fontWeight: 900, color: BLUE }}>This week&apos;s mock ›</a>
          </span>
        )}>
          <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352" }}>The biggest moves in the top {TOP_MOVES} picks from the {prevPublished} mock to the {published} mock.</p>
          {list(t.climbers.map((x) => row(`c${x.player.id}`, x.overall, playerLink(x.player.Slug, nameOf(x.player)), `${x.player.Position} · ${x.player.School}`,
            <span style={{ display: "flex", alignItems: "center", gap: 12 }}>{teamTag(x.owner)}{pill(`No. ${x.was} → ${x.overall}`, GREEN)}<CopyButton text={pickUrl(x.round, x.overall, date)} label="Link" kind="trend-mover-link" team="trends" /></span>)))}
          {t.drops.length > 0 && <div style={{ height: 10 }} />}
          {list(t.drops.map((x) => row(`d${x.player.id}`, x.overall, playerLink(x.player.Slug, nameOf(x.player)), `${x.player.Position} · ${x.player.School}`,
            <span style={{ display: "flex", alignItems: "center", gap: 12 }}>{teamTag(x.owner)}{pill(`No. ${x.was} → ${x.overall}`, RED)}<CopyButton text={pickUrl(x.round, x.overall, date)} label="Link" kind="trend-mover-link" team="trends" /></span>)))}
        </Block>
      )}

      {(t.intoR1.length > 0 || t.outOfR1.length > 0) && (
        <Block title="In and out of the first round" isMobile={isMobile}>
          {list([
            ...t.intoR1.map((x) => row(`i${x.player.id}`, x.overall, playerLink(x.player.Slug, nameOf(x.player)), `${x.player.Position} · ${x.player.School}`,
              <span style={{ display: "flex", alignItems: "center", gap: 12 }}>{teamTag(x.owner)}{pill(x.was ? `In (was No. ${x.was})` : "New to the mock", GREEN)}</span>)),
            ...t.outOfR1.map((x) => row(`o${x.player.id}`, x.overall, playerLink(x.player.Slug, nameOf(x.player)), `${x.player.Position} · ${x.player.School}`,
              pill(x.now ? `Out (now No. ${x.now})` : "Out of the mock", RED))),
          ])}
        </Block>
      )}

      <Block title="Positions" isMobile={isMobile}>
        <div style={{ background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, padding: "12px 16px" }}>
          <div style={{ display: "flex", fontSize: 11, fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.08em", paddingBottom: 6 }}>
            <span style={{ flex: 1 }}>Position</span>
            <span style={{ width: 150, textAlign: "right" }}>Mock round 1</span>
            <span style={{ width: 190, textAlign: "right" }}>Fans&apos; picks</span>
          </div>
          {posRows.map(([k, n]) => {
            const now = t.r1Now[k] || 0, was = t.r1Was ? t.r1Was[k] || 0 : null;
            return (
              <div key={k} style={{ display: "flex", alignItems: "center", padding: "6px 0", borderTop: "1px solid #eef1f5", fontSize: 14 }}>
                <span style={{ flex: 1, fontWeight: 900 }}>{k} <span style={{ fontWeight: 700, fontSize: 12, color: MUTED }}>{posPlural(k)}</span></span>
                <span style={{ width: 150, textAlign: "right", fontWeight: 800 }}>{now}{was != null && was !== now && <span style={{ fontSize: 12, color: now > was ? GREEN : RED }}> ({signed(now - was)})</span>}</span>
                <span style={{ width: 190, textAlign: "right", fontWeight: 800 }}>{pct(n, t.fanTotal)}%</span>
              </div>
            );
          })}
        </div>
      </Block>

      <Block title="Most-simmed teams" isMobile={isMobile}>
        <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352" }}>The teams fans ran the most Draft Sim mocks as, {win}. Each links to its writer&apos;s kit.</p>
        {list(t.teams.map((x) => row(x.team, x.rank,
          <Link to={`/press/${x.team.toLowerCase()}${search}`} style={{ color: INK, display: "inline-flex", alignItems: "center", gap: 8 }}>
            {branding[x.team]?.Logo1 && <img src={branding[x.team].Logo1} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />}{NFL_TEAMS[x.team]}
          </Link>,
          x.was ? `${ordinal(x.was)} last week` : "",
          <span style={{ fontWeight: 900, fontSize: 13, whiteSpace: "nowrap" }}>{fmt(x.sims)} mocks{x.wasSims ? <span style={{ color: x.sims >= x.wasSims ? GREEN : RED }}> ({signed(pctChange(x.sims, x.wasSims))}%)</span> : null}</span>)))}
      </Block>
    </>
  );
}
