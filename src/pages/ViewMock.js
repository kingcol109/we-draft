// src/pages/ViewMock.js
//
// /mocks/:mockId/view — a published mock draft, read like a column: the
// author's intro, then one row per pick in the picking team's colors with
// the author's note on that pick — no player grades, it's the author's
// board. The owner gets Share and Edit (CreateMock.jsx) from here; the
// Weekly Mock gets everyone a Share that sends its link (ShareLinkButton,
// previewed by api/mock-og.js's image). The
// site's Weekly Mock (source "weeklyMock", official — utils/draftSim/
// weeklyMock.js) reads like its team pages instead: the article header,
// posted by We-Draft.com (verified), the sim after the fifth pick, each
// trade as a graphic right before the pick it's about (TradeCard), every
// team's page in the left rail (a class with no team pages, 2029's: the
// main class's). Each class's current week lives at /mocks/{year}
// (WeeklyYearPage, below — its /view URL goes there); a past week's stays
// up at /view but is noindexed and points to the current one.
// On the main class's current week (/mocks/2027), every first-round pick
// whose player has a placed action shot gets the card layout (CardPickRow):
// his graphic on the left (FirstPickGraphic.jsx — a team's second first-
// rounder gets its own, by pick number), the pick on the right. Every other
// pick keeps the plain row.
import { Fragment, cloneElement, isValidElement, useEffect, useRef, useState } from "react";
import { useParams, useNavigate, useLocation, Link, Navigate } from "react-router-dom";
import PlayerVideoPlayer from "../components/player/PlayerVideoPlayer";
import { useClassVideo, usePlayerVideos } from "../utils/video/classVideosData";
import PickVideoButton, { useVideoPlay } from "../components/PickVideoButton";
import { doc, getDoc, getDocs, collection, query, where, documentId } from "firebase/firestore";
import { db } from "../firebase";
import { Helmet } from "react-helmet-async";
import LoadingSpinner from "../components/LoadingSpinner";
import ShareMockButton from "../components/ShareMockButton";
import ShareLinkButton from "../components/ShareLinkButton";
import { useAuth } from "../context/AuthContext";
import { fetchNflBranding } from "../utils/draftProfileData";
import { textOn } from "../utils/teamColors";
import {
  loadWeeklyMockSummary, weeklyMockDate, weeklyMockHref, weeklyYearHref, weeklyRoundHref, carriedTradeOf, WEEKLY_YEARS, MAIN_WEEKLY_YEAR, hasTeamPages,
  weekDateOf, weeklyWeekHref,
} from "../utils/weeklyMockNews";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import {
  BLUE, GOLD, INK, MUTED, CARD_SHADOW, BODY_FONT, MOCK_CARD_CSS,
  useIsMobile, MockPageShell, MockHero, heroPill, chip, button, PhoneAd,
  ArticleHero, WeeklyByline, MakeYourOwnBanner, Breadcrumbs, breadcrumbLd, SITE_PUBLISHER, TeamMocksRail, TeamMocksMenu, WeeklyYearSwitch, TradeCard, tradeChip,
} from "../components/MockDraftKit";
import { useFirstPickGraphic } from "../components/FirstPickGraphic";
import { FlipCard, CardBack, FLIP_CSS, teamTheme, loadScoutBacks } from "../components/ScoutCard";
import { STATS_SEASON } from "../utils/risers";
import { fetchEspnSeason } from "../components/PlayerStatsCard";
import { seasonHeadline } from "../utils/profileHub";
import AdSlot from "../ads/AdSlot";
import { homageRetired, useAdsState } from "../ads/adRuntime";
import { useFanPulse, FanPulseStats, FanPickPanel, fanDek, fanLive, introLead, introPreview } from "../components/WeeklyFanPulse";

// Phones: the Homage card goes after this pick of the round.
const PHONE_AD_AFTER = 5;
// The network's in-list unit (ads/AdSlot.jsx): after every 12th pick of the
// round, never as the round's last item (user, 2026-12-15).
const AD_EVERY = 12;
// The Weekly Mock (user, 2026-12-16): the "don't like these picks?" banner
// after pick 3, then an ad after picks 6, 12, 18… — phones and desktop alike.
const WEEKLY_AD_EVERY = 6;
// The Weekly Mock's "Don't like the picks?" goes after this pick of the round.
const BANNER_AFTER = 3;
// The fixed navbar's height (Navbar.js minHeight 66, every width): the round tabs stick just under it.
// Under the navbar — or the top edge while it's tucked away (Navbar.js --wd-nav-offset).
const STICKY_TOP = "var(--wd-nav-offset, 66px)";
const stickyTopPx = () => {
  if (typeof document === "undefined") return 66;
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--wd-nav-offset"));
  return Number.isFinite(v) ? v : 66;
};

// The Weekly Mock's header, in the site's colors (no faded wordmark behind —
// user, 2026-12-22).
const WEEKLY_HERO = { c1: "#00305c", c2: BLUE, ink: "#fff", accent: GOLD };


// mockId: the mock to show, in place of the URL's; yearPage: the class
// whose /mocks/{year} page this is (WeeklyYearPage); yearRound: the round
// its URL names (/mocks/{year}/round-{n} — weeklyRoundHref), on a class page.
// fanPreview: the fan-powered rebrand (user, 2026-12-21 — /mocks-preview/{year},
// WeeklyYearPage): the header band and each pick's fan panel
// (components/WeeklyFanPulse.jsx), round tabs on the preview's own URL, noindex.
// ── A pick's own link (user, 2026-12-26: writers cite one pick) ──
// Every pick on the Weekly Mock's pages is #pick-{n}; its number copies its
// link (PickNumber). Arriving with #pick-{n}, the page scrolls to it under
// the sticky bars and rings it for a moment (usePickHash).
export const pickAnchor = (n) => `pick-${n}`;
export function usePickHash(ready) {
  const { hash } = useLocation();
  const [lit, setLit] = useState(0);
  useEffect(() => {
    const m = /^#pick-(\d+)$/.exec(hash || "");
    if (!ready || !m) return undefined;
    let tries = 0;
    let timer;
    let settles = 0;
    // Cards above it are still loading and push it down: aim again a few
    // times — unless the reader has started scrolling.
    let touched = false;
    const stop = () => { touched = true; };
    const evs = ["wheel", "touchstart", "keydown", "mousedown"];
    evs.forEach((e) => window.addEventListener(e, stop, { passive: true }));
    const aim = (el) => {
      const off = el.getBoundingClientRect().top - (stickyTopPx() + 70);
      if (Math.abs(off) > 30) window.scrollTo({ top: Math.max(0, window.scrollY + off), behavior: "auto" });
    };
    const go = () => {
      const el = document.getElementById(pickAnchor(m[1]));
      if (!el) { if (tries++ < 20) timer = setTimeout(go, 150); return; }
      if (touched) return;
      aim(el);
      if (!settles) { setLit(Number(m[1])); setTimeout(() => setLit(0), 2600); }
      if (settles++ < 6) timer = setTimeout(go, 400);
    };
    timer = setTimeout(go, 50);
    return () => { clearTimeout(timer); evs.forEach((e) => window.removeEventListener(e, stop)); };
  }, [ready, hash]);
  return lit;
}
// The ring on the pick a link landed on.
export const pickLitStyle = (on) => (on ? { borderRadius: 16, boxShadow: `0 0 0 3px ${GOLD}`, transition: "box-shadow .4s" } : { borderRadius: 16, transition: "box-shadow .8s" });

// The pick number's block: with href (the pick's full link), a button that
// copies it ("PICK" reads "COPIED" for a moment); without, as it was.
function PickNumber({ href, style, children, label = "PICK", render }) {
  const [copied, setCopied] = useState(false);
  if (!href) return <span style={style}>{render(label)}</span>;
  const copy = (e) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard?.writeText(href).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  };
  return (
    <button type="button" onClick={copy} title="Copy a link to this pick" aria-label="Copy a link to this pick"
      style={{ ...style, border: "none", padding: 0, margin: 0, font: "inherit", cursor: "pointer", ...(style.borderRight ? { borderRight: style.borderRight } : {}) }}>
      {render(copied ? "COPIED" : label)}
    </button>
  );
}

