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
import { Fragment, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AdSlot from "../ads/AdSlot";
import { homageRetired } from "../ads/adRuntime";
import { collection, doc, getDoc, getDocs, query, where, documentId } from "firebase/firestore";
import { Helmet } from "react-helmet-async";
import { db } from "../firebase";
import LoadingSpinner from "../components/LoadingSpinner";
import { fetchNflBranding } from "../utils/draftProfileData";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import { teamWeek, teamChanges } from "../utils/draftSim/weeklyMock";
import {
  weeklyMockDate, weeklyMockHref, weeklyYearHref, loadWeeklyMockSummary, WEEKLY_YEARS, MAIN_WEEKLY_YEAR, hasTeamPages,
} from "../utils/weeklyMockNews";
import { WEEKLY_ROUNDS_BY_YEAR } from "../utils/draftSim/weeklyMock";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { textOn } from "../utils/teamColors";
import { PickRow, CardPickRow } from "./ViewMock";
import { useFanPulse, FanPulseBand, FanPickPanel, fanLive } from "../components/WeeklyFanPulse";
import ShareLinkButton from "../components/ShareLinkButton";
import PickVotes, { pickVoteKey, loadPickVotes } from "../components/PickVotes";
import { useFirstPickGraphic } from "../components/FirstPickGraphic";
import { FLIP_CSS, loadScoutBacks } from "../components/ScoutCard";
import {
  BLUE, CARD_SHADOW, BODY_FONT, MOCK_CARD_CSS, useIsMobile, MockPageShell, ArticleHero, WeeklyByline, MakeYourOwnBanner, TradeCard, tradeChip,
  Breadcrumbs, breadcrumbLd, SITE_PUBLISHER, TeamMocksRail, WeeklyYearSwitch, PhoneAd,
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
async function loadWeeks(year, preview = false) {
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
export default function WeeklyTeamMock({ team, year = MAIN_WEEKLY_YEAR, fanPreview = false }) {
  const isMobile = useIsMobile();
  const [weeks, setWeeks] = useState(null);
  const [teams, setTeams] = useState(null);
  // Which classes have a published Weekly Mock, for the switch: { [year]: bool }.
  const [classes, setClasses] = useState(null);

  useEffect(() => { fetchNflBranding().then(setTeams).catch(() => setTeams({})); }, []);
  // The fan-powered page: the preview, or a newest week published after the
  // launch (fanLive) — the week up at launch keeps the old look.
  const fan = fanPreview || fanLive(weeks?.[0]?.publishedAt);
  const pulse = useFanPulse(weeks?.[0]?.id || "", fan);
  useEffect(() => {
    loadWeeks(year, fanPreview).then(setWeeks).catch((e) => { console.error(e); setWeeks([]); });
  }, [year, fanPreview]);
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

  // Prerender.io (public/index.html, middleware.js) snapshots the page for
  // crawlers once prerenderReady is true: here when the weeks and team
  // branding are in (the whole page — every round, note and link — renders
  // from those), or straight away for a code that isn't a team. The same
  // 8s cap every page has, and one frame for Helmet to write the head.
  const validTeam = NFL_TEAM_ABBRS.includes(team);
  // (And the First Pick check, so the snapshot has its image when there is one.)
  const settled = !validTeam || (weeks !== null && teams !== null && classes !== null && fpg.checked);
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
  const nick = (abbr) => teams?.[abbr]?.Team || (NFL_TEAMS[abbr] || abbr).split(" ").pop();
  if (!settled) return <LoadingSpinner label="Loading" size={56} minHeight="calc(60vh / var(--pz, 1))" />;

  // The class is the route's (`year`) — the published week's own class, not the calendar year.
  const [latest, previous] = weeks;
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
  const fullMock = latest ? { href: weeklyYearHref(year), label: `Full ${roundsCount}-round ${year} mock draft` } : null;
  const path = weeklyMockHref(team, year);
  const url = `https://we-draft.com${path}`;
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
  const ogImage = latest ? `https://we-draft.com/api/mock-og?year=${year}&team=${team}&v=${latest.id}` : "";
  const switcher = (
    <>
      {latest && <ShareLinkButton url={url} title={`${teamName} ${year} Mock Draft — We-Draft.com`} ink={heroTeam.ink} bg={c1} isMobile={isMobile} />}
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
      <TradeCard key={`t${i}`} isMobile={isMobile} title={title} sides={[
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
      <TradeCard key={`c${i}`} isMobile={isMobile} title={title} sides={got ? [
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
      <TradeCard isMobile={isMobile} tag="TRADE RECAP" title={`The ${nick(team)} made ${deals} trade${deals === 1 ? "" : "s"}`}
        footer={flipped.length ? `${flipped.map((p) => tradeChip(p).main).join(", ")} came in and went back out in another trade.` : ""}
        sides={[{ team, brand, picks: net(got), heading: "RECEIVED", note: "No picks" }, { team, brand, picks: net(gave), heading: "GAVE UP", note: "No picks" }]} />
    );
  })();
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

  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={url} />
        <meta name="robots" content={latest && !fanPreview ? "index, follow, max-image-preview:large" : "noindex, follow"} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={url} />
        <meta property="og:site_name" content="We-Draft.com" />
        {ogImage && <meta property="og:image" content={ogImage} />}
        {ogImage && <meta property="og:image:width" content="1200" />}
        {ogImage && <meta property="og:image:height" content="630" />}
        {ogImage && <meta property="og:image:alt" content={`${teamName} ${year} mock draft picks`} />}
        <meta name="twitter:card" content={ogImage ? "summary_large_image" : "summary"} />
        <meta name="twitter:title" content={title} />
        <meta name="twitter:description" content={description} />
        {ogImage && <meta name="twitter:image" content={ogImage} />}
        {publishedIso && <meta property="article:modified_time" content={publishedIso} />}
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org", "@type": "WebPage", url, name: headline, description,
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

      <MockPageShell year={year} isMobile={isMobile} adTeam={team} videoPlayerIds={picks.map((p) => p.player?.id).filter(Boolean)} leftRail={<TeamMocksRail current={team} year={year} teams={teams || {}} full={fullMock} />}>
        <Breadcrumbs items={crumbs} />
        <ArticleHero hero={heroTeam} isMobile={isMobile} kicker={fan ? `Weekly Mock Draft · ${year} · Fan-powered` : `Weekly Mock Draft · ${year}`}
          headline={headline} dek={intro} date={updated ? <time dateTime={publishedIso}>Updated {updated}</time> : ""}
          byline={latest && <WeeklyByline />} actions={switcher} />
        {fan && latest && <FanPulseBand pulse={pulse} year={year} isMobile={isMobile} team={team} brand={brand} c1={heroTeam.c1} c2={heroTeam.c2} nick={nick(team)} />}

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
                    {(() => {
                      const key = pickVoteKey(latest?.year, it.pick);
                      const actions = key && <PickVotes key={key} voteKey={key} year={latest.year} team={team} playerId={it.pick.player.id} counts={votes[key]} />;
                      const asPick = { pickNumber: it.pick.overall, round: it.pick.round, currentTeam: it.pick.owner, tradedFrom: it.pick.original !== it.pick.owner ? it.pick.original : null, selection: it.pick.player, note: it.pick.note || "" };
                      const collegeLogo = it.pick.player?.logo || logos[it.pick.player?.id] || "";
                      const card = cardSlots.get(it.pick.slot);
                      const fanPanel = fan ? <FanPickPanel pulse={pulse} pick={asPick} nick={nick(team)} color={c1} isMobile={isMobile} /> : null;
                      return card ? (
                        <CardPickRow isMobile={isMobile} brand={brand} year={year} nick={nick(team)} teamPage collegeLogo={collegeLogo} sub={subOf(it.pick)} actions={actions}
                          notFirst={card.notFirst} eager={it.pick.slot === firstPick?.slot} back={backs[it.pick.player?.id]} headshot={headshots[it.pick.player?.id] || ""} week={weeks?.[0]?.id || ""} espnId={espnIds[it.pick.player?.id] || ""} pick={asPick} fan={fanPanel} />
                      ) : (
                        <PickRow isMobile={isMobile} vertical={isMobile} brand={brand} sub={subOf(it.pick)} teamPage collegeLogo={collegeLogo} headshot={headshots[it.pick.player?.id] || ""} espnId={espnIds[it.pick.player?.id] || ""} actions={actions} pick={asPick} fan={fanPanel} />
                      );
                    })()}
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
            {/* The network's unit, once, after the last pick (user, 2026-12-15). */}
            {homageRetired() && shownRounds.length > 0 && <AdSlot name="teammock-end" style={{ marginTop: 18 }} />}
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
