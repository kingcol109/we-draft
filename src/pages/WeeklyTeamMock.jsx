// src/pages/WeeklyTeamMock.jsx
//
// /mocks/{team} (/mocks/nyj) — one team's picks in the site's official
// Weekly Mock (utils/draftSim/weeklyMock.js; published from Admin → Mock
// Draft → Weekly Mock). Each pick shows, underneath, what the same pick —
// its original team and round, since the number moves with the order —
// was in the week before, with last week's number. Each trade the team
// made is a graphic in draft order, where it happened (TradeCard) — at the
// pick that changed hands, even one it traded away and never made, with
// who went there — so the page tells the story. The sim comes after its
// first round for anyone who'd draft it differently, then a trade recap
// (one card: every pick it got, then every pick it gave up) and "What
// changed this week?". The header reads like an article's (MockDraftKit's
// ArticleHero); the left rail (phones: the bottom)
// goes to every other team's page. Each pick is the mock card without the
// team name — the player's college logo instead, and a View more link to
// his page. Each class with a Weekly Mock has its own page — 2027's at
// /mocks/{team}, the next class's at /mocks/{team}/2028 (`year`) — with a
// switch between them in the header. Reads: the class's summary (config,
// cached — it names this week's and last week's weeklyMocks docs), those
// two docs, and the other classes' summaries for the switch (a player the
// editor swapped in, with no saved logo, costs his position's class snapshot).
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import AdSlot from "../ads/AdSlot";
import { homageRetired, useAdsState } from "../ads/adRuntime";
import { collection, doc, getDoc, getDocs, query, where, documentId } from "firebase/firestore";
import { Helmet } from "react-helmet-async";
import { db } from "../firebase";
import LoadingSpinner from "../components/LoadingSpinner";
import WdLogo from "../assets/Logo2.png";
import { fetchNflBranding } from "../utils/draftProfileData";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import { teamWeek, teamChanges } from "../utils/draftSim/weeklyMock";
import { teamUdfaClass } from "../utils/draftSim/weeklyUdfa";
import {
  weeklyMockDate, weeklyMockHref, weeklyYearHref, loadWeeklyMockSummary, WEEKLY_YEARS, MAIN_WEEKLY_YEAR, hasTeamPages,
  isWeekDate, weekDateOf, weeklyTeamWeekHref, weeklyWeekHref,
} from "../utils/weeklyMockNews";
import { WEEKLY_ROUNDS_BY_YEAR } from "../utils/draftSim/weeklyMock";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { textOn } from "../utils/teamColors";
import { PickRow, CardPickRow, usePickHash, pickAnchor, pickLitStyle } from "./ViewMock";
import { useFanPulse, FanPulseStats, FanPickPanel, fanLive, introLead, introPreview } from "../components/WeeklyFanPulse";
import ShareLinkButton from "../components/ShareLinkButton";
import MockPickVideo, { usePickVideo } from "../components/MockPickVideo";
import PickVideoButton, { useVideoPlay } from "../components/PickVideoButton";
import PlayerVideoPlayer from "../components/player/PlayerVideoPlayer";
import { useClassVideo } from "../utils/video/classVideosData";
import { videoTestOn } from "../utils/mediavineVideo";
import PickVotes, { pickVoteKey, loadPickVotes } from "../components/PickVotes";
import { useFirstPickGraphic } from "../components/FirstPickGraphic";
import { FLIP_CSS, loadScoutBacks, teamTheme } from "../components/ScoutCard";
import {
  BLUE, GOLD, CARD_SHADOW, BODY_FONT, MOCK_CARD_CSS, useIsMobile, MockPageShell, ArticleHero, WeeklyByline, MakeYourOwnBanner, TradeCard, tradeChip,
  Breadcrumbs, breadcrumbLd, SITE_PUBLISHER, TeamMocksRail, TeamMocksMenu, WeeklyYearSwitch, PhoneAd,
} from "../components/MockDraftKit";