export default function ViewMock({ mockId: shownId = "", yearPage = "", yearRound = 1, fanPreview = false, weekDate = "", weekPublishedAt = null, prevWeekDate = "" }) {
  const params = useParams();
  const mockId = shownId || params.mockId;
  const navigate = useNavigate();
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const [mock, setMock] = useState(null);
  const [teams, setTeams] = useState({});
  const [loading, setLoading] = useState(true);
  // A class page's round is its URL's (the tabs are links); any other mock's is a tab state.
  const [tabRound, setActiveRound] = useState(1);
  const activeRound = yearPage ? yearRound : tabRound;
  // Changing rounds from further down (the tabs stick under the navbar —
  // user, 2026-12-22): back up to the round's first pick, just under the
  // tabs. From above the list nothing moves; the first pick is in view.
  const tabsRef = useRef(null);
  const listRef = useRef(null);
  const shownRound = useRef(activeRound);
  useEffect(() => {
    if (shownRound.current === activeRound) return;
    shownRound.current = activeRound;
    const list = listRef.current;
    if (!list) return;
    const y = list.getBoundingClientRect().top + window.scrollY - (stickyTopPx() + (tabsRef.current?.offsetHeight || 0) + 8);
    if (window.scrollY > y) window.scrollTo(0, Math.max(0, y));
  }, [activeRound]);
  const [ownerLabel, setOwnerLabel] = useState("");
  const [brandingDone, setBrandingDone] = useState(false);
  // The current Weekly Mock's id for this mock's class (its summary), to
  // tell a past week's apart; null for any other mock.
  const [currentWeekly, setCurrentWeekly] = useState(undefined);
  // When that week was published — the date its team pages and the sitemap use.
  const [currentPublishedAt, setCurrentPublishedAt] = useState(null);
  // …and its week's id (weeklyMocks/{id}) — the cards' graphics lock to it.
  const [currentWeekId, setCurrentWeekId] = useState("");
  // The day the week before the current one was published — the header's
  // "Last week" link (a dated week gets its own from WeeklyWeekPage).
  const [lastWeekDate, setLastWeekDate] = useState("");
  // Which classes have a published Weekly Mock, for the switch: { [year]: bool }.
  const [classes, setClasses] = useState(null);
  useEffect(() => {
    Promise.all(WEEKLY_YEARS.map((y) => loadWeeklyMockSummary(y))).then((all) => setClasses(Object.fromEntries(WEEKLY_YEARS.map((y, i) => [y, !!all[i]]))));
  }, []);

  useEffect(() => { fetchNflBranding().then(setTeams).catch(() => {}).finally(() => setBrandingDone(true)); }, []);
  const litPick = usePickHash(!loading && !!mock);
  const weeklyClass = mock?.source === "weeklyMock" && mock?.official ? String(mock.draftClass || "") : "";
  // The current class's Weekly Mock plays one of its prospects' videos,
  // rotating among the newest (utils/video/classVideos.js — user, 2026-12-27):
  // top of the side column when it's up, else under the first pick.
  const classVid = useClassVideo(weeklyClass, { on: !!weeklyClass });
  const [railsUp, setRailsUp] = useState(false);
  // Play buttons (user, 2026-12-29): every pick with a video. It plays in the
  // side column's player when there is one, else under the button.
  const playerVideos = usePlayerVideos(!!weeklyClass);
  const { live: adsLive } = useAdsState();
  const inRail = railsUp && !!classVid;
  const { playing, play, stop } = useVideoPlay(inRail);
  // Another round: a video under one of the old round's picks went with it.
  useEffect(() => { if (!inRail) stop(); }, [activeRound, inRail, stop]);
  useEffect(() => {
    if (loading) return;
    if (!weeklyClass) { setCurrentWeekly(null); return; }
    loadWeeklyMockSummary(weeklyClass).then((s) => { setCurrentPublishedAt(s?.publishedAt || null); setCurrentWeekId(s?.weekId || ""); setCurrentWeekly(s?.mockId || null); });
  }, [loading, weeklyClass]);
  useEffect(() => {
    if (!weeklyClass || !yearPage || weekDate || fanPreview) return undefined;
    let live = true;
    loadWeeklyMockSummary(weeklyClass)
      .then((s) => (s?.prevWeekId ? getDoc(doc(db, "weeklyMocks", s.prevWeekId)) : null))
      .then((d) => live && setLastWeekDate(d?.exists() ? weekDateOf(d.data().publishedAt) : ""))
      .catch(() => {});
    return () => { live = false; };
  }, [weeklyClass, yearPage, weekDate, fanPreview]);

  useEffect(() => {
    const load = async () => {
      try {
        // The fan preview: its own run (compSnapshots/weeklyMockPreview_{year}),
        // when there is one, in place of the published week.
        const prev = fanPreview && yearPage ? await getDoc(doc(db, "compSnapshots", `weeklyMockPreview_${yearPage}`)).catch(() => null) : null;
        if (prev?.exists() && prev.data().mock) { setMock({ id: `preview-${yearPage}`, ...prev.data().mock }); return; }
        const snap = await getDoc(doc(db, "mockDrafts", mockId));
        if (!snap.exists()) return;
        const data = { id: snap.id, ...snap.data() };
        setMock(data);
        if (data.ownerId) {
          const userSnap = await getDoc(doc(db, "users", data.ownerId));
          if (userSnap.exists()) {
            const u = userSnap.data();
            setOwnerLabel(u.username || "Anonymous Scout"); // never an email: this page is public
          }
        }
      } catch (err) { console.error(err); }
      finally { setLoading(false); }
    };
    load();
  }, [mockId, fanPreview, yearPage]);

  // The Weekly Mock's headshots (playerPhotos/{playerId}.headshot — Admin →
  // Content → Photos): { [playerId]: url }, 30 ids a query. Community mocks
  // don't show them.
  const [headshots, setHeadshots] = useState({});
  // …and which of them have an action shot placed for the First Pick graphic
  // (the same read): { [playerId]: true } — null until it's in.
  const [graphicIds, setGraphicIds] = useState(null);
  // …their ESPN ids (the cards' season lines): { [playerId]: id }.
  const [espnIds, setEspnIds] = useState({});
  useEffect(() => {
    if (!weeklyClass || !mock?.picks) return undefined;
    const ids = [...new Set(Object.values(mock.picks).map((p) => p.selection?.id).filter(Boolean))];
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
  }, [weeklyClass, mock]);

  // The first-round cards' backs (ScoutCard.jsx — his profile, the
  // community's read, his season): { [playerId]: { profile, scout, stats } }.
  const [backs, setBacks] = useState({});
  useEffect(() => {
    if (!weeklyClass || !mock?.picks || !graphicIds) return undefined;
    const list = Object.values(mock.picks).filter((p) => p.round === 1 && p.selection?.id && graphicIds[p.selection.id])
      .map((p) => ({ id: p.selection.id, pos: p.selection.Position, espnId: espnIds[p.selection.id] }));
    if (!list.length) return undefined;
    let live = true;
    loadScoutBacks(list).then((b) => live && setBacks(b)).catch(() => {});
    return () => { live = false; };
  }, [weeklyClass, mock, graphicIds, espnIds]);
  // fan: the fan-powered page — the preview, or the current week once it
  // was published after the launch (fanLive); older weeks keep the old look.
  const fan = !!weeklyClass && (fanPreview || (!!mock && currentWeekly === mock.id && fanLive(currentPublishedAt)));
  const pulse = useFanPulse(mock?.id === `preview-${yearPage}` ? `preview_${yearPage}` : currentWeekId, fan);

  // Prerender.io's cue (public/index.html): the mock, its team branding and
  // the current-week lookup all in — or the mock not found. 8s cap, then a
  // frame for Helmet to write the head.
  const settled = !loading && brandingDone && currentWeekly !== undefined && classes !== null;
  useEffect(() => {
    window.prerenderReady = false;
    const t = setTimeout(() => { window.prerenderReady = true; }, 8000);
    return () => clearTimeout(t);
  }, [mockId]);
  useEffect(() => {
    if (!settled) return undefined;
    const frame = requestAnimationFrame(() => { window.prerenderReady = true; });
    return () => cancelAnimationFrame(frame);
  }, [settled]);

  if (loading || (mock && weeklyClass && currentWeekly === undefined)) return <LoadingSpinner label="Loading" size={56} minHeight="calc(60vh / var(--pz, 1))" />;

  if (!mock) return (
    <div style={{ maxWidth: 600, margin: "80px auto", padding: "0 20px", textAlign: "center", fontFamily: "'Arial Black', Arial, sans-serif" }}>
      {/* Missing (or private to someone else): a real 404 for crawlers. */}
      <Helmet>
        <title>Mock Draft Not Found | We-Draft</title>
        <meta name="robots" content="noindex, follow" />
        <meta name="prerender-status-code" content="404" />
      </Helmet>
      <div style={{ fontWeight: 900, fontSize: 18, color: BLUE, marginBottom: 16 }}>Mock draft not found.</div>
      <button onClick={() => navigate("/mocks")} style={button("blue", false)}>← All Mocks</button>
    </div>
  );

  const picksArray = Object.values(mock.picks || {}).sort((a, b) => a.pickNumber - b.pickNumber);
  const rounds = mock.rounds || 1;
  const availableRounds = [...new Set(picksArray.map((p) => p.round))].sort((a, b) => a - b);
  const roundPicks = picksArray.filter((p) => p.round === activeRound);
  const totalPicks = picksArray.filter((p) => p.selection).length;
  const isOwner = !!(user && mock.ownerId === user.uid);
  const weekly = mock.source === "weeklyMock" && !!mock.official;
  // The week's intro (mockDrafts.weeklyIntro — written each week with the
  // pick notes, scripts/weeklyMockNotes.cjs intros; user, 2026-12-22): the
  // header's dek, and it replaces the gold lede (2028's draft-order note is
  // folded into it).
  // Round 1's page only: rounds 2+ (/mocks/{year}/round-{n}) keep their own
  // round dek, so seven URLs don't repeat one block (user, 2026-12-22).
  const weeklyIntroText = weekly ? (mock.weeklyIntro || "").trim() : "";
  const weeklyIntro = yearPage && activeRound > 1 ? "" : weeklyIntroText;
  const intro = weeklyIntroText ? "" : (mock.description || "").trim();
  const year = mock.draftClass || "2027";
  // The current week is dated by when it was published, same as its team
  // pages and the sitemap; anything else by its last edit.
  const dateTs = weekDate && weekPublishedAt ? weekPublishedAt : weekly && currentWeekly === mock.id && currentPublishedAt ? currentPublishedAt : mock.updatedAt;
  const updated = weeklyMockDate(dateTs);
  const modifiedIso = weekly ? dateTs?.toDate?.()?.toISOString() || "" : "";
  // The current week's own URL is its class's page.
  if (weekly && !yearPage && currentWeekly === mock.id) return <Navigate to={weeklyYearHref(year)} replace />;
  // A round this mock doesn't have (/mocks/2028/round-6 while 2028 is 3 rounds): its first.
  if (yearPage && yearRound > 1 && !availableRounds.includes(yearRound)) return <Navigate to={weeklyYearHref(yearPage)} replace />;
  // A past week's Weekly Mock: still readable, not indexed.
  const pastWeek = weekly && !!currentWeekly && currentWeekly !== mock.id && !fanPreview;
  // A dated week (/mocks/{year}/{date}) is a copy of a week for citing; its
  // canonical is the class page (user, 2026-12-26: writers' links should
  // count for the main mock), so it carries no noindex of its own — the
  // canonical alone says which page ranks.
  const indexable = (mock.visibility === "public" && !pastWeek && !fanPreview) || !!weekDate;
  // A class with no team pages (2029's) isn't called weekly on the page.
  const mockLabel = hasTeamPages(year) ? "Weekly Mock Draft" : "Mock Draft";
  // A class page past Round 1 (/mocks/{year}/round-{n}) is its own page:
  // own title, description, canonical and crumb; the page itself looks the same.
  const roundPage = yearPage && activeRound > 1 ? activeRound : 0;
  const crumbs = weekly ? [
    { name: "Home", href: "/" }, { name: "Mock Drafts", href: "/mocks" }, { name: `${year} ${mockLabel}`, href: weeklyYearHref(year) },
    ...(weekDate ? [{ name: `Week of ${weeklyMockDate(dateTs) || weekDate}`, href: weeklyWeekHref(year, weekDate) }] : pastWeek ? [{ name: mock.name || "Past week", href: `/mocks/${mockId}/view` }] : []),
    ...(roundPage ? [{ name: `Round ${roundPage}`, href: weeklyRoundHref(year, roundPage) }] : []),
  ] : null;
  const nick = (abbr) => teams[abbr]?.Team || (NFL_TEAMS[abbr] || abbr).split(" ").pop();
  const switchYears = WEEKLY_YEARS.filter((y) => y === year || classes?.[y]);
  // Team pages to link to — none for a whole-mock-only class (2029).
  const teamPages = weekly && hasTeamPages(year);
  // ShareMockButton takes an already-normalized picks shape — here that's
  // just renaming .selection to .player.
  // The Weekly Mock's trades, each by the pick a team moved up to (saved
  // trades: tradesFromSim's { up, down, at, upGot, downGot }).
  const tradesAt = {};
  (weekly ? mock.trades || [] : []).forEach((t) => { if (t.at) (tradesAt[t.at] || (tradesAt[t.at] = [])).push(t); });
  const brandOf = (abbr) => teams[abbr] || {};
  // A team's name or logo opens its own mock (user, 2026-12-29); its team page when the class has none.
  const teamHrefOf = (abbr) => (!teamPages ? `/nfl/${String(abbr).toLowerCase()}` : fanPreview ? `/mocks-preview/${year}/${String(abbr).toLowerCase()}` : weeklyMockHref(abbr, year));
  const tradeCards = (pick) => {
    const cards = (tradesAt[pick.pickNumber] || []).map((t, i) => (
      <TradeCard key={`t${i}`} hrefOf={teamHrefOf} isMobile={isMobile} title={`The ${nick(t.up)} move up to No. ${t.at} with the ${nick(t.down)}`} sides={[
        { team: t.up, brand: brandOf(t.up), picks: t.upGot.map((p) => tradeChip(p, t.down)) },
        { team: t.down, brand: brandOf(t.down), picks: t.downGot.map((p) => tradeChip(p, t.up)) },
      ]} />
    ));
    // The next class's: a pick a trade in the main class's mock sent here.
    const c = weekly && carriedTradeOf(mock.carriedTrades, { round: pick.round, original: pick.originalTeam, owner: pick.currentTeam });
    if (c) {
      cards.push(
        <TradeCard key="carried" hrefOf={teamHrefOf} isMobile={isMobile} title={`Acquired from the ${nick(c.from)} in our ${MAIN_WEEKLY_YEAR} mock draft`} sides={[
          { team: c.to, brand: brandOf(c.to), picks: [{ main: `No. ${pick.pickNumber}`, sub: `${year} Round ${pick.round}` }] },
          { team: c.from, brand: brandOf(c.from), note: `Traded in our ${MAIN_WEEKLY_YEAR} mock` },
        ]} />,
      );
    }
    return cards;
  };
  // The card layout: the main class's current week, every first-round pick
  // whose player has a placed shot (graphicIds) — a team's first pick with
  // its team page's graphic, a second first-rounder with its own
  // (notFirstPicks: drawn by its pick number).
  const cardPicks = new Set();
  const notFirstPicks = new Set();
  if (weekly && hasTeamPages(yearPage) && !pastWeek && graphicIds) {
    const seen = new Set();
    picksArray.forEach((p) => {
      const first = !seen.has(p.currentTeam);
      seen.add(p.currentTeam);
      if (p.round !== 1 || !p.selection?.id || !graphicIds[p.selection.id]) return;
      cardPicks.add(p.pickNumber);
      if (!first) notFirstPicks.add(p.pickNumber);
    });
  }
  // The preview's team links: that team's preview page.
  const previewTeamHref = (pick) => (fanPreview && teamPages ? `/mocks-preview/${year}/${String(pick.currentTeam).toLowerCase()}` : "");
  const sharePicks = roundPicks.map((p) => ({ pickNumber: p.pickNumber, currentTeam: p.currentTeam, tradedFrom: p.tradedFrom, player: p.selection }));

  const headline = weekly ? `${rounds}-Round ${year} NFL Mock Draft` : mock.name || "Mock Draft";
  const pickSpan = roundPicks.length ? `picks ${roundPicks[0].pickNumber}–${roundPicks[roundPicks.length - 1].pickNumber}` : "";
  const title = roundPage ? `${year} NFL Mock Draft: Round ${roundPage} | We-Draft` : `${headline} | We-Draft`;
  const firstPick = picksArray.find((p) => p.selection);
  // A class with no team pages (2029's) has its own dek.
  const roundNames = roundPage ? [...new Set(roundPicks.map((p) => p.selection && `${p.selection.First} ${p.selection.Last}`).filter(Boolean))].slice(0, 2) : [];
  const description = roundPage
    ? `Round ${roundPage} of the latest We-Draft.com ${year} NFL mock draft${pickSpan ? `, ${pickSpan}` : ""}${roundNames.length ? `, starting with ${roundNames.join(" and ")}` : ""}: every pick and how it fits the team, updated every week.`
    : weekly && !teamPages
    ? `View the future faces of the NFL early with the We-Draft.com ${year} NFL Mock Draft. Because the class is so far away, the current player pool is very thin. The draft order is randomized and this mock is meant to reflect ${year} prospects' current talent level rather than NFL team needs.`
    : weekly
    ? `The latest We-Draft.com ${year} NFL mock draft: ${rounds === 1 ? "the first round" : `all ${rounds} rounds`} of projected picks, made by the Draft Sim from community player grades, team needs and each staff's draft history, and updated every week.`
    : intro
    ? intro.slice(0, 155) + (intro.length > 155 ? "…" : "")
    : `A ${mock.draftClass || ""} NFL mock draft${ownerLabel ? ` by ${ownerLabel}` : ""}${firstPick ? `, with ${firstPick.selection.First} ${firstPick.selection.Last} at No. ${firstPick.pickNumber}` : ""}.`;
  const url = `https://we-draft.com${weekDate ? weeklyWeekHref(year, weekDate, activeRound) : yearPage ? weeklyRoundHref(yearPage, activeRound) : `/mocks/${mockId}/view`}`;
  // The address search engines credit: a dated week's is its class page.
  const canonical = weekDate ? `https://we-draft.com${weeklyRoundHref(year, activeRound)}` : url;
  // What Share sends: the class's page (Round 1), whatever round is open —
  // and, for a writer, this week's own address (never changes).
  const shareUrl = yearPage ? `https://we-draft.com${weeklyYearHref(yearPage)}` : url;
  const thisWeek = weekly ? weekDate || weekDateOf(dateTs) : "";
  const weekShare = thisWeek ? { url: `https://we-draft.com${weeklyWeekHref(year, thisWeek, activeRound)}`, label: `This week's version (${weeklyMockDate(dateTs) || thisWeek}) · never changes` } : null;
  // Each pick's link: this page's address (a dated week's when it's one) + #pick-{n}.
  const pickHrefOf = (n) => (weekly ? `${url}#${pickAnchor(n)}` : "");
  // The Weekly Mock's link preview: its first picks, drawn by api/mock-og.js
  // (the week's id only keys the cache). A past week's has none — the image
  // is always the current week's.
  const ogImage = weekly && !pastWeek ? `https://we-draft.com/api/mock-og?year=${year}&v=${mock.id}` : "";
  const heroActions = (
    <>
      {weekly && <ShareLinkButton url={shareUrl} title={`${year} NFL Mock Draft — We-Draft.com`} ink="#fff" bg={WEEKLY_HERO.c1} isMobile={isMobile} week={weekShare} />}
      {isOwner && !weekly && (
        <ShareMockButton
          mockName={mock.name}
          ownerLabel={ownerLabel}
          roundLabel={`Round ${activeRound}`}
          totalRounds={rounds}
          visibility={mock.visibility}
          picks={sharePicks}
          teams={teams}
          filenamePrefix={`WeDraft_${(mock.name || "MockDraft").replace(/\s+/g, "")}_Rd${activeRound}`}
          draftClass={mock.draftClass}
          mockUrl={url}
        />
      )}
      {isOwner && <button onClick={() => navigate(`/mocks/${mockId}`)} style={button("gold", isMobile)}>Edit</button>}
      {weekly && !pastWeek && !weekDate && switchYears.length > 1
        ? <WeeklyYearSwitch years={switchYears} current={year} hrefOf={weeklyYearHref} ink="#fff" bg={WEEKLY_HERO.c1} isMobile={isMobile} />
        : <button onClick={() => navigate("/mocks")} style={button("ghost", isMobile)}>All Mocks</button>}
    </>
  );

  // The class video's player (classVid, above) — or, in the side column, the
  // pick's whose play button was clicked.
  const railPlaying = inRail && playing;
  const classPlayer = classVid ? <PlayerVideoPlayer video={railPlaying ? playing.video : classVid} play={railPlaying ? playing.n : 0} color={BLUE} gold={GOLD} isMobile={isMobile} label={railPlaying ? "Now playing" : `${year} class film`} /> : null;
  const videoOf = (pick) => {
    const v = weekly && playerVideos[pick.selection?.id];
    if (!v || !(v.video || adsLive)) return null;
    const b = teams[pick.currentTeam] || {};
    return <PickVideoButton name={`${pick.selection.First} ${pick.selection.Last}`} video={v} on={playing?.key === pick.pickNumber} n={playing?.n} inline={!inRail} onPlay={(x, el) => play(pick.pickNumber, x, el)}
      color={b.Color1 || BLUE} gold={b.Color2 || GOLD} ink={textOn(b.Color1 || BLUE, b.Color2 || GOLD)} isMobile={isMobile} />;
  };
  // Desktop, the weekly mock: the Teams menu in the round bar.
  const teamsMenu = weekly && !isMobile;
  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={weeklyIntro ? introLead(weeklyIntro, year, description) : description} />
        <link rel="canonical" href={canonical} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={weeklyIntro ? introPreview(weeklyIntro, description) : description} />
        <meta property="og:url" content={url} />
        <meta property="og:site_name" content="We-Draft.com" />
        {ogImage && <meta property="og:image" content={ogImage} />}
        {ogImage && <meta property="og:image:width" content="1200" />}
        {ogImage && <meta property="og:image:height" content="630" />}
        {ogImage && <meta property="og:image:alt" content={`${year} NFL mock draft — the first picks`} />}
        <meta name="twitter:card" content={ogImage ? "summary_large_image" : "summary"} />
        <meta name="twitter:title" content={title} />
        <meta name="twitter:description" content={weeklyIntro ? introPreview(weeklyIntro, description) : description} />
        {ogImage && <meta name="twitter:image" content={ogImage} />}
        {!indexable && <meta name="robots" content="noindex, follow" />}
        {modifiedIso && <meta property="article:modified_time" content={modifiedIso} />}
        {weekly && <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org", "@type": "WebPage", url, name: roundPage ? `${year} NFL Mock Draft: Round ${roundPage}` : headline, description: weeklyIntro ? introLead(weeklyIntro, year, description) : description,
          ...(modifiedIso ? { dateModified: modifiedIso } : {}), inLanguage: "en-US",
          isPartOf: { "@type": "WebSite", name: "We-Draft", url: "https://we-draft.com" }, publisher: SITE_PUBLISHER,
        })}</script>}
        {crumbs && <script type="application/ld+json">{JSON.stringify(breadcrumbLd(crumbs))}</script>}
      </Helmet>
      <style>{MOCK_CARD_CSS}</style>
      <style>{FLIP_CSS}</style>

      <MockPageShell year={mock.draftClass || "2027"} adContent isMobile={isMobile} railTop={classPlayer} railWide={!!classPlayer} onRails={setRailsUp}>
        {weekly ? (
          <>
            <Breadcrumbs items={crumbs} />
            {(pastWeek || weekDate) && (
              <div style={{ background: "#fff8e6", border: "1px solid #f6c56b", borderRadius: 12, padding: "10px 14px", marginBottom: 12, fontFamily: BODY_FONT, fontSize: 14, color: "#2a313d" }}>
                {weekDate
                  ? <>This is the {year} mock as published {weeklyMockDate(dateTs) || weekDate}; this page doesn&apos;t change. {pastWeek ? <Link to={weeklyYearHref(year)} style={{ color: BLUE, fontWeight: 800 }}>See this week&apos;s {mockLabel} →</Link> : <Link to={weeklyYearHref(year)} style={{ color: BLUE, fontWeight: 800 }}>It&apos;s also this week&apos;s {mockLabel} →</Link>}</>
                  : <>This is a past week&apos;s mock. <Link to={weeklyYearHref(year)} style={{ color: BLUE, fontWeight: 800 }}>See this week&apos;s {mockLabel} →</Link></>}
              </div>
            )}
            <ArticleHero hero={WEEKLY_HERO} isMobile={isMobile} kicker={fan ? `${mockLabel} · ${year} · Fan-powered` : `${mockLabel} · ${year}`}
              headline={headline} wideDek={!!weeklyIntro} dek={weeklyIntro || (fan && teamPages ? fanDek(year, rounds) : description)} date={updated ? `Updated ${updated}` : ""} byline={<WeeklyByline />} actions={heroActions}
              dateLink={(weekDate ? prevWeekDate : lastWeekDate) ? { href: weeklyWeekHref(year, weekDate ? prevWeekDate : lastWeekDate, activeRound), label: pastWeek ? "Week before" : "Last week" } : null}
              footer={fan ? <FanPulseStats pulse={pulse} year={year} isMobile={isMobile} accent={WEEKLY_HERO.accent || GOLD} ink={WEEKLY_HERO.ink} /> : null} />
          </>
        ) : (
          <MockHero
            eyebrow={`${mock.draftClass || ""} Mock Draft`}
            title={mock.name || "Untitled Mock Draft"}
            watermark={mock.draftClass}
            isMobile={isMobile}
            actions={heroActions}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              {ownerLabel && (
                <span style={{ fontSize: 14, fontWeight: 700, color: "rgba(255,255,255,0.8)", fontFamily: BODY_FONT, marginRight: 4 }}>
                  By <strong style={{ color: "#fff" }}>{ownerLabel}</strong>
                </span>
              )}
              <span style={heroPill}>{rounds} Round{rounds !== 1 ? "s" : ""}</span>
              <span style={heroPill}>{totalPicks} Picks</span>
              {mock.visibility !== "public" && <span style={{ ...heroPill, background: "rgba(0,0,0,0.25)" }}>Private</span>}
              {updated && <span style={{ fontSize: 12, fontWeight: 700, color: "rgba(255,255,255,0.6)", fontFamily: BODY_FONT }}>Updated {updated}</span>}
            </div>
          </MockHero>
        )}

        {/* The author's intro, as the column's lede. */}
        {intro && (
          <div style={{ background: "#fff", borderRadius: 14, boxShadow: CARD_SHADOW, borderLeft: `5px solid ${GOLD}`, padding: isMobile ? "14px 16px" : "20px 26px", marginBottom: 18 }}>
            {intro.split(/\n{2,}/).map((para, i) => (
              <p key={i} style={{ margin: i ? "12px 0 0" : 0, fontSize: isMobile ? 15 : 17, lineHeight: 1.65, color: "#2a313d", fontFamily: "Georgia, 'Times New Roman', serif", whiteSpace: "pre-line" }}>
                {para}
              </p>
            ))}
          </div>
        )}

        {/* Phone, the weekly mock: jump to a team's own mock (user, 2026-11-19) — right above the rounds. */}
        {weekly && isMobile && <TeamMockSelect year={teamPages ? year : MAIN_WEEKLY_YEAR} />}
        {(availableRounds.length > 1 || teamsMenu) && (
          <div ref={tabsRef} style={{
            display: "flex", alignItems: "center", gap: 6, position: "sticky", top: STICKY_TOP, zIndex: 40, transition: "top .25s ease",
            margin: isMobile ? "0 -10px 12px" : "0 -8px 12px", padding: isMobile ? "8px 10px" : "8px",
            background: "rgba(244,246,249,0.94)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
          }}>
            {/* Desktop: every team's mock, left of the rounds (user, 2026-12-22 — was the left column). */}
            {teamsMenu && <TeamMocksMenu year={teamPages ? year : MAIN_WEEKLY_YEAR} teams={teams} style={{ marginRight: 6 }} />}
            <div role="tablist" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {availableRounds.length > 1 && availableRounds.map((r) => (yearPage ? (
              // A class page's tabs are links (each round its own URL, so
              // crawlers reach them); replace keeps Back and the scroll as
              // the old buttons left them.
              <Link key={r} role="tab" aria-selected={r === activeRound} to={fanPreview ? `/mocks-preview/${yearPage}${r > 1 ? `?round=${r}` : ""}` : weekDate ? weeklyWeekHref(yearPage, weekDate, r) : weeklyRoundHref(yearPage, r)} replace
                style={{ ...chip(r === activeRound, isMobile), borderRadius: 8, textDecoration: "none", display: "inline-block", lineHeight: "normal" }}>
                {isMobile ? `R${r}` : `Round ${r}`}
              </Link>
            ) : (
              <button key={r} role="tab" aria-selected={r === activeRound} onClick={() => setActiveRound(r)} style={{ ...chip(r === activeRound, isMobile), borderRadius: 8 }}>
                {isMobile ? `R${r}` : `Round ${r}`}
              </button>
            )))}
            </div>
          </div>
        )}

        <div ref={listRef} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {roundPicks.map((pick, i) => (
            <Fragment key={pick.pickNumber}>
              {tradeCards(pick)}
              <div id={pickAnchor(pick.pickNumber)} style={pickLitStyle(litPick === pick.pickNumber)}>
              {cardPicks.has(pick.pickNumber)
                ? <CardPickRow video={videoOf(pick)} pickHref={pickHrefOf(pick.pickNumber)} pick={pick} brand={teams[pick.currentTeam] || {}} isMobile={isMobile} year={year} teamMock={teamPages ? year : ""} nick={nick(pick.currentTeam)} eager={i < 2} notFirst={notFirstPicks.has(pick.pickNumber)} back={backs[pick.selection?.id]} headshot={headshots[pick.selection?.id] || ""} week={currentWeekId} espnId={espnIds[pick.selection?.id] || ""} fan={fan ? <FanPickPanel pulse={pulse} pick={pick} nick={nick(pick.currentTeam)} color={(teams[pick.currentTeam] || {}).Color1 || BLUE} isMobile={isMobile} /> : null} picksHref={previewTeamHref(pick)} />
                : <PickRow video={videoOf(pick)} pickHref={pickHrefOf(pick.pickNumber)} pick={pick} brand={teams[pick.currentTeam] || {}} isMobile={isMobile} teamMock={teamPages ? year : ""} vertical={weekly && isMobile} headshot={weekly ? headshots[pick.selection?.id] || "" : ""} espnId={weekly ? espnIds[pick.selection?.id] || "" : ""} fan={fan ? <FanPickPanel pulse={pulse} pick={pick} nick={nick(pick.currentTeam)} color={(teams[pick.currentTeam] || {}).Color1 || BLUE} isMobile={isMobile} /> : null} teamHref={previewTeamHref(pick)} />}
              </div>
              {classPlayer && !railsUp && !playing && i === 0 && <div style={{ margin: "4px 0", maxWidth: 600 }}>{classPlayer}</div>}
              {weekly && i === Math.min(BANNER_AFTER, roundPicks.length) - 1 && <MakeYourOwnBanner c1={BLUE} c2={GOLD} ink="#fff" isMobile={isMobile} margin="4px 0" />}
              {i === Math.min(PHONE_AD_AFTER, roundPicks.length) - 1 && <PhoneAd isMobile={isMobile} preferTeam={roundPicks[0]?.currentTeam || ""} />}
              {homageRetired() && (i + 1) % (weekly ? WEEKLY_AD_EVERY : AD_EVERY) === 0 && i < roundPicks.length - 1 && <AdSlot name="mock-list" index={(i + 1) / (weekly ? WEEKLY_AD_EVERY : AD_EVERY) - 1} style={{ margin: "8px 0" }} />}
            </Fragment>
          ))}
        </div>
        {/* Phones have no side rail: every team's mock, at the bottom. */}
        {weekly && isMobile && <div style={{ marginTop: 22 }}><TeamMocksRail year={teamPages ? year : MAIN_WEEKLY_YEAR} teams={teams} columns={8} /></div>}
      </MockPageShell>
    </>
  );
}

