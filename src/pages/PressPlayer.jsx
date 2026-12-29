// src/pages/PressPlayer.jsx
//
// /press/player/{slug}: a prospect for writers (user, 2026-12-26) — his
// community grade and ranks, where he goes in this week's mock, and what fans
// do with him in the Draft Sim, this week beside all time (user, 2026-12-29:
// "show this week as well as start of the sim"). Points to his full page
// (/player/{slug}). Community data only (never PFF).
//
// This week: compSnapshots/weeklyFanPulse_{weekId}, frozen with the mock (2027
// only). All time: compSnapshots/simPlayers_{year}, every pick since the
// counting began, rebuilt every 3 hours.
import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { doc, getDoc, getDocs, collection, query, where, limit } from "firebase/firestore";
import { db } from "../firebase";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { gradeLabel } from "../utils/gradeScale";
import { NFL_TEAMS } from "../utils/coachHistory";
import { loadWeeklyMockSummary } from "../utils/weeklyMockNews";
import { SITE, YEAR, MAIN, SIM_SINCE_TEXT, fmt, pct, share, ordinal, windowOf, weekDate, weekPublished, mockUrl, pickUrl, playerCaptionOf, loadSimPlayers, rankByCount, traitsOf, traitsQuote } from "../utils/pressData";
import { playerCardImageUrl } from "../components/FirstPickGraphic";
import { BLUE, INK, MUTED } from "../components/MockDraftKit";
import PressShell, { refQuery, useBranding } from "../components/press/PressShell";
import { Block, CopyButton, GREEN, GraphicTile, Loading, Logo, QuoteList, RED, Stat, Stats, Table, UpdatedBadge, card } from "../components/press/PressParts";

const most = (n) => (n ? `${n === 1 ? "" : `${ordinal(n)}-`}most` : "");