const playerText = (p) => (p ? `${p.First} ${p.Last}, ${[p.Position, p.School].filter(Boolean).join(", ")}` : "no selection");
// A team whose header looks better off its branding colors: { c1, c2 (the
// background), ink (text), accent (date badge, kicker, bottom edge),
// lightWordmark (the other wordmark — Wordmark, not WordmarkDark) }.
const HERO_LOOKS = {
  PIT: { c1: "#101820", c2: "#101820", ink: "#ffffff", accent: "#FFB612" },
};
const NUMBER_WORDS = { 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven" };

// A class's latest two published weeks, newest first: by the ids its
// summary names, or — a summary from before it named them — every week of
// the class (no composite index needed), sorted here.
// preview: the fan preview's run (compSnapshots/weeklyMockPreview_{year})
// as the newest week, the published one as the week before it.
// week ("YYYY-MM-DD"): the week published that day and the one before it.
async function loadWeeks(year, preview = false, week = "") {
  if (week) {
    const snap = await getDocs(query(collection(db, "weeklyMocks"), where("year", "==", String(year))));
    const all = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((w) => w.publishedAt)
      .sort((a, b) => b.publishedAt.toMillis() - a.publishedAt.toMillis());
    const hit = all.find((w) => weekDateOf(w.publishedAt) === week);
    const before = hit && all.find((w) => weekDateOf(w.publishedAt) < week);
    return [hit, before].filter(Boolean);
  }
  const summary = await loadWeeklyMockSummary(year);
  if (preview) {
    const [p, cur] = await Promise.all([
      getDoc(doc(db, "compSnapshots", `weeklyMockPreview_${year}`)),
      summary?.weekId ? getDoc(doc(db, "weeklyMocks", summary.weekId)) : null,
    ]);
    if (p.exists()) return [{ id: `preview_${year}`, ...p.data() }, ...(cur?.exists() ? [{ id: cur.id, ...cur.data() }] : [])];
  }
  if (summary?.weekId) {
    const ids = [summary.weekId, summary.prevWeekId].filter(Boolean);
    const snaps = await Promise.all(ids.map((id) => getDoc(doc(db, "weeklyMocks", id))));
    return snaps.filter((s) => s.exists() && s.data().publishedAt).map((s) => ({ id: s.id, ...s.data() }));
  }
  const snap = await getDocs(query(collection(db, "weeklyMocks"), where("year", "==", String(year))));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((w) => w.publishedAt)
    .sort((a, b) => b.publishedAt.toMillis() - a.publishedAt.toMillis()).slice(0, 2);
}

// Phones' ad goes after this many rounds of the team's picks.
const PHONE_AD_ROUND = 3;

// fanPreview (user, 2026-12-21 — /mocks-preview/{year}/{team}): the fan-
// powered rebrand, as on the full mock (components/WeeklyFanPulse.jsx); noindex.
// ?week=YYYY-MM-DD (user, 2026-12-29 — the header's "Last week" link): the
// page as that week's mock had it; its canonical is the current page.
export default function WeeklyTeamMock(props) {
  const { search } = useLocation();
  const asked = new URLSearchParams(search).get("week") || "";
  const week = !props.fanPreview && isWeekDate(asked) ? asked : "";
  return <TeamMockPage key={week} {...props} week={week} />;
}

function TeamMockPage({ team, year = MAIN_WEEKLY_YEAR, fanPreview = false, week = "" }) {
  // Only the query changes between weeks, so the page goes back to its top here.
  useEffect(() => { if (week) window.scrollTo(0, 0); }, [week]);
  const isMobile = useIsMobile();
  const [weeks, setWeeks] = useState(null);
  // Whether the side column is up (MockPageShell onRails) — the pick video goes there, else under the first pick.
  const [railsUp, setRailsUp] = useState(false);
  const [teams, setTeams] = useState(null);
  // Which classes have a published Weekly Mock, for the switch: { [year]: bool }.
  const [classes, setClasses] = useState(null);

  useEffect(() => { fetchNflBranding().then(setTeams).catch(() => setTeams({})); }, []);
  // The fan-powered page: the preview, or a newest week published after the
  // launch (fanLive) — the week up at launch keeps the old look.
  const fan = fanPreview || fanLive(weeks?.[0]?.publishedAt);
  const pulse = useFanPulse(weeks?.[0]?.id || "", fan);
  useEffect(() => {
    loadWeeks(year, fanPreview, week).then(setWeeks).catch((e) => { console.error(e); setWeeks([]); });
  }, [year, fanPreview, week]);
  useEffect(() => {
    Promise.all(WEEKLY_YEARS.map((y) => loadWeeklyMockSummary(y))).then((all) => setClasses(Object.fromEntries(WEEKLY_YEARS.map((y, i) => [y, !!all[i]]))));
  }, []);
  // College logos the picks don't carry, from their positions' class snapshots.
  const [logos, setLogos] = useState({});
  useEffect(() => {
    const missing = (weeks?.[0]?.picks || []).filter((p) => p.owner === team && p.player && !p.player.logo).map((p) => p.player);
    if (!missing.length) return undefined;
    let live = true;
    const year = weeks[0].year;
    Promise.all([...new Set(missing.map((p) => p.Position))].map((pos) => getSiteSnapshot(`class_${year}_${pos}`).catch(() => null))).then((docs) => {
      if (!live) return;
      const map = {};
      docs.forEach((d) => {
        (d?.rows || []).forEach((r) => { if (r.lg) map[r.i] = r.lg; });
        Object.entries(d?.hidden || {}).forEach(([id, h]) => { if (h.lg) map[id] = h.lg; });
      });
      setLogos(map);
    });
    return () => { live = false; };
  }, [weeks, team]);

  // Dark-background school logos for the class recap card, by school name —
  // LogoBlack, else LogoDark, else Logo1 (the Draft Sim's order).
  const [darkLogos, setDarkLogos] = useState({});
  useEffect(() => {
    const names = [...new Set((weeks?.[0]?.picks || []).filter((p) => p.owner === team && p.player?.School).map((p) => p.player.School))];
    if (!names.length) return undefined;
    let live = true;
    const chunks = [];
    for (let i = 0; i < names.length; i += 30) chunks.push(names.slice(i, i + 30));
    Promise.all(chunks.map((c) => getDocs(query(collection(db, "schools"), where("School", "in", c))).catch(() => null))).then((snaps) => {
      if (!live) return;
      const map = {};
      snaps.forEach((snap) => snap?.docs.forEach((d) => { const x = d.data(); const lg = x.LogoBlack || x.LogoDark || x.Logo1; if (lg) map[x.School] = lg; }));
      setDarkLogos(map);
    });
    return () => { live = false; };
  }, [weeks, team]);

  // Headshots for the team's picks (playerPhotos/{playerId}.headshot, Admin
  // → Content → Photos): { [playerId]: url }, 30 ids a query. A pick
  // without one keeps his college logo.
  const [headshots, setHeadshots] = useState({});
  // …and from the same read, who has a First Pick shot placed ({ [id]: true },
  // null until it's in) and their ESPN ids (the cards' season lines).
  const [graphicIds, setGraphicIds] = useState(null);
  const [espnIds, setEspnIds] = useState({});
  useEffect(() => {
    const ids = [...new Set((weeks?.[0]?.picks || []).filter((p) => p.owner === team && p.player?.id).map((p) => p.player.id))];
    if (!ids.length) return undefined;
    let live = true;
    const chunks = [];
    for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
    Promise.all(chunks.map((c) => getDocs(query(collection(db, "playerPhotos"), where(documentId(), "in", c))).catch(() => null))).then((snaps) => {
      if (!live) return;
      const map = {};
      const graphics = {};
      const espn = {};
      snaps.forEach((snap) => snap?.docs.forEach((d) => {
        const ph = d.data();
        if (ph.headshot?.url) map[d.id] = ph.headshot.url;
        if (ph.headshot?.espnId) espn[d.id] = ph.headshot.espnId;
        if ((ph.action || []).some((a) => a?.url && a.firstPick)) graphics[d.id] = true;
      }));
      setHeadshots(map);
      setGraphicIds(graphics);
      setEspnIds(espn);
    });
    return () => { live = false; };
  }, [weeks, team]);

  // The card picks (ViewMock.js CardPickRow — his graphic, flipping to his
  // scouting report): the team's first-round picks, or its first pick when
  // it has none in the first round — each with a placed shot. A card that
  // isn't the team's first pick draws its graphic by its number (notFirst).
  const cardSlots = useMemo(() => {
    const mine = (weeks?.[0] ? teamWeek(weeks[0], null, team).picks : []).filter((p) => p.player?.id).sort((a, b) => a.overall - b.overall);
    if (!graphicIds || !mine.length) return new Map();
    const chosen = mine.some((p) => p.round === 1) ? mine.filter((p) => p.round === 1) : [mine[0]];
    return new Map(chosen.filter((p) => graphicIds[p.player.id]).map((p) => [p.slot, { notFirst: p !== mine[0] }]));
  }, [weeks, team, graphicIds]);
  // Their backs' data (ScoutCard.jsx loadScoutBacks).
  const [backs, setBacks] = useState({});
  useEffect(() => {
    const mine = (weeks?.[0] ? teamWeek(weeks[0], null, team).picks : []).filter((p) => cardSlots.has(p.slot));
    if (!mine.length) return undefined;
    let live = true;
    loadScoutBacks(mine.map((p) => ({ id: p.player.id, pos: p.player.Position, espnId: espnIds[p.player.id] }))).then((b) => live && setBacks(b)).catch(() => {});
    return () => { live = false; };
  }, [weeks, team, cardSlots, espnIds]);

  // Up / down vote counts for the team's picks (PickVotes): { [key]: { up, down } }.
  const [votes, setVotes] = useState({});
  useEffect(() => {
    if (!weeks?.[0]) return undefined;
    let live = true;
    loadPickVotes(weeks[0].year, team).then((v) => { if (live) setVotes(v); }).catch(() => {});
    return () => { live = false; };
  }, [weeks, team]);

  // The First Pick graphic: the team's first pick this week, drawn when he
  // has an action shot placed for it (FirstPickGraphic.jsx) — on his card
  // (cardSlots, below); here for the page's main image and the snapshot.
  const firstPick = useMemo(() => (weeks?.[0] ? teamWeek(weeks[0], null, team).picks.find((p) => p.player?.id) || null : null), [weeks, team]);
  const fpg = useFirstPickGraphic({ pick: firstPick, team, year, week: weeks?.[0]?.id || "" });
  // The pick video (components/MockPickVideo.jsx): LIVE (user, 2026-12-26)
  // when one of this week's picks has a Mediavine video; ?video=test also
  // takes a YouTube-only one. Looked up before the page draws, so the side
  // column only widens once there is one. In the side column above the Draft
  // Sim card when it's up (the mock 10% narrower — MockPageShell railWide),
  // else under the first pick.
  const videoTest = videoTestOn();
  const pickList = useMemo(() => (weeks?.[0] ? [...teamWeek(weeks[0], null, team).picks].sort((a, b) => a.overall - b.overall) : []), [weeks, team]);
  const pickVid = usePickVideo(pickList, !videoTest);
  // None of the picks has one: a current-class prospect's video, rotating
  // among the newest (utils/video/classVideos.js — user, 2026-12-27).
  const classVid = useClassVideo(year, { on: pickVid === null });
  // Play buttons (user, 2026-12-29): every pick with a video. It plays in the
  // side column's player when that's up, else under the button.
  const { live: adsLive } = useAdsState();
  const inRail = railsUp && !!pickVid;
  const { playing, play } = useVideoPlay(inRail);

  // Prerender.io (public/index.html, middleware.js) snapshots the page for
  // crawlers once prerenderReady is true: here when the weeks and team
  // branding are in (the whole page — every round, note and link — renders
  // from those), or straight away for a code that isn't a team. The same
  // 8s cap every page has, and one frame for Helmet to write the head.
  const validTeam = NFL_TEAM_ABBRS.includes(team);
  // (And the First Pick check, so the snapshot has its image when there is one.)
  const settled = !validTeam || (weeks !== null && teams !== null && classes !== null && fpg.checked);
  // A link to one pick (#pick-{n} — ViewMock.js usePickHash): scroll to it once the picks are in.
  const litPick = usePickHash(settled && !!weeks?.length);
  useEffect(() => {
    window.prerenderReady = false;
    const t = setTimeout(() => { window.prerenderReady = true; }, 8000);
    return () => clearTimeout(t);
  }, [team, year]);
  useEffect(() => {
    if (!settled) return undefined;
    const frame = requestAnimationFrame(() => { window.prerenderReady = true; });
    return () => cancelAnimationFrame(frame);
  }, [settled]);

  // Not a team: a real 404 for crawlers (Prerender.io returns this status).
  if (!validTeam) return (
    <div style={{ maxWidth: 600, margin: "80px auto", padding: "0 20px", textAlign: "center", fontFamily: BODY_FONT }}>
      <Helmet>
        <title>Mock Draft Not Found | We-Draft</title>
        <meta name="robots" content="noindex, follow" />
        <meta name="prerender-status-code" content="404" />
      </Helmet>
      <div style={{ fontWeight: 900, fontSize: 18, color: BLUE, marginBottom: 16 }}>Mock draft not found.</div>
      <Link to="/mocks" style={{ color: BLUE, fontWeight: 800 }}>← All Mocks</Link>
    </div>
  );
  const brand = teams?.[team] || {};
  const teamName = brand.Team ? `${brand.City || ""} ${brand.Team}`.trim() : NFL_TEAMS[team] || team;
  // The header in the team's colors; its logo goes to the team's page.
  const c1 = brand.Color1 || BLUE;
  const c2 = brand.Color2 || c1;
  const look = HERO_LOOKS[team] || {};
  const heroTeam = {
    c1, c2, ink: textOn(c1, c2), logo: brand.LogoDark || brand.Logo1 || "", href: `/nfl/${team.toLowerCase()}`, logoTitle: `${teamName} team page`,
    wordmark: (look.lightWordmark ? brand.Wordmark || brand.WordmarkDark : brand.WordmarkDark || brand.Wordmark) || "",
    ...look,
  };
  // A trade partner's name or logo opens its own mock (user, 2026-12-29); this team's, its team page.
  const teamHrefOf = (abbr) => (abbr === team ? heroTeam.href : fanPreview ? `/mocks-preview/${year}/${String(abbr).toLowerCase()}` : weeklyMockHref(abbr, year));
  const nick = (abbr) => teams?.[abbr]?.Team || (NFL_TEAMS[abbr] || abbr).split(" ").pop();
  if (!settled) return <LoadingSpinner label="Loading" size={56} minHeight="calc(60vh / var(--pz, 1))" />;

  // The class is the route's (`year`) — the published week's own class, not the calendar year.
  // No mock went up on that day: the current one.
  if (week && !weeks.length) return <Navigate to={weeklyMockHref(team, year)} replace />;
  const [latest, previous] = weeks;
  const lastWeekDate = weekDateOf(previous?.publishedAt);
  const nextClass = year !== MAIN_WEEKLY_YEAR;
  const { picks, trades } = teamWeek(latest, previous, team);
  const changes = latest ? teamChanges(latest, previous, team) : null;
  const rounds = [...new Set(picks.map((p) => p.round))];
  // The H1 — "Miami Dolphins 7-Round Mock Draft 2027" (also the In The News
  // title, utils/weeklyMockNews.js) — the <title>, the meta description,
  // and the intro under the H1. Every NFL nickname is a plural, so "the
  // Dolphins'" reads right for all 32. Last week only comes up when there
  // is one to compare against.
  const roundsCount = latest?.rounds || WEEKLY_ROUNDS_BY_YEAR[year] || 7;
  const roundsWord = NUMBER_WORDS[roundsCount] || String(roundsCount);
  const plural = roundsCount === 1 ? "" : "s";
  const headline = `${teamName} ${roundsCount}-Round Mock Draft ${year}`;
  const title = `${teamName} ${year} NFL Mock Draft: ${roundsCount} Round${plural} | We-Draft`;
  const description = `Explore the latest ${teamName} ${year} NFL Mock Draft: ${roundsWord} round${plural} of projected picks, prospect evaluations and how each pick fits the ${nick(team)}' needs. Updated weekly.`;
  // The next class's is drafted after our 2027 mock — say so, it's why its needs look the way they do.
  const intro = nextClass
    ? `Explore We-Draft's latest ${teamName} ${year} NFL Mock Draft, with ${roundsWord} round${plural} of projected picks, prospect evaluations, team needs and how each selection fits the ${nick(team)}' roster — a year on from the picks they make in our ${MAIN_WEEKLY_YEAR} mock draft.${previous ? " See what's changed from last week." : ""}`
    : `Explore We-Draft's latest ${teamName} ${year} NFL Mock Draft, with ${roundsWord} round${plural} of projected picks, prospect evaluations, team needs and how each selection fits the ${nick(team)}' roster.${previous ? " See what's changed from last week." : ""}`;
  // The whole draft, linked under the team list.
  const fullMock = latest ? { href: week ? weeklyWeekHref(year, week) : weeklyYearHref(year), label: `Full ${roundsCount}-round ${year} mock draft` } : null;
  const path = weeklyMockHref(team, year);
  const url = `https://we-draft.com${path}`;
  const pageUrl = week ? `https://we-draft.com${weeklyTeamWeekHref(team, year, week)}` : url;
  const crumbs = [
    { name: "Home", href: "/" }, { name: "Mock Drafts", href: "/mocks" },
    ...(nextClass ? [{ name: `${teamName} Mock Draft`, href: weeklyMockHref(team) }] : []),
    { name: nextClass ? `${year} Mock Draft` : `${teamName} Mock Draft`, href: path },
  ];
  // The switch between classes: each one that's been published, this one marked.
  // (A class with no team pages, 2029, has no page here to switch to.)
  const switchYears = WEEKLY_YEARS.filter((y) => hasTeamPages(y) && (y === year || classes?.[y]));
  // The link preview: the team's picks, drawn by api/mock-og.js (the week's
  // id only keys the cache).
  const ogImage = latest && !week ? `https://we-draft.com/api/mock-og?year=${year}&team=${team}&v=${latest.id}` : "";
  const switcher = (
    <>
      {latest && <ShareLinkButton url={pageUrl} title={`${teamName} ${year} Mock Draft — We-Draft.com`} ink={heroTeam.ink} bg={c1} isMobile={isMobile} />}
      {switchYears.length > 1 && <WeeklyYearSwitch years={switchYears} current={year} hrefOf={(y) => weeklyMockHref(team, y)} ink={heroTeam.ink} bg={c1} isMobile={isMobile} />}
    </>
  );
  // This class's picks a trade in the main class's mock moved — the team's
  // own and the ones it sent away: [{ round, original, from, to }].
  const carried = latest?.carriedTrades || [];
  // Every trade the team made, as a card in draft order where it happened —
  // the pick that changed hands (TradeCard): { at, round, card }. A trade
  // up or down is at the pick moved up to; a trade of this class's pick in
  // the main class's mock (carried) at that pick, sent here or away. Who
  // went there tells the rest when the team didn't make the pick.
  const brandOf = (abbr) => teams?.[abbr] || {};
  const pickAt = (n) => (latest?.picks || []).find((p) => p.overall === n) || null;
  const takenBy = (p, by) => (p?.player && p.owner === by ? `, who take ${p.player.First} ${p.player.Last}` : "");
  const tradeCards = [];
  trades.forEach((t, i) => {
    const at = pickAt(t.at);
    const title = !t.at ? `The ${nick(team)} trade with the ${nick(t.with)}`
      : t.up ? `The ${nick(team)} move up to No. ${t.at} with the ${nick(t.with)}`
      : `The ${nick(team)} trade No. ${t.at} to the ${nick(t.with)}${takenBy(at, t.with)}`;
    tradeCards.push({ at: t.at, round: at?.round ?? null, card: (
      <TradeCard key={`t${i}`} hrefOf={teamHrefOf} isMobile={isMobile} title={title} sides={[
        { team, brand, picks: t.got.map((p) => tradeChip(p, t.with)) },
        { team: t.with, brand: brandOf(t.with), picks: t.gave.map((p) => tradeChip(p, team)) },
      ]} />
    ) });
  });
  carried.filter((c) => c.to === team || c.from === team).forEach((c, i) => {
    const at = (latest?.picks || []).find((p) => p.round === c.round && p.original === c.original) || null;
    const got = c.to === team;
    const n = at ? `No. ${at.overall}` : `their ${year} Round ${c.round} pick`;
    const title = got
      ? `The ${nick(team)} got ${n} from the ${nick(c.from)} in our ${MAIN_WEEKLY_YEAR} mock draft`
      : `The ${nick(team)} traded ${n} to the ${nick(c.to)} in our ${MAIN_WEEKLY_YEAR} mock draft${takenBy(at, c.to)}`;
    const chip = tradeChip({ year, round: c.round, original: c.original, overall: at?.overall ?? null }, c.from);
    tradeCards.push({ at: at?.overall ?? null, round: at?.round ?? c.round, card: (
      <TradeCard key={`c${i}`} hrefOf={teamHrefOf} isMobile={isMobile} title={title} sides={got ? [
        { team, brand, picks: [chip] },
        { team: c.from, brand: brandOf(c.from), note: `Traded in our ${MAIN_WEEKLY_YEAR} mock` },
      ] : [
        { team, brand, note: `Traded in our ${MAIN_WEEKLY_YEAR} mock` },
        { team: c.to, brand: brandOf(c.to), picks: [chip] },
      ]} />
    ) });
  });
  // Each round's picks and trades, in draft order (a trade just before the
  // pick it's at). The team's side is always first: what it got.
  const placed = tradeCards.filter((t) => t.at && t.round);
  // The recap: one card, every pick the team got across its trades and
  // every pick it gave up — one it got and traded on again (No. 23 in, then
  // out) nets out, and the footer says so.
  const recap = (() => {
    const got = [];
    const gave = [];
    trades.forEach((t) => { got.push(...t.got); gave.push(...t.gave); });
    carried.forEach((c) => {
      if (c.to !== team && c.from !== team) return;
      const at = (latest?.picks || []).find((p) => p.round === c.round && p.original === c.original);
      (c.to === team ? got : gave).push({ year, round: c.round, original: c.original, overall: at?.overall ?? null });
    });
    if (!got.length && !gave.length) return null;
    const key = (p) => `${p.year}-${p.round}-${p.original}-${p.overall ?? ""}`;
    const gaveKeys = new Set(gave.map(key));
    const flipped = got.filter((p) => gaveKeys.has(key(p)));
    const flippedKeys = new Set(flipped.map(key));
    const order = (a, b) => Number(a.year) - Number(b.year) || (a.overall ?? 1e4 + a.round) - (b.overall ?? 1e4 + b.round);
    const net = (list) => list.filter((p) => !flippedKeys.has(key(p))).sort(order).map((p) => tradeChip(p, team));
    const deals = trades.length + carried.filter((c) => c.to === team || c.from === team).length;
    return (
      <TradeCard hrefOf={teamHrefOf} isMobile={isMobile} tag="TRADE RECAP" title={`The ${nick(team)} made ${deals} trade${deals === 1 ? "" : "s"}`}
        footer={flipped.length ? `${flipped.map((p) => tradeChip(p).main).join(", ")} came in and went back out in another trade.` : ""}
        sides={[{ team, brand, picks: net(got), heading: "RECEIVED", note: "No picks" }, { team, brand, picks: net(gave), heading: "GAVE UP", note: "No picks" }]} />
    );
  })();
  const udfas = teamUdfaClass(latest, team);
  const shownRounds = [...new Set([...rounds, ...placed.map((t) => t.round)])].sort((a, b) => a - b);
  const midAdAt = (() => { const i = shownRounds.filter((r) => r <= 3).length - 1; return i >= 0 && i < shownRounds.length - 1 ? i : -1; })();
  const roundItems = (r) => [
    ...picks.filter((p) => p.round === r).map((p) => ({ n: p.overall, pick: p })),
    ...placed.filter((t) => t.round === r).map((t) => ({ n: t.at - 0.5, card: t.card })),
  ].sort((a, b) => a.n - b.n);
  const banner = <MakeYourOwnBanner team={team} year={year} teamName={teamName} nick={nick(team)} c1={heroTeam.c1} c2={heroTeam.c2} ink={heroTeam.ink} isMobile={isMobile} margin="18px 0 4px" />;
  // The edition's publish time, machine-readable (ISO 8601, UTC) and as shown.
  const publishedIso = latest?.publishedAt?.toDate?.()?.toISOString() || "";
  const updated = weeklyMockDate(latest?.publishedAt);
  // What this pick was last week — or that it's new to the mock.
  const subOf = (p) => {
    if (!previous) return null;
    if (!p.prev) return "New pick this week";
    const theirs = p.prev.owner !== team ? ` (the ${nick(p.prev.owner)}' pick)` : "";
    return `Last week: No. ${p.prev.overall}${theirs} — ${playerText(p.prev.player)}`;
  };

  const classPlayer = !pickVid && classVid ? <PlayerVideoPlayer video={classVid} color={heroTeam.c1} gold={heroTeam.accent || heroTeam.c2 || GOLD} ink={heroTeam.ink} isMobile={isMobile} label={`${year} class film`} /> : null;
  const videoLook = { color: heroTeam.c1, gold: heroTeam.accent || heroTeam.c2 || GOLD, ink: heroTeam.ink };
  const videoOf = (p) => {
    const v = pickVid?.byId?.[p.player?.id];
    if (!v || !(v.video || adsLive)) return null;
    return <PickVideoButton name={`${p.player.First} ${p.player.Last}`} video={v} on={playing?.key === p.slot} n={playing?.n} inline={!inRail} onPlay={(x, el) => play(p.slot, x, el)} {...videoLook} isMobile={isMobile} />;
  };
  const railVideo = inRail && playing ? <PlayerVideoPlayer video={playing.video} play={playing.n} {...videoLook} label="Now playing" /> : pickVid ? <MockPickVideo rail found={pickVid} color={heroTeam.c1} gold={heroTeam.accent || heroTeam.c2 || GOLD} ink={heroTeam.ink} /> : classPlayer;
  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={introLead(latest?.teamIntros?.[team], year, description)} />
        <link rel="canonical" href={url} />
        <meta name="robots" content={latest && !fanPreview ? "index, follow, max-image-preview:large" : "noindex, follow"} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={introPreview(latest?.teamIntros?.[team], description)} />
        <meta property="og:url" content={pageUrl} />
        <meta property="og:site_name" content="We-Draft.com" />
        {ogImage && <meta property="og:image" content={ogImage} />}
        {ogImage && <meta property="og:image:width" content="1200" />}
        {ogImage && <meta property="og:image:height" content="630" />}
        {ogImage && <meta property="og:image:alt" content={`${teamName} ${year} mock draft picks`} />}
        <meta name="twitter:card" content={ogImage ? "summary_large_image" : "summary"} />
        <meta name="twitter:title" content={title} />
        <meta name="twitter:description" content={introPreview(latest?.teamIntros?.[team], description)} />
        {ogImage && <meta name="twitter:image" content={ogImage} />}
        {publishedIso && <meta property="article:modified_time" content={publishedIso} />}
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org", "@type": "WebPage", url, name: headline, description: introLead(latest?.teamIntros?.[team], year, description),
          ...(publishedIso ? { dateModified: publishedIso } : {}), inLanguage: "en-US",
          isPartOf: { "@type": "WebSite", name: "We-Draft", url: "https://we-draft.com" }, publisher: SITE_PUBLISHER,
          // The First Pick graphic when there is one (its permanent URL), else the team's logo.
          ...(fpg.src && firstPick?.player
            ? { primaryImageOfPage: { "@type": "ImageObject", url: fpg.src, width: 1080, height: 1350, caption: `${firstPick.player.First} ${firstPick.player.Last}, the ${nick(team)}' first pick in We-Draft.com's ${year} mock draft` } }
            : brand.Logo1 ? { primaryImageOfPage: { "@type": "ImageObject", url: brand.Logo1 } } : {}),
        })}</script>
        <script type="application/ld+json">{JSON.stringify(breadcrumbLd(crumbs))}</script>
      </Helmet>
      <style>{MOCK_CARD_CSS}</style>
      <style>{FLIP_CSS}</style>

      <MockPageShell year={year} adContent isMobile={isMobile} adTeam={team} videoPlayerIds={picks.map((p) => p.player?.id).filter(Boolean)}
        railTop={railVideo} railWide={!!railVideo} onRails={setRailsUp}
        simTeam={teams ? { team, nick: nick(team), c1: heroTeam.c1, c2: heroTeam.c2, c3: brand.Color3, accent: heroTeam.accent, logo: heroTeam.logo } : null}>
        <Breadcrumbs items={crumbs} />
        {week && (
          <div style={{ background: "#fff8e6", border: "1px solid #f6c56b", borderRadius: 12, padding: "10px 14px", marginBottom: 12, fontFamily: BODY_FONT, fontSize: 14, color: "#2a313d" }}>
            This is the {nick(team)}&apos; {year} mock as published {updated}. <Link to={weeklyMockHref(team, year)} style={{ color: BLUE, fontWeight: 800 }}>See this week&apos;s {nick(team)} mock →</Link>
          </div>
        )}
        <ArticleHero hero={heroTeam} isMobile={isMobile} kicker={fan ? `Weekly Mock Draft · ${year} · Fan-powered` : `Weekly Mock Draft · ${year}`}
          headline={headline} wideDek={!!latest?.teamIntros?.[team]} dek={latest?.teamIntros?.[team] || intro} date={updated ? <time dateTime={publishedIso}>Updated {updated}</time> : ""}
          dateLink={!fanPreview && lastWeekDate ? { href: weeklyTeamWeekHref(team, year, lastWeekDate), label: week ? "Week before" : "Last week" } : null}
          byline={latest && <WeeklyByline />} actions={switcher} bigTitle
          footer={fan && latest ? <FanPulseStats pulse={pulse} year={year} isMobile={isMobile} team={team} nick={nick(team)} accent={heroTeam.accent || GOLD} ink={heroTeam.ink || "#fff"} /> : null} />
        {/* Desktop: every team's mock behind a Teams menu (user, 2026-12-22 — was the left column). */}
        {!isMobile && <TeamMocksMenu current={team} year={year} teams={teams || {}} full={fullMock} style={{ margin: "4px 0 2px" }} />}

        {/* Team names in the mocks open mocks, so the team's page gets its own link. */}
        <div style={{ margin: "6px 2px 8px", fontFamily: BODY_FONT, fontSize: 13, fontWeight: 800 }}>
          <Link to={heroTeam.href} style={{ color: BLUE, textDecoration: "none" }}>{teamName} team page →</Link>
        </div>

        {!latest ? (
          <div style={{ background: "#fff", borderRadius: 14, boxShadow: CARD_SHADOW, padding: 24, textAlign: "center", fontFamily: BODY_FONT, color: "#2a313d" }}>
            The first {year} weekly mock draft isn&apos;t out yet. <Link to="/mocks" style={{ color: BLUE, fontWeight: 800 }}>See all mock drafts →</Link>
          </div>
        ) : (
          <>
            {!picks.length && (
              <div style={{ background: "#fff", borderRadius: 14, boxShadow: CARD_SHADOW, padding: 20, marginBottom: 12, fontFamily: BODY_FONT, color: "#2a313d" }}>
                The {nick(team)} don&apos;t make a pick in this week&apos;s mock.
              </div>
            )}
            {!shownRounds.length && banner}
            {shownRounds.map((r, ri) => (
              <Fragment key={r}>
                {/* Phones: a bigger heading on a bar of the team's color. */}
                <h2 style={isMobile
                  ? { display: "flex", alignItems: "center", gap: 10, fontFamily: "'Arial Black', Arial, sans-serif", fontSize: 18, color: "#1a1f2b", letterSpacing: "0.06em", textTransform: "uppercase", margin: "20px 0 10px" }
                  : { fontSize: 11, fontWeight: 900, color: "#7a8597", letterSpacing: "0.14em", textTransform: "uppercase", margin: "14px 0 8px" }}>
                  {isMobile && <span aria-hidden="true" style={{ width: 6, height: 22, borderRadius: 3, background: c1 }} />}
                  Round {r}
                  {isMobile && <span aria-hidden="true" style={{ flex: 1, height: 2, background: `linear-gradient(90deg, ${c1}, transparent)`, opacity: 0.5 }} />}
                </h2>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {roundItems(r).map((it) => (it.card ? <Fragment key={`trade-${it.n}`}>{it.card}</Fragment> : (
                    <Fragment key={it.pick.slot}>
                    <div id={pickAnchor(it.pick.overall)} style={pickLitStyle(litPick === it.pick.overall)}>
                    {(() => {
                      const key = pickVoteKey(latest?.year, it.pick);
                      const actions = key && <PickVotes key={key} voteKey={key} year={latest.year} team={team} playerId={it.pick.player.id} counts={votes[key]} />;
                      const asPick = { pickNumber: it.pick.overall, round: it.pick.round, currentTeam: it.pick.owner, tradedFrom: it.pick.original !== it.pick.owner ? it.pick.original : null, selection: it.pick.player, note: it.pick.note || "" };
                      const collegeLogo = it.pick.player?.logo || logos[it.pick.player?.id] || "";
                      const card = cardSlots.get(it.pick.slot);
                      const fanPanel = fan ? <FanPickPanel pulse={pulse} pick={asPick} nick={nick(team)} color={c1} isMobile={isMobile} /> : null;
                      return card ? (
                        <CardPickRow video={videoOf(it.pick)} pickHref={`${pageUrl}#${pickAnchor(it.pick.overall)}`} isMobile={isMobile} brand={brand} year={year} nick={nick(team)} teamPage collegeLogo={collegeLogo} sub={subOf(it.pick)} actions={actions}
                          notFirst={card.notFirst} eager={it.pick.slot === firstPick?.slot} back={backs[it.pick.player?.id]} headshot={headshots[it.pick.player?.id] || ""} week={weeks?.[0]?.id || ""} espnId={espnIds[it.pick.player?.id] || ""} pick={asPick} fan={fanPanel} />
                      ) : (
                        <PickRow video={videoOf(it.pick)} pickHref={`${pageUrl}#${pickAnchor(it.pick.overall)}`} isMobile={isMobile} vertical={isMobile} brand={brand} sub={subOf(it.pick)} teamPage collegeLogo={collegeLogo} headshot={headshots[it.pick.player?.id] || ""} espnId={espnIds[it.pick.player?.id] || ""} actions={actions} pick={asPick} fan={fanPanel} />
                      );
                    })()}
                    </div>
                    {/* The team's first pick's video (MockPickVideo — the next pick's when he has none), under his card when the side column isn't up. */}
                    {pickVid && !railsUp && !playing && it.pick.slot === firstPick?.slot && (
                      <MockPickVideo found={pickVid} color={heroTeam.c1} gold={heroTeam.accent || heroTeam.c2 || GOLD} ink={heroTeam.ink} isMobile={isMobile} />
                    )}
                    {classPlayer && !railsUp && it.pick.slot === firstPick?.slot && <div style={{ margin: "10px 0 4px", maxWidth: 600 }}>{classPlayer}</div>}
                    </Fragment>
                  )))}
                </div>
                {/* The sim, as this team and class, after its first round of picks. */}
                {ri === 0 && banner}
                {/* Phones: the NFL Homage ad (this team's first) after round 3 —
                    after the last round when the team has fewer listed. */}
                {ri === Math.min(PHONE_AD_ROUND, shownRounds.length) - 1 && <div style={{ marginTop: 16 }}><PhoneAd isMobile={isMobile} preferTeam={team} /></div>}
                {/* The network's mid-page unit (user, 2026-12-16): after round 3 —
                    the team's last listed round up to 3 — when more rounds follow
                    (else the end unit is right there). Phones and desktop. */}
                {homageRetired() && ri === midAdAt && <AdSlot name="teammock-mid" style={{ marginTop: 18 }} />}
              </Fragment>
            ))}
            {/* The team's undrafted signings (user, 2026-12-29 — 2027 only): one graphic, after its last pick. */}
            {udfas.length > 0 && <UdfaClass nick={nick(team)} year={year} date={updated} players={udfas} brand={brand} isMobile={isMobile} />}
            {/* The network's unit, once, after the last pick (user, 2026-12-15). */}
            {homageRetired() && shownRounds.length > 0 && <AdSlot name="teammock-end" style={{ marginTop: 18 }} />}
            {/* The class recap (user, 2026-12-22), after the ad: the week's written recap and every pick in a line. */}
            {latest && picks.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <ClassRecap team={team} year={year} nick={nick(team)} date={updated} picks={picks} text={latest.teamRecaps?.[team] || ""} cards={latest.teamRecapCards?.[team] || null} logos={logos} darkLogos={darkLogos} headshots={headshots} brand={brand} isMobile={isMobile} />
              </div>
            )}
            {recap && <div style={{ marginTop: 18 }}>{recap}</div>}
            {changes && <div style={{ marginTop: 18 }}><WhatChanged changes={changes} isMobile={isMobile} /></div>}
          </>
        )}
        {/* Phones have no side rail: every team's mock, at the bottom. */}
        {isMobile && <div style={{ marginTop: 22 }}><TeamMocksRail current={team} year={year} teams={teams || {}} full={fullMock} columns={8} /></div>}
      </MockPageShell>
    </>
  );
}