// His season line under a pick (user, 2026-11-24 — the notes no longer quote
// stats): seasonHeadline's three numbers for his position from ESPN (by his
// headshot's ESPN id), fetched once he scrolls near — nothing for an
// offensive lineman (or a specialist — seasonHeadline has no line for one),
// a player with no ESPN id, or no season.
const seasonCache = new Map();
const seasonOf = (espnId) => {
  if (!seasonCache.has(espnId)) seasonCache.set(espnId, fetchEspnSeason(espnId).catch(() => null));
  return seasonCache.get(espnId);
};
const NO_LINE = ["OL", "OT", "OG", "G", "C", "IOL", "T", "K", "P", "LS"];
const isOffensiveLine = (pos) => NO_LINE.includes(String(pos || "").toUpperCase());
export function PickStats({ pos, espnId, color = BLUE, isMobile = false }) {
  const ref = useRef(null);
  const [stats, setStats] = useState(null);
  const skip = !espnId || isOffensiveLine(pos);
  useEffect(() => {
    if (skip || !ref.current) return undefined;
    let live = true;
    const load = () => seasonOf(espnId).then((s) => { if (live) setStats(seasonHeadline(pos, s)); });
    if (typeof IntersectionObserver === "undefined") { load(); return () => { live = false; }; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((en) => en.isIntersecting)) { io.disconnect(); load(); }
    }, { rootMargin: "400px 0px" });
    io.observe(ref.current);
    return () => { live = false; io.disconnect(); };
  }, [skip, espnId, pos]);
  if (skip) return null;
  return (
    <div ref={ref} style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: isMobile ? "4px 12px" : "4px 16px", marginTop: stats?.length ? 8 : 0, minHeight: 1 }}>
      {stats?.length > 0 && (
        <>
          <span style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.14em", color: "#7a8597", textTransform: "uppercase" }}>{STATS_SEASON}</span>
          {stats.map(([label, value]) => (
            <span key={label} style={{ display: "inline-flex", alignItems: "baseline", gap: 4 }}>
              <span style={{ fontSize: isMobile ? 15 : 17, fontWeight: 900, color, fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>{value}</span>
              <span style={{ fontSize: 10, fontWeight: 800, color: "#7a8597", letterSpacing: "0.06em", textTransform: "uppercase" }}>{label}</span>
            </span>
          ))}
        </>
      )}
    </div>
  );
}