export default function PressPlayer() {
  const { slug } = useParams();
  const ref = refQuery(useLocation().search);
  const branding = useBranding();
  const [p, setP] = useState(undefined);
  const [x, setX] = useState(null); // { weekId, week, pulse, sim, row, grade, photo }
  useEffect(() => {
    let live = true;
    setP(undefined); setX(null);
    (async () => {
      const snap = await getDocs(query(collection(db, "players"), where("Slug", "==", slug), limit(1)));
      if (!live) return;
      if (snap.empty) { setP(null); return; }
      const pl = { id: snap.docs[0].id, ...snap.docs[0].data() };
      setP(pl);
      const summary = await loadWeeklyMockSummary(YEAR).catch(() => null);
      const get = (path) => getDoc(doc(db, ...path)).then((s) => (s.exists() ? s.data() : null)).catch(() => null);
      const [week, pulse, sim, cls, grades, photo] = await Promise.all([
        summary?.weekId ? get(["weeklyMocks", summary.weekId]) : null,
        summary?.weekId ? get(["compSnapshots", `weeklyFanPulse_${summary.weekId}`]) : null,
        pl.Eligible ? loadSimPlayers(db, pl.Eligible) : null,
        getSiteSnapshot(`class_${pl.Eligible}_${pl.Position}`).catch(() => null),
        getSiteSnapshot("_grades").catch(() => null),
        get(["playerPhotos", pl.id]),
      ]);
      if (!live) return;
      const rows = cls?.rows || [];
      const at = rows.findIndex((r) => r.i === pl.id);
      setX({ weekId: summary?.weekId || "", week, pulse, sim, row: at >= 0 ? { ...rows[at], posRank: at + 1, posOf: rows.length } : null, grade: grades?.rows?.[pl.id] || null, photo: photo?.headshot?.url || "" });
    })().catch(() => live && setP(null));
    return () => { live = false; };
  }, [slug]);

  const pageUrl = `${SITE}/player/${slug}`;
  const shell = { page: "prospects", canonical: `${SITE}/press/player/${slug}`, updated: <UpdatedBadge at={x?.week?.publishedAt} /> };
  if (!p) return <PressShell {...shell} title="Prospect for Writers | We-Draft.com" head={{ title: p === null ? "No prospect at this address" : "Loading…" }}>{() => (p === null ? <p>Search for him at the top, or <Link to={`/press/prospects${ref}`} style={{ color: BLUE, fontWeight: 800 }}>see everyone in this week&apos;s mock</Link>.</p> : <Loading />)}</PressShell>;

  const name = `${p.First} ${p.Last}`;
  const mine = String(p.Eligible) === YEAR; // the mock and the weekly numbers are this class's
  const mockPick = (x?.week?.picks || []).find((k) => k.player?.id === p.id) || null;
  const date = weekDate(x?.week);
  const published = weekPublished(x?.week);
  const win = windowOf(x?.pulse);
  const g = x?.grade;
  const label = g ? gradeLabel(g[0]) : null;
  const { strengths, weaknesses } = traitsOf(g);
  const row = x?.row;
  const wk = mine ? x?.pulse?.players?.[p.id] : null;
  const all = x?.sim?.players?.[p.id] || null;
  const wkRank = wk?.n ? rankByCount(x.pulse.players, p.id) : null;
  const allRank = all?.n ? rankByCount(x.sim.players, p.id) : null;
  const teamName = (t) => NFL_TEAMS[t] || t;
  const teamsOf = (list, of) => (list || []).map(([t, n]) => ({ t, n, share: share(n, of) }));
  const wkTeams = teamsOf(wk?.t, wk?.n);
  const allTeams = teamsOf((all?.t || []).map((k) => [k.t, k.n]), all?.n);

  const quotes = [];
  if (mockPick) quotes.push(["mock", `We-Draft.com's fan-driven ${YEAR} NFL mock draft${published ? ` (${published})` : ""} has ${name} (${p.Position}, ${p.School}) going No. ${mockPick.overall} to the ${teamName(mockPick.owner)}.`, pickUrl(mockPick.round, mockPick.overall, date), "This week's mock"]);
  if (label && row) quotes.push(["grade", `Fans on We-Draft.com grade ${name} as ${/^[aeiou]/i.test(label) ? "an" : "a"} ${label.toLowerCase()} prospect, the No. ${row.cr} player in the ${p.Eligible} class and No. ${row.posRank} at ${p.Position}.`, pageUrl, "Grade and rank"]);
  const traits = traitsQuote(name, slug, g);
  if (traits) quotes.push(traits);
  if (wk?.n) quotes.push(["fans", `Fans drafted ${name} ${fmt(wk.n)} ${wk.n === 1 ? "time" : "times"} in We-Draft.com's Draft Sim the week of ${win}${wk.adp ? `, at an average of pick ${Math.round(wk.adp)}` : ""}${wkTeams[0] ? `, most often for the ${teamName(wkTeams[0].t)}` : ""}.`, mockUrl(date), "Draft Sim, this week"]);
  if (all?.n >= 20) quotes.push(["fans-all", `Since ${SIM_SINCE_TEXT}, fans have drafted ${name} ${fmt(all.n)} times in We-Draft.com's Draft Sim${allRank <= 50 ? `, the ${most(allRank)} of any ${p.Eligible} prospect` : ""}${all.avg ? `, at an average of pick ${Math.round(all.avg)}` : ""}${allTeams[0] ? `. The ${teamName(allTeams[0].t)} have taken him most often (${allTeams[0].share} of the time)` : ""}.`, pageUrl, "Draft Sim, all time"]);
  if (wk?.n >= 15 && all?.n >= 60 && wk.adp && all.avg && Math.abs(Math.round(wk.adp) - Math.round(all.avg)) >= 3) {
    const up = wk.adp < all.avg;
    quotes.push(["trend", `${name} is going ${up ? "earlier" : "later"} with fans: an average of pick ${Math.round(wk.adp)} in We-Draft.com's Draft Sim the week of ${win}, against pick ${Math.round(all.avg)} since ${SIM_SINCE_TEXT}.`, pageUrl, "Trend"]);
  }

  const simRows = [
    ["Times drafted", wk?.n ? fmt(wk.n) : !mine && all?.w ? fmt(all.w) : "—", all?.n ? fmt(all.n) : "—"],
    [`Rank among ${p.Eligible} prospects`, wkRank ? ordinal(wkRank) : "—", allRank ? ordinal(allRank) : "—"],
    ["Average pick", wk?.adp ? Math.round(wk.adp) : "—", all?.avg ? Math.round(all.avg) : "—"],
    ["Drafted most by", wkTeams[0] ? `${teamName(wkTeams[0].t)} (${wkTeams[0].share})` : "—", allTeams[0] ? `${teamName(allTeams[0].t)} (${allTeams[0].share})` : "—"],
  ];
  const wkHead = mine ? `This week${win ? ` (${win})` : ""}` : "Last 7 days";
  const allHead = `Since ${SIM_SINCE_TEXT}`;
  const compare = <Table cols={[{ k: "m", label: "Draft Sim", strong: true }, { k: "w", label: wkHead, num: true }, { k: "a", label: allHead, num: true }]} rows={simRows.map(([m, w, a]) => ({ key: m, cells: { m, w, a } }))} />;
  const teamTable = (list) => <Table cols={[{ k: "i", label: "#" }, { k: "t", label: "Team", strong: true }, { k: "n", label: "Times", num: true }, { k: "s", label: "Share of his picks", num: true }]} rows={list.map((k, i) => ({ key: k.t, cells: { i: i + 1, t: <Link to={`/press/${k.t.toLowerCase()}${ref}`} style={{ color: INK, display: "inline-flex", alignItems: "center", gap: 10 }}><Logo src={branding[k.t]?.Logo1} />{teamName(k.t)}</Link>, n: fmt(k.n), s: `${k.share}` } }))} />;
  const hasSim = !!(wk?.n || all?.n);
  const noSim = <p style={{ color: MUTED }}>Fans haven&apos;t drafted him in our Draft Sim.</p>;
  const cite = {
    plain: `Source: We-Draft.com ${name} profile (${pageUrl})`, html: `Source: <a href="${pageUrl}">We-Draft.com ${name} profile</a>`,
    about: <>Please credit <b>We-Draft.com</b> and link to <a href={pageUrl} style={{ color: BLUE, fontWeight: 800 }}>his page</a>. Quotes about the mock link to {published ? `the ${published} mock` : "this week's mock"}, which never changes.</>,
    more: <CopyButton text={pageUrl} label="Copy his page link" kind="player-link" team={slug} />,
  };
  return (
    <PressShell key={slug} {...shell} team={slug} askTeam="" name={name} title={`${name} Draft Data for Writers | We-Draft.com`} cite={cite}
      sections={x ? [["overview", "Overview"], ["quotes", `Quotes (${quotes.length})`], ["sim", "Draft Sim numbers"], ["graphic", "Graphic"]] : []}
      head={{ title: name, sub: `${p.Position} · ${p.School} · ${p.Eligible} class${p.Height ? ` · ${p.Height}` : ""}${p.Weight ? `, ${p.Weight} lb` : ""}`, photo: x?.photo }}>
      {(view, go, toView) => {
        if (!x) return <Loading />;
        if (view === "sim") {
          const rounds = (all?.r || []).slice(0, 7);
          const of = rounds.reduce((a, n) => a + n, 0);
          return hasSim ? (
            <>
              <Block title="This week and all time">{compare}</Block>
              {wkTeams.length > 0 && <Block title={`Who took him, ${win}`} note="The three teams fans drafted him to most.">{teamTable(wkTeams)}</Block>}
              {allTeams.length > 0 && <Block title={`Who took him, since ${SIM_SINCE_TEXT}`}>{teamTable(allTeams)}</Block>}
              {of > 0 && <Block title={`Which round, since ${SIM_SINCE_TEXT}`}><Table cols={[{ k: "r", label: "Round", strong: true }, { k: "n", label: "Times", num: true }, { k: "s", label: "Share of his picks", num: true }]} rows={rounds.map((n, i) => ({ key: i, n, cells: { r: `Round ${i + 1}`, n: fmt(n), s: `${pct(n, of)}%` } })).filter((k) => k.n > 0)} /></Block>}
            </>
          ) : noSim;
        }
        if (view === "quotes") return <Block title="Ready to quote">{quotes.length ? <QuoteList quotes={quotes.map(([kind, text, link, l]) => [kind, `${text} (Source: We-Draft.com, ${link})`, "", l])} team={slug} kindPrefix="player-quote" /> : <p style={{ color: MUTED }}>There isn&apos;t enough on him to quote yet.</p>}</Block>;
        if (view === "graphic") return <Block title="Graphic" note="Free to use in articles, videos and posts. Keep the We-Draft.com mark on it."><GraphicTile team={slug} cap={playerCaptionOf(p)} url={(small) => playerCardImageUrl(p.id, small, x.weekId)} width={340} /></Block>;
        return (
          <>
            <Stats>
              <Stat label="Community grade" value={label || "Not graded yet"} />
              <Stat label={`${p.Eligible} class rank`} value={row?.cr ? `No. ${row.cr}` : "—"} />
              <Stat label={`${p.Position} rank`} value={row ? `No. ${row.posRank}` : "—"} sub={row && `of ${row.posOf}`} />
              {mine && <Stat label="This week's mock" value={mockPick ? `No. ${mockPick.overall}` : "Not in it"} sub={mockPick && `${teamName(mockPick.owner)}, round ${mockPick.round}`} />}
            </Stats>
            <Block title="What fans do with him" right={hasSim && <Link to={toView("sim")} style={{ color: BLUE, fontWeight: 900, fontSize: 13, textDecoration: "none" }}>By team and round ›</Link>}>{hasSim ? compare : noSim}</Block>
            {(strengths.length > 0 || weaknesses.length > 0) && (
              <Block title="Fans' scouting report">
                <div style={{ ...card, padding: "12px 14px", fontSize: 15, lineHeight: 1.7 }}>
                  {strengths.length > 0 && <div><b style={{ color: GREEN }}>Strengths:</b> {strengths.join(", ")}</div>}
                  {weaknesses.length > 0 && <div><b style={{ color: RED }}>Weaknesses:</b> {weaknesses.join(", ")}</div>}
                </div>
              </Block>
            )}
            {mockPick?.note && (
              <Block title="Why the mock has him there" right={<span style={{ display: "flex", gap: 10, alignItems: "center" }}><CopyButton text={pickUrl(mockPick.round, mockPick.overall, date)} label="Copy link to the pick" kind="player-pick-link" team={mockPick.owner} /><a href={MAIN} style={{ fontSize: 13, fontWeight: 900, color: BLUE }}>Full mock ›</a></span>}>
                <p style={{ ...card, margin: 0, padding: "12px 14px", fontSize: 14, lineHeight: 1.65 }}>{mockPick.note}</p>
              </Block>
            )}
            <p style={{ margin: 0, fontSize: 14 }}>His full scouting profile, with grade history, measurables and film: <a href={pageUrl} style={{ color: BLUE, fontWeight: 800 }}>we-draft.com/player/{slug}</a></p>
          </>
        );
      }}
    </PressShell>
  );
}
