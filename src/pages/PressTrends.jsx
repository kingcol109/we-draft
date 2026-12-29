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
import { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { NFL_TEAMS } from "../utils/coachHistory";
import { BLUE, INK, MUTED } from "../components/MockDraftKit";
import {
  SITE, YEAR, mockUrl, pickUrl, fmt, pct, ordinal, nick, POS_NAMES, windowOf, weekDate, weekPublished,
  trendsOf, trendQuotes, picksTable, pctChange, MIN_DRAFTED, TOP_MOVES,
} from "../utils/pressData";
import PressShell, { mockCite, refQuery, useBranding } from "../components/press/PressShell";
import { Block, CopyButton, GREEN, Loading, QuoteList, RED, UpdatedBadge } from "../components/press/PressParts";
import { usePressWeek } from "./PressHome";

const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const posPlural = (pos) => POS_NAMES[pos] || pos;

export default function PressTrends() {
  const branding = useBranding();
  const search = refQuery(useLocation().search);
  const state = usePressWeek();
  const has = !!(state?.week && state.pulse);
  return (
    <PressShell page="trends" team="trends" askTeam="" title="NFL Draft Trends for Writers | We-Draft.com" canonical={`${SITE}/press/trends`} updated={<UpdatedBadge at={state?.week?.publishedAt} />} cite={mockCite(state?.week)} name="Draft trends"
      sections={has ? [["overview", "Overview"], ["fans", "Fans' risers and fallers"], ["drafted", "Most drafted"], ["movers", "Mock movers"], ["positions", "Positions"], ["teams", "Most-simmed teams"]] : []}
      head={{ title: "Draft trends", sub: has ? `Fan picks from ${windowOf(state.pulse)}, and the mock published ${weekPublished(state.week)}, each against the week before` : "Updated every Tuesday" }}>
      {(view) => (!state ? <Loading /> : !has ? <p style={{ color: MUTED }}>This week&apos;s trends aren&apos;t up yet.</p> : <TrendsBody view={view} state={state} branding={branding} search={search} />)}
    </PressShell>
  );
}

function TrendsBody({ view, state, branding, search }) {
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
    <div key={k} style={{ background: "#fff", borderRadius: 12, border: "1px solid #dbe2ec", padding: "12px 14px" }}>
      <div style={{ fontSize: 10, fontWeight: 900, color: MUTED, textTransform: "uppercase", letterSpacing: "0.08em" }}>{k}</div>
      <div style={{ fontWeight: 900, fontSize: 26, marginTop: 2 }}>{v}</div>
      {sub && <div style={{ fontSize: 12, fontWeight: 800, color: MUTED }}>{sub}</div>}
    </div>
  );
  const delta = (n, unit = "") => (n == null ? null : <span style={{ color: n > 0 ? GREEN : n < 0 ? RED : MUTED }}>{n > 0 ? "▲" : n < 0 ? "▼" : "–"} {Math.abs(n)}{unit} vs last week</span>);
  const playerLink = (slug, label) => (slug ? <Link to={`/press/player/${slug}${search}`} style={{ color: INK }}>{label}</Link> : label);
  const row = (key, left, main, sub, right) => (
    <div key={key} style={{ display: "flex", alignItems: "center", gap: 12, background: "#fff", borderRadius: 10, border: "1px solid #dbe2ec", padding: "8px 14px" }}>
      <span style={{ fontWeight: 900, width: 30, textAlign: "center", color: MUTED }}>{left}</span>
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
      {view === "overview" && <Block title="The week in numbers">
        <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(190px, 1fr))`, gap: 8 }}>
          {tile("Draft Sim mocks", fmt(tot.sims), delta(t.simsChange, "%"))}
          {tile("Picks made", fmt(tot.picks), delta(t.picksChange, "%"))}
          {tile("Mocks finished", fmt(tot.completed), tot.sims ? `${pct(tot.completed, tot.sims)}% of those started` : null)}
          {tile("Most-simmed team", t.teams[0] ? nick(t.teams[0].team) : "—", t.teams[0] ? `${fmt(t.teams[0].sims)} mocks` : null)}
        </div>
        <p style={{ margin: "8px 2px 0", fontSize: 12, color: MUTED }}>Draft Sim week {win}, the week this mock was built from. Every class counts toward mocks and picks; the rest is the {YEAR} class.</p>
      </Block>}

      {view === "overview" && quotes.length > 0 && (
        <Block title="Ready to quote">
          <QuoteList quotes={quotes} team="trends" kindPrefix="trend" />
        </Block>
      )}

      {view === "fans" && t.risers.length > 0 && (
        <Block title="Fans' risers">
          <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352" }}>Prospects whose average draft position among Draft Sim users moved up the most from last week (drafted at least {MIN_DRAFTED} times both weeks).</p>
          {list(t.risers.map((x, i) => row(x.id, i + 1, playerLink(x.slug, x.name), `${x.pos} · ${x.school}`, pill(`ADP ${x.was} → ${x.adp}`, GREEN))))}
        </Block>
      )}
      {view === "fans" && t.fallers.length > 0 && (
        <Block title="Fans' fallers">
          <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352" }}>Prospects fans took later than the week before.</p>
          {list(t.fallers.map((x, i) => row(x.id, i + 1, playerLink(x.slug, x.name), `${x.pos} · ${x.school}`, pill(`ADP ${x.was} → ${x.adp}`, RED))))}
        </Block>
      )}

      {view === "drafted" && <Block title="Most drafted this week">
        {list(t.most.map((x, i) => row(x.id, i + 1, playerLink(x.slug, x.name), `${x.pos} · ${x.school}${x.adp ? ` · ADP ${x.adp}` : ""}`,
          <span style={{ display: "flex", alignItems: "center", gap: 12 }}>{x.t?.[0] && teamTag(x.t[0][0])}<span style={{ fontWeight: 900, fontSize: 13, whiteSpace: "nowrap" }}>{fmt(x.n)}×</span></span>)))}
      </Block>}

      {view === "movers" && prevWeek && (t.climbers.length > 0 || t.drops.length > 0) && (
        <Block title="Mock movers" right={(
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

      {view === "movers" && (t.intoR1.length > 0 || t.outOfR1.length > 0) && (
        <Block title="In and out of the first round">
          {list([
            ...t.intoR1.map((x) => row(`i${x.player.id}`, x.overall, playerLink(x.player.Slug, nameOf(x.player)), `${x.player.Position} · ${x.player.School}`,
              <span style={{ display: "flex", alignItems: "center", gap: 12 }}>{teamTag(x.owner)}{pill(x.was ? `In (was No. ${x.was})` : "New to the mock", GREEN)}</span>)),
            ...t.outOfR1.map((x) => row(`o${x.player.id}`, x.overall, playerLink(x.player.Slug, nameOf(x.player)), `${x.player.Position} · ${x.player.School}`,
              pill(x.now ? `Out (now No. ${x.now})` : "Out of the mock", RED))),
          ])}
        </Block>
      )}

      {view === "positions" && <Block title="Positions">
        <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #dbe2ec", padding: "12px 16px" }}>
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
      </Block>}

      {view === "teams" && <Block title="Most-simmed teams">
        <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352" }}>The teams fans ran the most Draft Sim mocks as, {win}. Each links to its writer&apos;s kit.</p>
        {list(t.teams.map((x) => row(x.team, x.rank,
          <Link to={`/press/${x.team.toLowerCase()}${search}`} style={{ color: INK, display: "inline-flex", alignItems: "center", gap: 8 }}>
            {branding[x.team]?.Logo1 && <img src={branding[x.team].Logo1} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />}{NFL_TEAMS[x.team]}
          </Link>,
          x.was ? `${ordinal(x.was)} last week` : "",
          <span style={{ fontWeight: 900, fontSize: 13, whiteSpace: "nowrap" }}>{fmt(x.sims)} mocks{x.wasSims ? <span style={{ color: x.sims >= x.wasSims ? GREEN : RED }}> ({signed(pctChange(x.sims, x.wasSims))}%)</span> : null}</span>)))}
      </Block>}
    </>
  );
}