// A pick note, with any "[Name](/staff/…)" in it — the weekly mock's GM and
// head coach mentions (utils/draftSim/pickNotes.js) — as a link to that
// site page in a new tab. Only site paths; anything else stays text.
export function NoteText({ text }) {
  const parts = String(text).split(/(\[[^\]]+\]\(\/[\w/-]+\))/g);
  return parts.map((part, i) => {
    const m = part.match(/^\[([^\]]+)\]\((\/[\w/-]+)\)$/);
    return m
      ? <a key={i} href={m[2]} target="_blank" rel="noopener noreferrer" style={{ color: BLUE, fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 2 }}>{m[1]}</a>
      : <Fragment key={i}>{part}</Fragment>;
  });
}

// One pick, DraftOrderPage's row: the number on the team's color, then the
// player, the team and the author's note underneath. The weekly mock's team
// pages (WeeklyTeamMock.jsx) pass teamPage: one team, so no team name — the
// player's college logo, bigger, in place of the NFL one (collegeLogo), a
// bigger wordmark, sub (what the pick was last week) and a View more link
// to the player's page after the write-up. The full Weekly Mock passes
// teamMock (its class): a link under each pick to all of that team's picks
// (/mocks/{team}, WeeklyTeamMock.jsx). A trade is its own card before the
// row (MockDraftKit's TradeCard). vertical: the pick label turned to read
// bottom to top in a narrower strip (the Weekly Mock's pages, on phones) —
// the number anchored in the strip's middle, "PICK" hanging off below it.
// headshot (the Weekly Mock: its team pages and the full mock): the
// player's photo where the logo goes, the logo as a small badge on its
// corner — his college's on a team page, the NFL team's (linked to its
// mock) on the full mock. video: his play button (PickVideoButton.jsx).
// actions: shown at the right end of the card's bottom row (a team page's
// up / down votes, components/PickVotes.jsx).
// The weekly mock's team picker (phone): "Select team" until one's picked,
// then that team's weekly mock (/mocks/{abbr} — weeklyMockHref).
function TeamMockSelect({ year }) {
  const navigate = useNavigate();
  const teams = [...NFL_TEAM_ABBRS].sort((a, b) => (NFL_TEAMS[a] || a).localeCompare(NFL_TEAMS[b] || b));
  return (
    <label style={{ display: "block", position: "relative", marginBottom: 10 }}>
      <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>View a team's {year} mock draft</span>
      <select value="" onChange={(e) => { if (e.target.value) navigate(weeklyMockHref(e.target.value, year)); }}
        style={{
          width: "100%", appearance: "none", WebkitAppearance: "none", padding: "12px 40px 12px 14px", borderRadius: 10,
          border: `2px solid ${BLUE}`, background: "#fff", color: BLUE, fontFamily: BODY_FONT, fontSize: 15, fontWeight: 900,
          letterSpacing: "0.04em", textTransform: "uppercase", boxShadow: CARD_SHADOW, cursor: "pointer",
        }}>
        <option value="">Select team</option>
        {teams.map((t) => <option key={t} value={t}>{NFL_TEAMS[t] || t}</option>)}
      </select>
      <span aria-hidden="true" style={{ position: "absolute", right: 14, top: "50%", transform: "translateY(-50%)", color: BLUE, fontSize: 14, fontWeight: 900, pointerEvents: "none" }}>▾</span>
    </label>
  );
}