// The class recap (user, 2026-12-22), after the end-of-page ad, in two parts.
// 1. An Instagram-size (4:5) card — "{Nick} Community Mock", the class year
//    and the week's date, every pick on a line — made to screenshot and
//    share, with the written breakdown of the mock beside it (under it on
//    phones).
// 2. Separately under it: last week in the team's Draft Sim — the sim
//    paragraphs, three tiles (weeklyMocks.teamRecapCards[TEAM]: most picked,
//    biggest riser, late-round favorite; scripts/weeklyMockNotes.cjs
//    recapFacts), the closing copy and the Draft Sim button.
// weeklyMocks.teamRecaps[TEAM] is the text: the breakdown, a line "---", then
// the sim paragraphs, the last one the closing copy. Without a "---", the
// first paragraph is the breakdown.
const ARIAL_BLACK = "'Arial Black', Arial, sans-serif";
function RecapHead({ src, size, ring }) {
  return (
    <span style={{ width: size, height: size, flexShrink: 0, borderRadius: "50%", overflow: "hidden", background: "rgba(255,255,255,0.08)", border: `2px solid ${ring}`, display: "inline-flex", alignItems: "flex-end", justifyContent: "center", boxSizing: "border-box" }}>
      {src ? <img src={src} alt="" aria-hidden="true" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 18%" }} /> : null}
    </span>
  );
}
// A washed-out accent (a gray or silver second color — the Jets') reads as
// dull on the dark: white instead.
const isGrayish = (hex) => {
  const m = String(hex || "").replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16));
  return Math.max(r, g, b) - Math.min(r, g, b) < 40;
};
const splitRecap = (text) => {
  const raw = String(text || "");
  const paras = (s) => s.split(/\n{2,}/).map((t) => t.trim()).filter(Boolean);
  const cut = raw.split(/\n\s*---\s*\n/);
  if (cut.length > 1) {
    const rest = paras(cut.slice(1).join("\n\n"));
    return { mock: paras(cut[0]), sim: rest.slice(0, -1), cta: rest[rest.length - 1] || "" };
  }
  const all = paras(raw);
  const rest = all.slice(1);
  return { mock: all.slice(0, 1), sim: rest.slice(0, -1), cta: rest[rest.length - 1] || "" };
};
// The card's width, for sizes that scale with it (a screenshot looks the
// same on any screen).
function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}
// AP month short forms, for the card's date line.
const AP_MONTH = { January: "Jan.", February: "Feb.", August: "Aug.", September: "Sept.", October: "Oct.", November: "Nov.", December: "Dec." };
const shortDate = (d) => String(d || "").replace(/^([A-Z][a-z]+)/, (m) => AP_MONTH[m] || m);
// A name's width in ems at the card's bold weight (measured once a name).
let nameRuler = null;
const nameEms = (name) => {
  try {
    nameRuler = nameRuler || document.createElement("canvas").getContext("2d");
    nameRuler.font = `900 100px ${BODY_FONT}`;
    return nameRuler.measureText(name).width / 100 || name.length * 0.62;
  } catch { return name.length * 0.62; }
};
const NAME_MIN = 0.8; // the whole card's names shrink together to here; past it, only the longest do
function RecapCard({ year, nick, date, picks, logos, darkLogos, headshots, brand, th }) {
  const [ref, w] = useWidth();
  const u = (w || 420) / 100;
  const logo = brand.LogoDark || brand.Logo1 || "";
  const n = Math.max(picks.length, 1);
  // 125 units tall: ~33 header, ~9 footer, the rest the picks.
  // (77: a full card's row lines and rounding need the slack.)
  const rowH = Math.min(14, 77 / n);
  const pad = 5; // the sides
  const k = Math.min(rowH / 9, 1.2); // type scale, set for a 9-unit row
  // The row, left to right, in units: pick number (as wide as its digits),
  // headshot, name, school logo. Names get everything that's left and are
  // sized to fit it — never cut off (user, 2026-12-31).
  const gap = 1.5 * k;
  const pickW = Math.max(2, ...picks.map((p) => String(p.overall).length)) * 3.45 * k;
  const headW = rowH * 0.78;
  const logoW = 6.6 * k;
  const nameRoom = (100 - 2 * pad - pickW - headW - logoW - 3 * gap) * 0.98;
  const nameBase = Math.min(4.3 * k, 0.4 * rowH);
  const fitSize = (name) => nameRoom / nameEms(name);
  const cardSize = Math.max(nameBase * NAME_MIN, Math.min(nameBase, ...picks.map((p) => fitSize(`${p.player.First} ${p.player.Last}`))));
  const nickSize = Math.min(12, 88 / (String(nick).length * 0.82));
  return (
    <div ref={ref} style={{ position: "relative", width: "100%", aspectRatio: "4 / 5", overflow: "hidden", borderRadius: 2.5 * u, color: "#fff", fontFamily: BODY_FONT,
      background: `linear-gradient(160deg, ${th.mid} 0%, ${th.deep} 58%, #05080f 100%)`, boxShadow: "0 14px 34px rgba(0,0,0,0.3)", display: "flex", flexDirection: "column" }}>
      {logo && <img src={logo} alt="" aria-hidden="true" style={{ position: "absolute", right: -12 * u, top: -4 * u, height: 50 * u, opacity: 0.1, pointerEvents: "none" }} />}
      <div style={{ position: "relative", padding: `${6 * u}px ${pad * u}px ${3 * u}px`, flexShrink: 0 }}>
        <div style={{ fontFamily: ARIAL_BLACK, fontSize: nickSize * u, lineHeight: 0.95, textTransform: "uppercase", whiteSpace: "nowrap" }}>{nick}</div>
        <div style={{ marginTop: 0.8 * u, fontFamily: ARIAL_BLACK, fontSize: 6.4 * u, lineHeight: 1, textTransform: "uppercase", color: th.accent, whiteSpace: "nowrap" }}>Community Mock</div>
        <div style={{ marginTop: 2 * u, fontSize: 2.9 * u, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.75)", whiteSpace: "nowrap" }}>
          {year} NFL Draft{date ? ` · ${shortDate(date)}` : ""}
        </div>
      </div>
      <ol style={{ position: "relative", listStyle: "none", margin: `0 ${pad * u}px`, padding: 0, flex: 1, minHeight: 0, display: "flex", flexDirection: "column", justifyContent: "center", borderTop: `${0.6 * u}px solid ${th.edge}` }}>
        {picks.map((p) => {
          const pl = p.player;
          const lg = darkLogos[pl.School] || pl.logo || logos[pl.id] || "";
          const name = `${pl.First} ${pl.Last}`;
          const nameStyle = { display: "block", color: "#fff", textDecoration: "none", fontSize: Math.min(cardSize, fitSize(name)) * u, fontWeight: 900, lineHeight: 1.1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
          return (
            <li key={p.overall} style={{ flex: `0 0 ${rowH * u}px`, overflow: "hidden", display: "flex", alignItems: "center", gap: gap * u, borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
              <span style={{ width: pickW * u, flexShrink: 0, lineHeight: 1, whiteSpace: "nowrap" }}>
                <span style={{ display: "block", fontSize: 2.1 * u * k, fontWeight: 900, letterSpacing: "0.1em", color: "rgba(255,255,255,0.55)" }}>RD {p.round}</span>
                <span style={{ display: "block", fontFamily: ARIAL_BLACK, fontSize: 5 * u * k, color: th.accent, fontVariantNumeric: "tabular-nums" }}>{p.overall}</span>
              </span>
              <RecapHead src={headshots[pl.id] || ""} size={headW * u} ring="rgba(255,255,255,0.3)" />
              <span style={{ flex: 1, minWidth: 0 }}>
                {pl.Slug ? <Link to={`/player/${pl.Slug}`} style={nameStyle}>{name}</Link> : <span style={nameStyle}>{name}</span>}
                <span style={{ marginTop: 0.03 * rowH * u, display: "flex", alignItems: "center", gap: 1.4 * u, fontSize: Math.min(2.6 * k, 0.25 * rowH) * u, lineHeight: 1.15, fontWeight: 800, color: "rgba(255,255,255,0.68)", whiteSpace: "nowrap", overflow: "hidden" }}>
                  <span style={{ flexShrink: 0, borderRadius: 1 * u, padding: `${0.15 * u}px ${1 * u}px`, fontWeight: 900, letterSpacing: "0.05em",
                    background: th.accent, color: th.deep }}>{pl.Position}</span>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{pl.School}</span>
                </span>
              </span>
              {lg ? <img src={lg} alt="" aria-hidden="true" loading="lazy" style={{ width: logoW * u, height: logoW * u, objectFit: "contain", flexShrink: 0 }} /> : null}
            </li>
          );
        })}
      </ol>
      <div style={{ position: "relative", flexShrink: 0, padding: `${2.4 * u}px ${pad * u}px ${3.6 * u}px`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 3 * u, whiteSpace: "nowrap" }}>
        <span style={{ fontSize: 2.4 * u, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.6)" }}>Picked by the fans</span>
        <span style={{ fontFamily: ARIAL_BLACK, fontSize: 3.6 * u, color: th.accent }}>We-Draft.com</span>
      </div>
    </div>
  );
}
// A gray accent, or one lightened from a dark second color (a red goes
// pink — the Patriots'), reads wrong: white type and chips instead, with
// the team's real second color kept for the rules and edges.
function recapTheme(brand) {
  const base = teamTheme(brand);
  const lightened = base.accent !== base.c1 && base.accent !== base.c2;
  return isGrayish(base.accent) || lightened ? { ...base, accent: "#ffffff", edge: lightened ? base.c2 : "#ffffff" } : { ...base, edge: base.accent };
}
// The team's UDFA class (weeklyMocks.udfa, utils/draftSim/weeklyUdfa.js):
// one graphic in the team's colors, in the order of the deals, each name a
// link to his page. Wide and short (user, 2026-12-29): two columns on
// desktop, down the left one first; a line a player on phones.
function UdfaClass({ nick, year, date, players, brand, isMobile }) {
  const th = recapTheme(brand);
  const logo = brand.LogoDark || brand.Logo1 || "";
  const perCol = isMobile ? players.length : Math.ceil(players.length / 2);
  const cut = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
  return (
    <section aria-label={`${nick} ${year} mock UDFA class`} style={{ position: "relative", marginTop: isMobile ? 22 : 18, borderRadius: 18, overflow: "hidden", color: "#fff", fontFamily: BODY_FONT,
      background: `linear-gradient(160deg, ${th.mid} 0%, ${th.deep} 58%, #05080f 100%)`, boxShadow: "0 14px 34px rgba(0,0,0,0.24)", borderBottom: `5px solid ${th.edge}` }}>
      {logo && <img src={logo} alt="" aria-hidden="true" loading="lazy" style={{ position: "absolute", right: -40, top: -30, height: isMobile ? 180 : 240, opacity: 0.1, pointerEvents: "none" }} />}
      <div style={{ position: "relative", padding: isMobile ? "12px 14px" : "14px 24px", display: "flex", alignItems: "center", gap: isMobile ? 12 : 16, borderBottom: `3px solid ${th.edge}` }}>
        {logo && <img src={logo} alt="" aria-hidden="true" loading="lazy" style={{ width: isMobile ? 46 : 58, height: isMobile ? 46 : 58, objectFit: "contain", flexShrink: 0 }} />}
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontFamily: ARIAL_BLACK, fontSize: isMobile ? 20 : 28, lineHeight: 1.05, textTransform: "uppercase", whiteSpace: "nowrap" }}>Mock UDFA Class</h2>
          <div style={{ marginTop: 5, fontSize: isMobile ? 10.5 : 12, fontWeight: 900, letterSpacing: isMobile ? "0.05em" : "0.1em", textTransform: "uppercase", color: th.accent, ...cut }}>
            {nick} · {players.length} signing{players.length === 1 ? "" : "s"}{date ? ` · ${isMobile ? shortDate(date).replace(/, \d{4}$/, "") : shortDate(date)}` : ""}
          </div>
        </div>
      </div>
      <ul style={{ position: "relative", listStyle: "none", margin: 0, padding: isMobile ? "2px 14px" : "4px 24px", display: "grid", gridAutoFlow: "column",
        gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))", gridTemplateRows: `repeat(${perCol}, auto)`, columnGap: 32 }}>
        {players.map((p, i) => {
          const name = `${p.First} ${p.Last}`.trim();
          const nameStyle = { color: "#fff", textDecoration: "none", fontSize: isMobile ? 14 : 15, fontWeight: 900, lineHeight: 1.2, ...cut };
          return (
            <li key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, padding: isMobile ? "5px 0" : "6px 0", borderTop: i % perCol ? "1px solid rgba(255,255,255,0.1)" : "none" }}>
              <span style={{ width: 42, flexShrink: 0, boxSizing: "border-box", textAlign: "center", borderRadius: 5, padding: "3px 0", fontSize: 10.5, fontWeight: 900, letterSpacing: "0.03em", background: th.accent, color: th.deep }}>{p.Position}</span>
              <span style={{ flex: 1, minWidth: 0, display: "flex", alignItems: isMobile ? "baseline" : "stretch", flexDirection: isMobile ? "row" : "column", gap: isMobile ? 7 : 0 }}>
                {p.Slug ? <Link to={`/player/${p.Slug}`} style={{ ...nameStyle, flexShrink: isMobile ? 0 : 1, maxWidth: "100%" }}>{name}</Link> : <span style={nameStyle}>{name}</span>}
                <span style={{ minWidth: 0, fontSize: 11.5, fontWeight: 700, color: "rgba(255,255,255,0.68)", ...cut }}>{p.School}</span>
              </span>
              {p.logo ? <img src={p.logo} alt="" aria-hidden="true" loading="lazy" style={{ width: 26, height: 26, objectFit: "contain", flexShrink: 0 }} /> : null}
            </li>
          );
        })}
      </ul>
      <div style={{ position: "relative", padding: isMobile ? "10px 14px" : "11px 24px", borderTop: "1px solid rgba(255,255,255,0.18)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <span style={{ fontSize: isMobile ? 10 : 12, fontWeight: 900, letterSpacing: isMobile ? "0.02em" : "0.08em", whiteSpace: "nowrap", textTransform: "uppercase", color: "rgba(255,255,255,0.75)" }}>Run with our UDFA sim</span>
        <img src={WdLogo} alt="We-Draft.com" loading="lazy" style={{ height: isMobile ? 14 : 19, width: "auto", flexShrink: 0 }} />
      </div>
    </section>
  );
}
function ClassRecap({ team, year, nick, date, picks, text, cards, logos, darkLogos, headshots, brand, isMobile }) {
  const th = recapTheme(brand);
  const simHref = year === MAIN_WEEKLY_YEAR ? `/draftsim/${team.toLowerCase()}` : `/draftsim/${year}/${team.toLowerCase()}`;
  const { mock, sim, cta } = splitRecap(text);
  const mine = picks.filter((p) => p.player);
  const nameLink = (pl) => (pl.slug
    ? <Link to={`/player/${pl.slug}`} style={{ color: "#fff", textDecoration: "none" }}>{pl.name}</Link>
    : <span>{pl.name}</span>);
  const tiles = cards ? [
    cards.most && { k: "most", label: "Most picked", c: cards.most, stat: `${cards.most.share}% of ${nick} fans' picks${cards.most.before != null ? (cards.most.before ? ` (up from ${cards.most.before}%)` : " (none the week before)") : ""}` },
    cards.riser && { k: "riser", label: "Biggest riser", c: cards.riser, stat: `${cards.riser.before}% → ${cards.riser.now}% of picks` },
    // Shares, never counts (user, 2026-12-31). recapFacts leaves this tile
    // out on too few picks; a week from before then has no share: no number.
    cards.late && { k: "late", label: `${cards.late.label} favorite`, c: cards.late, stat: cards.late.share != null ? `${cards.late.share}% of ${cards.late.label} picks` : "" },
  ].filter(Boolean) : [];
  const para = (t, i, first, dark) => <p key={i} style={{ margin: first ? 0 : "12px 0 0", fontSize: isMobile ? 15 : 17, lineHeight: 1.62, color: dark ? "#1f2937" : "rgba(255,255,255,0.92)", fontFamily: "Georgia, 'Times New Roman', serif" }}>{t}</p>;
  const kicker = (t, color) => <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", textTransform: "uppercase", color }}>{t}</div>;
  return (
    <section aria-label={`${nick} ${year} class recap`} style={{ fontFamily: BODY_FONT }}>
      {/* 1. The card and the breakdown. */}
      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: isMobile ? 16 : 26, alignItems: "flex-start" }}>
        <div style={{ width: isMobile ? "100%" : 440, flexShrink: 0 }}>
          <RecapCard year={year} nick={nick} date={date} picks={mine} logos={logos} darkLogos={darkLogos || {}} headshots={headshots} brand={brand} th={th} />
        </div>
        {mock.length > 0 && (
          <div style={{ flex: 1, minWidth: 0, paddingTop: isMobile ? 0 : 6 }}>
            {kicker("Class recap", th.mid)}
            {/* The search phrase in the heading (SEO, 2026-12-22): "{Nick} {year} mock draft". */}
            <h2 style={{ margin: "6px 0 12px", fontFamily: ARIAL_BLACK, fontSize: isMobile ? 24 : 30, lineHeight: 1.05, color: "#111827", textTransform: "uppercase" }}>Breaking down the {nick}&apos; {year} mock draft</h2>
            {mock.map((t, i) => para(t, i, i === 0, true))}
          </div>
        )}
      </div>

      {/* 2. Last week in the team's Draft Sim. */}
      {(sim.length > 0 || tiles.length > 0) && (
        <div style={{ marginTop: isMobile ? 18 : 24, borderRadius: 18, overflow: "hidden", color: "#fff", padding: isMobile ? "18px 16px 20px" : "24px 28px 26px",
          background: `linear-gradient(160deg, ${th.mid} 0%, ${th.deep} 60%, #05080f 100%)`, boxShadow: "0 14px 34px rgba(0,0,0,0.24)", borderBottom: `5px solid ${th.edge}` }}>
          {kicker("Draft Sim stats", th.accent)}
          <h3 style={{ margin: "6px 0 0", fontFamily: ARIAL_BLACK, fontSize: isMobile ? 22 : 28, lineHeight: 1.05, textTransform: "uppercase" }}>Last week in the {nick} Draft Sim</h3>
          {sim.length > 0 && <div style={{ marginTop: 12 }}>{sim.map((t, i) => para(t, i, i === 0))}</div>}
          {tiles.length > 0 && (
            <div style={{ marginTop: 16, display: "grid", gap: 8 }}>
              {tiles.map((t) => (
                <div key={t.k} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 12, background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)" }}>
                  <RecapHead src={t.c.h} size={isMobile ? 44 : 52} ring={th.edge} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.14em", textTransform: "uppercase", color: th.accent }}>{t.label}</div>
                    <div style={{ fontSize: isMobile ? 15 : 17, fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nameLink(t.c)} <span style={{ fontSize: 12, fontWeight: 800, color: "rgba(255,255,255,0.6)" }}>{t.c.pos} · {t.c.school}</span></div>
                    {/* Phones: the number under the name (beside it, it ran off the tile). */}
                    {isMobile && <div style={{ marginTop: 2, fontSize: 12, fontWeight: 900, color: "#fff" }}>{t.stat}</div>}
                  </div>
                  {!isMobile && <div style={{ flexShrink: 0, textAlign: "right", fontSize: 13, fontWeight: 900, color: "#fff" }}>{t.stat}</div>}
                </div>
              ))}
            </div>
          )}
          {cta && <div style={{ marginTop: 16 }}>{para(cta, "cta", true)}</div>}
          <Link to={simHref} style={{
            display: "inline-block", marginTop: 14, width: isMobile ? "100%" : "auto", textAlign: "center", boxSizing: "border-box", borderRadius: 999, padding: "12px 24px",
            background: th.accent, color: th.deep, fontSize: 13, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", textDecoration: "none", boxShadow: "0 4px 14px rgba(0,0,0,0.3)",
          }}>See the {nick}&apos; Draft Sim stats →</Link>
        </div>
      )}
    </section>
  );
}

// "What changed this week?" — teamChanges' facts, a line each: who's new
// to the team's picks and who's gone, who moved rounds, and the positions
// it took more or fewer of. Nothing at all when nothing did.
function WhatChanged({ changes, isMobile }) {
  const name = (p) => (p.Slug
    ? <Link to={`/player/${p.Slug}`} style={{ color: BLUE, fontWeight: 800 }}>{p.First} {p.Last}</Link>
    : <strong>{p.First} {p.Last}</strong>);
  const join = (items) => items.map((x, i) => <Fragment key={i}>{i ? (i === items.length - 1 ? " and " : ", ") : ""}{x}</Fragment>);
  const lines = [
    changes.added.length > 0 && <>New this week: {join(changes.added.map((a) => <>{name(a.player)} ({a.player.Position}, Round {a.round})</>))}.</>,
    changes.dropped.length > 0 && <>No longer projected here: {join(changes.dropped.map((d) => <>{name(d.player)} ({d.player.Position}, Round {d.round} last week)</>))}.</>,
    changes.moved.length > 0 && <>Moved: {join(changes.moved.map((m) => <>{name(m.player)} from Round {m.from} to Round {m.to}</>))}.</>,
    changes.positions.length > 0 && <>By position: {join(changes.positions.map((p) => `${p.pos} ${p.was} → ${p.now}`))}.</>,
  ].filter(Boolean);
  if (!lines.length) return null;
  return (
    <section style={{ background: "#fff", borderRadius: 14, boxShadow: CARD_SHADOW, padding: isMobile ? "12px 14px" : "16px 20px", marginBottom: 6, fontFamily: BODY_FONT, fontSize: 14, color: "#2a313d", lineHeight: 1.55 }}>
      <h2 style={{ margin: "0 0 6px", fontSize: 11, fontWeight: 900, color: "#7a8597", letterSpacing: "0.14em", textTransform: "uppercase" }}>What changed this week?</h2>
      <ul style={{ margin: 0, paddingLeft: 18 }}>
        {lines.map((l, i) => <li key={i} style={{ marginTop: i ? 4 : 0 }}>{l}</li>)}
      </ul>
    </section>
  );
}