export function PickRow({ pick, brand, isMobile, sub = null, teamPage = false, collegeLogo = "", headshot = "", teamMock = "", vertical = false, actions = null, espnId = "", fan = null, teamHref = "", pickHref = "", video = null }) {
  const player = pick.selection;
  const c1 = brand.Color1 || BLUE;
  const c2 = brand.Color2 || GOLD;
  const ink = textOn(c1, c2);
  const teamName = brand.Team ? `${brand.City || ""} ${brand.Team}`.trim() : pick.currentTeam;
  // The Weekly Mock: the team's name and logo open its own mock (user, 2026-12-29).
  const nameHref = teamHref || (teamMock ? weeklyMockHref(pick.currentTeam, teamMock) : `/nfl/${String(pick.currentTeam).toLowerCase()}`);
  const note = pick.note?.trim();
  const logoSize = teamPage ? (isMobile ? 48 : 76) : isMobile ? 36 : 52;
  const wordmarkHeight = teamPage ? (isMobile ? 64 : 110) : isMobile ? 46 : 70;

  return (
    <div className="wd-mock-card" style={{ position: "relative", display: "flex", alignItems: "stretch", overflow: "hidden", borderRadius: 14, background: "#fff", boxShadow: CARD_SHADOW }}>
      <PickNumber href={pickHref} style={{
        flexShrink: 0, width: vertical ? 34 : isMobile ? 54 : 80, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        background: `linear-gradient(160deg, ${c1} 0%, ${c1} 70%, ${c2} 100%)`, color: ink, borderRight: `4px solid ${c2}`,
      }} render={(lbl) => (vertical ? (
          // Turned 180°, so "PICK" placed above the number lands below it.
          <span style={{ position: "relative", writingMode: "vertical-rl", transform: "rotate(180deg)", fontSize: 22, fontWeight: 900, lineHeight: 1, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
            {pick.pickNumber}
            <span style={{ position: "absolute", bottom: "100%", left: "50%", transform: "translateX(-50%)", marginBottom: 5, fontSize: 10, letterSpacing: "0.16em", opacity: 0.8 }}>{lbl}</span>
          </span>
        ) : (
          <>
            <span style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.14em", opacity: 0.8 }}>{lbl}</span>
            <span style={{ fontSize: isMobile ? 22 : 34, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{pick.pickNumber}</span>
          </>
        ))} />

      <div style={{ position: "relative", flex: 1, minWidth: 0, padding: isMobile ? "10px 12px" : "14px 20px" }}>
        <span aria-hidden="true" style={{ position: "absolute", inset: 0, background: `linear-gradient(90deg, #fff 45%, ${c1}1a 100%)`, pointerEvents: "none" }} />
        {(brand.Wordmark || brand.WordmarkDark) && (
          <img src={brand.Wordmark || brand.WordmarkDark} alt="" aria-hidden="true" style={{
            position: "absolute", right: isMobile ? -10 : 8, top: isMobile ? 6 : 10, height: wordmarkHeight,
            maxWidth: isMobile ? "55%" : "45%", objectFit: "contain", opacity: 0.1, pointerEvents: "none",
          }} />
        )}

        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: isMobile ? 10 : 16 }}>
          {headshot ? (() => {
            const badgeSrc = teamPage ? collegeLogo : brand.Logo1;
            const badge = badgeSrc && (
              <img src={badgeSrc} alt={teamPage ? player?.School || "" : teamName} style={{
                position: "absolute", right: -4, bottom: -4, width: isMobile ? 30 : 40, height: isMobile ? 30 : 40, maxWidth: "none", boxSizing: "border-box",
                objectFit: "contain", background: "#fff", borderRadius: "50%", padding: isMobile ? 5 : 6, boxShadow: "0 1px 4px rgba(0,0,0,0.25)",
              }} />
            );
            return (
              <span style={{ position: "relative", flexShrink: 0, display: "block", width: isMobile ? 96 : 140, height: isMobile ? 70 : 102 }}>
                <img src={headshot} alt={player ? `${player.First} ${player.Last}` : ""} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", maxWidth: "none", objectFit: "contain", objectPosition: "bottom" }} />
                {badge && !teamPage
                  ? <Link to={nameHref} title={teamName}>{badge}</Link>
                  : badge}
              </span>
            );
          })() : teamPage ? (
            <span style={{ flexShrink: 0, lineHeight: 0 }}>
              {collegeLogo
                ? <img src={collegeLogo} alt={player?.School || ""} style={{ width: logoSize, height: logoSize, objectFit: "contain", filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.18))" }} />
                : <span style={{ display: "inline-block", width: logoSize }} />}
            </span>
          ) : (
            <Link to={nameHref} title={teamName} style={{ flexShrink: 0, lineHeight: 0 }}>
              {brand.Logo1
                ? <img src={brand.Logo1} alt={teamName} style={{ width: logoSize, height: logoSize, objectFit: "contain", filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.18))" }} />
                : <span style={{ display: "inline-block", width: logoSize }} />}
            </Link>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            {(!teamPage || pick.tradedFrom) && (
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 2 }}>
                {!teamPage && (
                  <Link to={nameHref} style={{ fontSize: 10, fontWeight: 900, color: "#7a8597", letterSpacing: "0.12em", textTransform: "uppercase", textDecoration: "none" }}>
                    {teamName}
                  </Link>
                )}
                {pick.tradedFrom && (
                  <span style={{ fontSize: 9, fontWeight: 900, color: "#8a5a00", background: "#fff1d6", border: "1px solid #f6c56b", borderRadius: 999, padding: "2px 7px", letterSpacing: "0.04em", textTransform: "uppercase" }}>
                    Via {pick.tradedFrom}
                  </span>
                )}
              </div>
            )}
            {player ? (
              <>
                {/* A player with no slug has no page to link to; one with a page is underlined. */}
                {player.Slug ? (
                  <Link to={`/player/${player.Slug}`} style={{ display: "block", fontSize: isMobile ? 18 : 24, fontWeight: 900, color: BLUE, textTransform: "uppercase", lineHeight: 1.05, textDecoration: "underline", textDecorationThickness: 1, textUnderlineOffset: 3, overflowWrap: "anywhere" }}>
                    {player.First} {player.Last}
                  </Link>
                ) : (
                  <span style={{ display: "block", fontSize: isMobile ? 18 : 24, fontWeight: 900, color: INK, textTransform: "uppercase", lineHeight: 1.05, overflowWrap: "anywhere" }}>
                    {player.First} {player.Last}
                  </span>
                )}
                <div style={{ fontSize: 12, fontWeight: 700, color: MUTED, fontFamily: BODY_FONT, marginTop: 3 }}>
                  {[player.Position, player.School].filter(Boolean).join(" · ")}
                </div>
                <PickStats pos={player.Position} espnId={espnId} color={c1} isMobile={isMobile} />
              </>
            ) : (
              <div style={{ fontSize: isMobile ? 14 : 16, fontWeight: 800, color: "#b0b8c4", fontStyle: "italic" }}>No selection</div>
            )}
            {sub && <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597", fontFamily: BODY_FONT, marginTop: 6 }}>{sub}</div>}
          </div>
        </div>
        {video}

        {note && (
          <p style={{
            position: "relative", margin: isMobile ? "10px 0 0" : "12px 0 0", paddingTop: isMobile ? 8 : 10, borderTop: "1px solid #edf0f5",
            fontSize: isMobile ? 14 : 15, lineHeight: 1.6, color: "#2a313d", fontFamily: "Georgia, 'Times New Roman', serif", whiteSpace: "pre-line",
          }}>
            <NoteText text={note} />
          </p>
        )}
        {fan}
        {((teamPage && player?.Slug) || teamMock || actions) && (
          <div style={{ position: "relative", marginTop: isMobile ? 8 : 10, display: "flex", alignItems: "center", gap: 10 }}>
            {((teamPage && player?.Slug) || teamMock) && (
              <Link to={teamPage ? `/player/${player.Slug}` : teamHref || weeklyMockHref(pick.currentTeam, teamMock)} style={{
                display: "inline-block", borderRadius: 999, padding: "6px 14px", background: c1, color: ink, fontSize: 11, fontWeight: 900,
                letterSpacing: "0.06em", textTransform: "uppercase", textDecoration: "none",
              }}>{teamPage ? "View more" : `View all ${brand.Team || pick.currentTeam} picks`} →</Link>
            )}
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}

// A first-round pick as a card (the main class's current week — ViewMock's
// cardPicks): his team's First Pick graphic on the left (api/first-pick.js —
// the same image as his team's page), the pick on the right: the number in
// the team's colors, the team, him, the write-up, the team's page. Phones:
// the graphic across the screen, the pick under it. The graphic's box is its
// size from the start — a placeholder in the team's colors with its logo
// until it loads — so nothing moves. eager: one of the first on the page.
// back: the card's scouting report data (loadScoutBacks). A team's page
// (WeeklyTeamMock.jsx) passes teamPage: his college's logo in place of the
// team's, sub (last week), actions (its votes), and a View more to him.
export function CardPickRow({ pick, brand, isMobile, year, teamMock = "", nick = "", eager = false, notFirst = false, back = null, teamPage = false, collegeLogo = "", sub = null, actions = null, headshot = "", week = "", espnId = "", fan = null, picksHref = "", pickHref = "", video = null }) {
  const player = pick.selection;
  const c1 = brand.Color1 || BLUE;
  const c2 = brand.Color2 || GOLD;
  const ink = textOn(c1, c2);
  const teamName = brand.Team ? `${brand.City || ""} ${brand.Team}`.trim() : pick.currentTeam;
  const note = pick.note?.trim();
  const g = useFirstPickGraphic({ pick: { player, overall: pick.pickNumber, round: pick.round }, team: pick.currentTeam, year, notFirst, week });
  const [loaded, setLoaded] = useState(false);
  useEffect(() => setLoaded(false), [g.src]);
  const teamHref = picksHref || (teamMock ? weeklyMockHref(pick.currentTeam, teamMock) : `/nfl/${String(pick.currentTeam).toLowerCase()}`);
  const darkLogo = brand.LogoDark || brand.Logo1;

  // The card: the graphic, and on its back his scouting report in the team's colors.
  const theme = teamTheme(brand);
  const card = (
    <FlipCard width={isMobile ? "100%" : 300} radius={isMobile ? 0 : 12} label={player ? `${player.First} ${player.Last}: flip his card` : "Flip the card"}
      frontBg={`radial-gradient(circle at 50% 40%, ${c2} 0%, ${c1} 60%, #0b1220 100%)`}
      front={(
        <>
          <div aria-hidden="true" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", opacity: loaded ? 0 : 1, transition: "opacity .3s" }}>
            {darkLogo && <img loading="lazy" src={darkLogo} alt="" style={{ width: "58%", height: "58%", objectFit: "contain" }} />}
          </div>
          {g.src && player && (
            <img loading="lazy" src={g.src} srcSet={g.srcSet || undefined} sizes={isMobile ? "100vw" : "300px"} width={1080} height={1350} onError={g.onError} onLoad={() => setLoaded(true)} decoding="async"
              loading={eager ? "eager" : "lazy"} fetchpriority={eager && pick.pickNumber === 1 ? "high" : undefined}
              alt={`${player.First} ${player.Last}, ${player.Position}, ${player.School}: the ${nick}' ${notFirst ? "" : "first "}pick, No. ${pick.pickNumber}, in We-Draft.com's ${year} mock draft`}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", objectFit: "cover", opacity: loaded ? 1 : 0, transition: "opacity .3s" }} />
          )}
        </>
      )}
      back={player && (
        <CardBack theme={theme} number={pick.pickNumber} photo={headshot} name={`${player.First} ${player.Last}`} pos={player.Position} school={player.School}
          logo={brand.LogoDark || brand.Logo1} logoCircle draft={`Round ${pick.round}, Pick ${pick.pickNumber}`}
          profile={back?.profile} stats={back?.stats || []} statsTitle={`${STATS_SEASON} Season`} scout={back?.scout} year={year}
          chip={`${nick || pick.currentTeam} · Round ${pick.round}`} footer={`We-Draft.com · ${year} Mock`} />
      )} />
  );

  const info = (
    <div style={{ position: "relative", flex: 1, minWidth: 0, padding: isMobile ? "12px 14px 16px" : "4px 6px 4px 0" }}>
      {/* Phones: no wordmark — it runs into the team line (user, 2026-12-21). */}
      {!isMobile && (brand.Wordmark || brand.WordmarkDark) && (
        <img src={brand.Wordmark || brand.WordmarkDark} alt="" aria-hidden="true" style={{
          position: "absolute", right: isMobile ? 6 : 0, top: isMobile ? 10 : 0, height: isMobile ? 46 : 70, maxWidth: "45%", objectFit: "contain", opacity: 0.1, pointerEvents: "none",
        }} />
      )}
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: isMobile ? 10 : 14 }}>
        <PickNumber href={pickHref} style={{
          flexShrink: 0, width: isMobile ? 54 : 68, height: isMobile ? 54 : 68, borderRadius: 14, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
          background: `linear-gradient(160deg, ${c1} 0%, ${c1} 70%, ${c2} 100%)`, color: ink, boxShadow: `0 4px 12px ${c1}55`,
        }} render={(lbl) => (
          <>
            <span style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.14em", opacity: 0.8 }}>{lbl}</span>
            <span style={{ fontSize: isMobile ? 22 : 30, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{pick.pickNumber}</span>
          </>
        )} />
        {teamPage ? (
          collegeLogo && <img loading="lazy" src={collegeLogo} alt={player?.School || ""} style={{ flexShrink: 0, width: isMobile ? 40 : 52, height: isMobile ? 40 : 52, objectFit: "contain", filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.18))" }} />
        ) : (
          <Link to={teamHref} title={teamName} style={{ flexShrink: 0, lineHeight: 0 }}>
            {brand.Logo1 && <img loading="lazy" src={brand.Logo1} alt={teamName} style={{ width: isMobile ? 40 : 52, height: isMobile ? 40 : 52, objectFit: "contain", filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.18))" }} />}
          </Link>
        )}
        <div style={{ minWidth: 0, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          {teamPage
            ? <span style={{ fontSize: isMobile ? 11 : 12, fontWeight: 900, color: "#7a8597", letterSpacing: "0.12em", textTransform: "uppercase" }}>Round {pick.round}</span>
            : <Link to={teamHref} style={{ fontSize: isMobile ? 11 : 12, fontWeight: 900, color: "#7a8597", letterSpacing: "0.12em", textTransform: "uppercase", textDecoration: "none" }}>{teamName}</Link>}
          {pick.tradedFrom && (
            <span style={{ fontSize: 9, fontWeight: 900, color: "#8a5a00", background: "#fff1d6", border: "1px solid #f6c56b", borderRadius: 999, padding: "2px 7px", letterSpacing: "0.04em", textTransform: "uppercase" }}>
              Via {pick.tradedFrom}
            </span>
          )}
        </div>
      </div>
      {player && (
        <div style={{ position: "relative", marginTop: isMobile ? 10 : 14 }}>
          {player.Slug ? (
            <Link to={`/player/${player.Slug}`} style={{ display: "block", fontSize: isMobile ? 26 : 40, fontWeight: 900, color: BLUE, textTransform: "uppercase", lineHeight: 1, textDecoration: "underline", textDecorationThickness: 2, textUnderlineOffset: 4, overflowWrap: "anywhere" }}>
              {player.First} {player.Last}
            </Link>
          ) : (
            <span style={{ display: "block", fontSize: isMobile ? 26 : 40, fontWeight: 900, color: INK, textTransform: "uppercase", lineHeight: 1, overflowWrap: "anywhere" }}>{player.First} {player.Last}</span>
          )}
          <div style={{ fontSize: isMobile ? 14 : 16, fontWeight: 800, color: MUTED, fontFamily: BODY_FONT, marginTop: 6 }}>
            {[player.Position, player.School].filter(Boolean).join(" · ")}
          </div>
          <PickStats pos={player.Position} espnId={espnId} color={c1} isMobile={isMobile} />
          {sub && <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597", fontFamily: BODY_FONT, marginTop: 6 }}>{sub}</div>}
          {video}
        </div>
      )}
      {note && (
        <p style={{
          position: "relative", margin: isMobile ? "12px 0 0" : "16px 0 0", paddingTop: isMobile ? 10 : 12, borderTop: "1px solid #edf0f5",
          fontSize: isMobile ? 15 : 16, lineHeight: 1.65, color: "#2a313d", fontFamily: "Georgia, 'Times New Roman', serif", whiteSpace: "pre-line",
        }}>
          <NoteText text={note} />
        </p>
      )}
      {fan && (isMobile || !isValidElement(fan) ? fan : cloneElement(fan, { part: "rest" }))}
      {((teamPage && player?.Slug) || (!teamPage && teamMock) || actions) && (
        <div style={{ position: "relative", marginTop: isMobile ? 10 : 14, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {((teamPage && player?.Slug) || (!teamPage && teamMock)) && (
            <Link to={teamPage ? `/player/${player.Slug}` : picksHref || weeklyMockHref(pick.currentTeam, teamMock)} style={{
              display: "inline-block", borderRadius: 999, padding: "7px 15px", background: c1, color: ink, fontSize: 11, fontWeight: 900,
              letterSpacing: "0.06em", textTransform: "uppercase", textDecoration: "none",
            }}>{teamPage ? "View more" : `View all ${brand.Team || pick.currentTeam} picks`} →</Link>
          )}
          {actions}
        </div>
      )}
    </div>
  );

  return (
    <div className="wd-mock-card" style={{
      position: "relative", overflow: "hidden", borderRadius: 14, background: "#fff", boxShadow: CARD_SHADOW,
      ...(isMobile ? { borderTop: `5px solid ${c1}` } : { display: "flex", alignItems: "stretch", gap: 22, padding: 14, borderLeft: `6px solid ${c1}` }),
    }}>
      {/* Desktop (user, 2026-12-21): the fan panel's numbers fill the space
          under the card (part "stats"); the rest stays beside it. */}
      {!isMobile && isValidElement(fan) ? (
        <div style={{ flexShrink: 0, width: 300, display: "flex", flexDirection: "column", gap: 12 }}>
          {card}
          {cloneElement(fan, { part: "stats" })}
        </div>
      ) : card}
      {info}
    </div>
  );
}

// /mocks/{year} (/mocks/2027) — a class's Weekly Mock: its current week
// (the class's summary names it), shown as ViewMock shows it, at a URL that
// stays put week to week. Nothing published yet: a note and a 404 status
// for crawlers.
// /mocks/{year}/{YYYY-MM-DD} — a week of the class's Weekly Mock by the day
// it was published (Eastern; weeklyMockNews.js weeklyWeekHref), as it was
// published: for writers, a link whose picks never change. Its rounds past
// the first are ?round=n. Noindexed; not found when no week went up that day.
export function WeeklyWeekPage({ year, date }) {
  const { search } = useLocation();
  const round = Number(new URLSearchParams(search).get("round")) || 1;
  const [week, setWeek] = useState(undefined);
  useEffect(() => {
    let live = true;
    getDocs(query(collection(db, "weeklyMocks"), where("year", "==", String(year))))
      .then((snap) => {
        const all = snap.docs.map((d) => d.data()).filter((w) => w.publishedAt && w.mockId)
          .sort((a, b) => b.publishedAt.toMillis() - a.publishedAt.toMillis());
        const hit = all.find((w) => weekDateOf(w.publishedAt) === date);
        // The week before it, for the header's link.
        const before = hit && all.find((w) => weekDateOf(w.publishedAt) < date);
        if (live) setWeek(hit ? { ...hit, prevDate: before ? weekDateOf(before.publishedAt) : "" } : null);
      })
      .catch(() => live && setWeek(null));
    return () => { live = false; };
  }, [year, date]);
  useEffect(() => { if (week === null) window.prerenderReady = true; }, [week]);
  if (week === undefined) return <LoadingSpinner label="Loading" size={56} minHeight="calc(60vh / var(--pz, 1))" />;
  if (week) return <ViewMock key={week.mockId} mockId={week.mockId} yearPage={year} yearRound={round} weekDate={date} weekPublishedAt={week.publishedAt} prevWeekDate={week.prevDate} />;
  return (
    <div style={{ maxWidth: 600, margin: "80px auto", padding: "0 20px", textAlign: "center", fontFamily: BODY_FONT }}>
      <Helmet>
        <title>{`${year} Mock Draft | We-Draft`}</title>
        <meta name="robots" content="noindex, follow" />
        <meta name="prerender-status-code" content="404" />
      </Helmet>
      <div style={{ fontWeight: 900, fontSize: 18, color: BLUE, marginBottom: 16 }}>No {year} mock went up on that day.</div>
      <Link to={weeklyYearHref(year)} style={{ color: BLUE, fontWeight: 800 }}>See this week&apos;s {year} mock →</Link>
    </div>
  );
}

export function WeeklyYearPage({ year, round = 1, fanPreview = false }) {
  const [summary, setSummary] = useState(undefined);
  useEffect(() => { loadWeeklyMockSummary(year).then(setSummary); }, [year]);
  useEffect(() => {
    if (summary !== null) return;
    window.prerenderReady = true;
  }, [summary]);
  if (summary === undefined) return <LoadingSpinner label="Loading" size={56} minHeight="calc(60vh / var(--pz, 1))" />;
  if (summary?.mockId) return <ViewMock key={summary.mockId} mockId={summary.mockId} yearPage={year} yearRound={round} fanPreview={fanPreview} />;
  return (
    <div style={{ maxWidth: 600, margin: "80px auto", padding: "0 20px", textAlign: "center", fontFamily: BODY_FONT }}>
      <Helmet>
        <title>{`${year} ${hasTeamPages(year) ? "Weekly " : ""}Mock Draft | We-Draft`}</title>
        <meta name="robots" content="noindex, follow" />
        <meta name="prerender-status-code" content="404" />
      </Helmet>
      <div style={{ fontWeight: 900, fontSize: 18, color: BLUE, marginBottom: 16 }}>The first {year} {hasTeamPages(year) ? "weekly " : ""}mock draft isn&apos;t out yet.</div>
      <Link to="/mocks" style={{ color: BLUE, fontWeight: 800 }}>← All Mocks</Link>
    </div>
  );
}
