// src/components/MockDraftKit.jsx
//
// Shared pieces for the legacy mock draft pages (MockDraftHub, MyMocksPage,
// ViewMock, CreateMock) — the hand-built, written mocks with an intro and
// pick-by-pick notes, as opposed to the coach-tendency simulator. Same page
// layout as DraftOrderPage.jsx: a centered column, top prospects / recent
// videos side columns when the window has room, and the NFL margin ads in
// the gutters outside both; phones get MobileAdCard in the content instead.
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import MarginAds, { useAdSelection, teamNameFromAbbr } from "./MarginAds";
import { MobileAdCard, MOBILE_AD_HEIGHT } from "./AdBanner";
import { RecentVideosRail } from "./DraftSideRails";
import DraftNowButton from "./DraftNowButton";
import { SIM_YEAR, SIM_YEARS } from "../utils/draftSim/years";
import { viewportCssWidth } from "../utils/pageZoom";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import { weeklyMockHref } from "../utils/weeklyMockNews";
import { textOn, readableOn, isReadable } from "../utils/teamColors";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { INSIGHTS_DOC, simTeamDoc, teamRisers } from "../utils/draftSim/insights";
import verifiedBadge from "../assets/verified.png";

export const BLUE = "#0055a5";
export const GOLD = "#f6a21d";
export const INK = "#1a1f2b";
export const MUTED = "#5f6b7a";
export const CARD_SHADOW = "0 2px 6px rgba(0,0,0,0.07), 0 0 0 1px #e6ebf2";
export const FONT = "'Arial Black', Arial, sans-serif";
export const BODY_FONT = "Arial, sans-serif";

// Limits for the editorial fields (CreateMock.jsx enforces them).
export const INTRO_MAX = 1200;
export const NOTE_MAX = 400;
// The site's own account (King Cold Sports): no mock limit per class and
// no pick-note limit.
export const UNLIMITED_UIDS = ["pYSpX6IRyHdAlYpFP5NNbQ19ARI3"];
export const noteMaxFor = (uid) => (uid && UNLIMITED_UIDS.includes(uid) ? Infinity : NOTE_MAX);

const RAIL_WIDTH = 220;
const RAIL_GAP = 16;

export function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return isMobile;
}

// The page frame. width: the content column; year: the class for the Draft
// Sim card. rails={false} drops the side column (the editor needs the room)
// but keeps the margin ads. videoPlayerIds: the players the videos lead with
// (RecentVideosRail). adTeam: the NFL team whose ad the margin ads show first.
//
// ONE side column, on the left (user, 2026-12-22 — Mediavine's dual edge
// rails): the Draft Sim card, then the videos. It used to be two (a page
// rail on the left — the teams, or the top prospects — and the sim + videos
// on the right), which left laptops ~60px of margin either side and no room
// for the network's rails; with one, the whole frame is centered and the
// open space on each side roughly triples. The weekly mocks' 32-team grid
// moved into a Teams menu by the round buttons (TeamMocksMenu). leftRail is
// no longer drawn (kept so callers don't break).
//
// adContent: puts wd-content on the frame (Ben, Mediavine, 2026-12-22 — dual
// edge ads build in the space either side of the wd-content container, so it
// goes on the whole frame, side column included, and they never cover it).
// On the weekly mocks (/mocks/2027, ViewMock) and team mocks (/mocks/nyj,
// WeeklyTeamMock) only — the user, 2026-12-22.
// railTop: drawn at the top of the side column (a team mock's pick video —
// MockPickVideo). railWide: the column is RAIL_WIDE_EXTRA wider and the
// content that much narrower, so the frame (and the margins the edge ads
// build in) stays the same width (user, 2026-12-26: "shrink by 10%").
// simTeam: a team mock's team ({ team, nick, c1, c2, c3, accent, logo }) — the
// Draft Sim card goes on its colors, with its own risers (SimStatsRail).
const RAIL_WIDE_EXTRA = 100;
export function MockPageShell({ width: baseWidth = 1000, year = "2027", rails: allowRails = true, leftRail: _leftRail = null, videoPlayerIds = null, adTeam = "", adContent = false, railTop = null, railWide = false, onRails = null, simTeam = null, isMobile, children }) {
  const extra = railWide ? RAIL_WIDE_EXTRA : 0;
  const width = baseWidth - extra;
  const SIDE = RAIL_WIDTH + extra + RAIL_GAP;
  const fits = () => typeof window !== "undefined" && viewportCssWidth() >= width + SIDE + 32;
  const [showRails, setShowRails] = useState(fits);
  const contentRef = useRef(null);
  useEffect(() => {
    const onResize = () => setShowRails(fits());
    window.addEventListener("resize", onResize);
    window.addEventListener("pagezoomchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pagezoomchange", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);
  const rails = allowRails && showRails && !isMobile;
  // Tells the page whether the side column is up (railTop shows only then).
  useEffect(() => { onRails?.(rails); }, [rails, onRails]);

  return (
    <>
      <MarginAds contentRef={contentRef} isMobile={isMobile} horizontalPadding={rails ? 0 : 24} preferTeam={adTeam} watch={[rails]} />
      <div ref={contentRef} className={adContent ? "wd-content" : undefined} style={{ position: "relative", maxWidth: rails ? width + SIDE : baseWidth, margin: "0 auto", padding: rails ? `0 0 0 ${SIDE}px` : 0, boxSizing: "border-box" }}>
        {rails && (
          <div style={{ position: "absolute", top: 24, bottom: 60, left: 0, width: RAIL_WIDTH + extra }}>
            <div className="wd-sticky-fit" style={{ position: "sticky", top: "calc(var(--wd-nav-offset, 66px) + 14px)", "--sf-top": "calc(var(--wd-nav-offset, 66px) + 14px)", transition: "top .25s ease" }}>{railTop && <div style={{ marginBottom: 14 }}>{railTop}</div>}<SimStatsRail year={year} team={simTeam} /><RecentVideosRail playerIds={videoPlayerIds} /></div>
          </div>
        )}
        <div style={{ maxWidth: rails ? width : baseWidth, margin: "0 auto", padding: isMobile ? "12px 10px 60px" : "16px 24px 60px", fontFamily: FONT }}>
          {children}
        </div>
      </div>
    </>
  );
}

// Blue hero card, same as DraftOrderPage's. actions sit top-right (wrap
// under the title on phones); children go under the title.
export function MockHero({ eyebrow, title, actions, isMobile, watermark, children }) {
  return (
    <div style={{
      position: "relative", borderRadius: 16, padding: isMobile ? "20px 16px" : "30px 32px", marginBottom: 18, overflow: "hidden",
      background: `linear-gradient(120deg, #00305c 0%, ${BLUE} 60%, #1d6fc0 100%)`, boxShadow: "0 10px 28px rgba(0,0,0,0.2)",
    }}>
      {watermark && !isMobile && (
        <div aria-hidden="true" style={{
          position: "absolute", top: "50%", right: -10, transform: "translateY(-50%)", fontSize: 150, fontWeight: 900,
          color: "rgba(255,255,255,0.06)", lineHeight: 1, pointerEvents: "none", whiteSpace: "nowrap",
        }}>{watermark}</div>
      )}
      <div style={{ position: "relative", display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 14 }}>
        <div style={{ flex: "1 1 320px", minWidth: 0 }}>
          {eyebrow && <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", textTransform: "uppercase", color: GOLD }}>{eyebrow}</div>}
          <h1 style={{ margin: "6px 0 10px", fontSize: isMobile ? 26 : 40, fontWeight: 900, color: "#fff", textTransform: "uppercase", lineHeight: 1.05, letterSpacing: "0.01em", overflowWrap: "anywhere" }}>
            {title}
          </h1>
          {children}
        </div>
        {actions && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, flexShrink: 0 }}>{actions}</div>}
      </div>
    </div>
  );
}

// The Weekly Mock's header (its team pages, WeeklyTeamMock.jsx, and the
// full mock, ViewMock.js), read like an article's: a logo (to its page,
// when there's one) beside a kicker and the title — one line, shrunk to
// fit (FitLine) — then a summary, the date and the byline, in the hero's
// colors with its wordmark faded behind. hero: { c1, c2 (the background),
// ink (text), accent (date badge, kicker, bottom edge), logo, logoTitle,
// href, wordmark }. actions sit top-right, like MockHero's — on phones, a
// row of their own under the title, which wraps there instead of shrinking.
// aside (desktop only): a column at the header's right — a team page's
// First Pick graphic — in place of the faded wordmark.
// footer: a block at the bottom of the header, full width (the Weekly Mock's
// Draft Sim numbers — user, 2026-12-22: one header, not two).
// wideDek: the dek runs the header's full width (the Weekly Mock's weekly
// intro — user, 2026-12-22), not the 640px column.
// bigTitle (a team's Weekly Mock page — user, 2026-12-26: "the title doesn't
// feel like a title"): the title wraps big instead of shrinking to one line,
// and the actions move down beside the date.
export function ArticleHero({ hero, isMobile, kicker, headline, dek, date, dateLink = null, byline, actions, aside = null, footer = null, wideDek = false, bigTitle = false }) {
  const side = aside && !isMobile;
  const big = bigTitle && !isMobile && !side;
  // Beside an aside the header is taller: a bigger logo, and the title wraps
  // big rather than shrinking to one line.
  const logoSize = isMobile ? 56 : side ? 104 : 88;
  return (
    <header style={{
      position: "relative", overflow: "hidden", borderRadius: 16, marginBottom: 14, padding: isMobile ? "18px 16px" : "26px 30px",
      background: `linear-gradient(120deg, ${hero.c1} 0%, ${hero.c1} 62%, ${hero.c2} 140%)`, color: hero.ink, boxShadow: "0 10px 28px rgba(0,0,0,0.2)",
      ...(hero.accent ? { borderBottom: `5px solid ${hero.accent}` } : {}),
    }}>
      {hero.wordmark && !side && (
        <img src={hero.wordmark} alt="" aria-hidden="true" style={{
          position: "absolute", right: isMobile ? -24 : 8, top: "50%", transform: "translateY(-50%)", height: isMobile ? 90 : 150,
          maxWidth: "62%", objectFit: "contain", opacity: 0.12, pointerEvents: "none",
        }} />
      )}
      <div style={side ? { position: "relative", display: "flex", alignItems: "center", gap: 28 } : { display: "contents" }}>
      <div style={side ? { flex: 1, minWidth: 0 } : { display: "contents" }}>
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: isMobile ? 14 : 22 }}>
        {hero.logo && (
          <Link to={hero.href} title={hero.logoTitle} style={{ flexShrink: 0, lineHeight: 0 }}>
            <img src={hero.logo} alt={hero.logoTitle} style={{ width: logoSize, height: logoSize, objectFit: "contain", filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.3))" }} />
          </Link>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.14em", textTransform: "uppercase", ...(hero.accent ? { color: hero.accent } : { opacity: 0.8 }) }}>{kicker}</span>
          <h1 style={{ margin: "6px 0 0", fontWeight: 900, lineHeight: side ? 1.1 : 1.15, letterSpacing: "-0.01em", ...(isMobile ? (bigTitle ? { fontSize: 26, textWrap: "balance" } : { fontSize: 22, overflowWrap: "anywhere" }) : side ? { fontSize: 34, textWrap: "balance" } : big ? { fontSize: 46, lineHeight: 1.05, textWrap: "balance", margin: "8px 0 0" } : {}) }}>
            {isMobile ? (bigTitle ? keepHyphenated(headline) : headline) : side || big ? keepHyphenated(headline) : <FitLine max={34} min={14}>{headline}</FitLine>}
          </h1>
        </div>
        {actions && !isMobile && !side && !big && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, flexShrink: 0, alignSelf: "flex-start" }}>{actions}</div>}
      </div>
      {/* Phones, and beside an aside (the title gets the row): the actions on a row of their own. */}
      {actions && (isMobile || side) && <div style={{ position: "relative", display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>{actions}</div>}
      {dek && <p style={{ position: "relative", margin: isMobile ? "12px 0 0" : side ? "16px 0 0" : "14px 0 0", maxWidth: side || wideDek ? "none" : 640, fontSize: isMobile ? 15 : 17, lineHeight: 1.5, fontFamily: "Georgia, 'Times New Roman', serif", opacity: 0.95 }}>{dek}</p>}
      {/* The date: under the dek, above the byline; dateLink ({ href, label } —
          the week before, user 2026-12-29) is an outlined chip beside it. */}
      {date && (
        <div style={{ position: "relative", marginTop: 12, ...(big && actions ? { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" } : {}) }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: isMobile ? 6 : 8 }}>
            <span style={{
              display: "inline-block", borderRadius: 6, padding: isMobile ? "3px 7px" : "4px 10px", background: hero.accent || hero.ink, color: hero.c1, border: "1.5px solid transparent",
              fontSize: isMobile ? 11 : 14, fontWeight: 900, letterSpacing: isMobile ? "0.01em" : "0.04em", textTransform: "uppercase", fontFamily: BODY_FONT,
            }}>{date}</span>
            {dateLink && (
              <Link to={dateLink.href} style={{
                display: "inline-block", borderRadius: 6, padding: isMobile ? "3px 7px" : "4px 10px", border: "1.5px solid currentColor", color: hero.ink, textDecoration: "none", whiteSpace: "nowrap",
                fontSize: isMobile ? 11 : 14, fontWeight: 900, letterSpacing: isMobile ? "0.01em" : "0.04em", textTransform: "uppercase", fontFamily: BODY_FONT,
              }}><span aria-hidden="true">‹ </span>{dateLink.label}</Link>
            )}
          </div>
          {big && actions && <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{actions}</div>}
        </div>
      )}
      {big && actions && !date && <div style={{ position: "relative", display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>{actions}</div>}
      {byline && <div style={{ position: "relative", marginTop: 10, fontSize: 12, fontWeight: 700, fontFamily: BODY_FONT, opacity: 0.9 }}>{byline}</div>}
      </div>
      {side && <div style={{ position: "relative", width: 300, flexShrink: 0 }}>{aside}</div>}
      </div>
      {footer && <div style={{ position: "relative", marginTop: isMobile ? 14 : 18 }}>{footer}</div>}
    </header>
  );
}

// A wrapping title that never breaks inside a hyphenated word ("7-Round").
function keepHyphenated(text) {
  if (typeof text !== "string") return text;
  return text.split(" ").map((w, i) => (
    <Fragment key={i}>{i ? " " : ""}{w.includes("-") ? <span style={{ whiteSpace: "nowrap" }}>{w}</span> : w}</Fragment>
  ));
}

// Text kept to one line: the biggest font size from max down to min that
// fits its box, measured again whenever the box resizes.
function FitLine({ max, min, children }) {
  const ref = useRef(null);
  const [size, setSize] = useState(max);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      let s = max;
      el.style.fontSize = `${s}px`;
      while (s > min && el.scrollWidth > el.clientWidth) { s -= 1; el.style.fontSize = `${s}px`; }
      setSize(s);
    };
    fit();
    let frame = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); });
    ro.observe(el);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); };
  }, [max, min, children]);
  return <span ref={ref} style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontSize: size }}>{children}</span>;
}

// Breadcrumbs over a page's header — items: [{ name, href }], the last
// one this page (not a link). Its BreadcrumbList JSON-LD (breadcrumbLd)
// lists the same items, so the markup matches what's on the page.
export function Breadcrumbs({ items }) {
  return (
    <nav aria-label="Breadcrumb" style={{ marginBottom: 10, fontSize: 12, fontWeight: 700, fontFamily: BODY_FONT, color: MUTED }}>
      <ol style={{ display: "flex", flexWrap: "wrap", gap: 6, listStyle: "none", margin: 0, padding: 0 }}>
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <li key={it.href} style={{ display: "flex", gap: 6 }}>
              {last
                ? <span aria-current="page" style={{ color: INK }}>{it.name}</span>
                : <Link to={it.href} style={{ color: BLUE, textDecoration: "none" }}>{it.name}</Link>}
              {!last && <span aria-hidden="true">›</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
export const breadcrumbLd = (items, site = "https://we-draft.com") => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${site}${it.href}` })),
});
// The site as a publisher, for a page's JSON-LD (NewsArticle.jsx's).
export const SITE_PUBLISHER = { "@type": "Organization", name: "We-Draft", url: "https://we-draft.com", logo: { "@type": "ImageObject", url: "https://we-draft.com/wd-icon-512.png" } };

// The Weekly Mock's byline: posted as We-Draft.com, with the site's
// verified badge, made by the Draft Sim.
export function WeeklyByline() {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
      {/* The dot stays with the name, so a phone's wrap doesn't start a line with it. */}
      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
        By <strong style={{ fontWeight: 900 }}>the We-Draft.com Community</strong>
        <img src={verifiedBadge} alt="Verified" title="Verified" style={{ width: 15, height: 15, objectFit: "contain" }} /> ·
      </span>
      <span>Generated by the <Link to="/draftsim" style={{ color: "inherit", fontWeight: 900 }}>We-Draft.com NFL Mock Draft Simulator</Link></span>
    </span>
  );
}

// The Weekly Mock's switch between classes, in a hero's actions: one
// segmented pill, a segment a class (years — the published ones, this one
// included, in order), this one filled. hrefOf(year): that class's page.
// ink / bg: the hero's text and background.
export function WeeklyYearSwitch({ years, current, hrefOf, ink, bg, isMobile }) {
  if (years.length < 2) return null;
  return (
    <nav aria-label="Mock draft year" style={{
      display: "inline-flex", padding: 3, gap: 2, borderRadius: 999, border: `2px solid ${ink}`, boxSizing: "border-box",
      ...(isMobile ? { flex: "1 1 100%" } : {}),
    }}>
      {years.map((y) => {
        const on = y === current;
        return (
          <Link key={y} to={hrefOf(y)} aria-current={on ? "page" : undefined} style={{
            borderRadius: 999, padding: isMobile ? "5px 12px" : "6px 16px", fontSize: isMobile ? 11 : 12, fontWeight: 900, letterSpacing: "0.06em",
            textTransform: "uppercase", textDecoration: "none", whiteSpace: "nowrap", textAlign: "center", ...(isMobile ? { flex: 1 } : {}),
            background: on ? ink : "transparent", color: on ? bg : ink, opacity: on ? 1 : 0.85,
          }}>{y}</Link>
        );
      })}
    </nav>
  );
}

// Every team's Weekly Mock page (/mocks/{team}, WeeklyTeamMock.jsx): the
// left rail on desktop, the bottom of the page on phones. A grid of logos,
// this team's marked (current — none on the full mock), then a link
// (full: { href, label } — the team pages' to the full mock). teams: NFL
// branding. columns: 8 across a phone's full width.
export function TeamMocksRail({ current = "", year, teams, full = null, columns = 4 }) {
  const all = [...NFL_TEAM_ABBRS].sort((a, b) => (NFL_TEAMS[a] || a).localeCompare(NFL_TEAMS[b] || b));
  return (
    <div style={{ background: "#fff", borderRadius: 14, boxShadow: CARD_SHADOW, padding: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 900, color: "#7a8597", letterSpacing: "0.14em", textTransform: "uppercase", marginBottom: 8 }}>{year} Team Mock Drafts</div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 4 }}>
        {all.map((t) => {
          const b = teams[t] || {};
          const on = t === current;
          return (
            <Link key={t} to={weeklyMockHref(t, year)} title={`${NFL_TEAMS[t] || t} ${year} mock draft`} aria-current={on ? "page" : undefined} style={{
              display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "6px 2px", borderRadius: 8, textDecoration: "none",
              background: on ? "#eef3fa" : "transparent", outline: on ? `2px solid ${BLUE}` : "none",
            }}>
              {b.Logo1 ? <img loading="lazy" src={b.Logo1} alt="" style={{ width: 28, height: 28, objectFit: "contain" }} /> : <span style={{ height: 28 }} />}
              <span style={{ fontSize: 9, fontWeight: 900, color: on ? BLUE : "#5f6b7a" }}>{t}</span>
            </Link>
          );
        })}
      </div>
      {full && (
        <Link to={full.href} style={{
          display: "block", marginTop: 10, padding: "9px 10px", borderRadius: 8, background: BLUE, color: "#fff", textDecoration: "none",
          fontSize: 11, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", textAlign: "center",
        }}>{full.label} →</Link>
      )}
    </div>
  );
}

// Desktop, the weekly mocks: every team's mock behind a "Teams" button by
// the round buttons (user, 2026-12-22 — the 32-team grid was a whole side
// column). Opens the same grid (TeamMocksRail) under the button; closes on a
// pick, a click outside or Escape.
export function TeamMocksMenu({ current = "", year, teams, full = null, style }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const cur = current && teams?.[current];
  return (
    <div ref={box} style={{ position: "relative", ...style }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true" style={{
        display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 12px", borderRadius: 8, cursor: "pointer",
        border: `2px solid ${BLUE}`, background: open ? BLUE : "#fff", color: open ? "#fff" : BLUE,
        fontFamily: BODY_FONT, fontSize: 13, fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase", whiteSpace: "nowrap",
      }}>
        {cur?.Logo1 && <img src={cur.Logo1} alt="" style={{ width: 18, height: 18, objectFit: "contain" }} />}
        {current || "Teams"} <span aria-hidden="true" style={{ fontSize: 11 }}>{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 60, width: 460, boxShadow: "0 14px 36px rgba(0,30,70,0.22)", borderRadius: 14 }}>
          <TeamMocksRail current={current} year={year} teams={teams} full={full} columns={8} />
        </div>
      )}
    </div>
  );
}

// The sim, for anyone who'd draft it differently: "Don't like the picks?"
// with the Draft button, on the page's colors. team/nick: draft as that
// team (its weekly mock page); none: the sim's own start (the full mock).
// year: a class other than the sim's default (2028's pages). margin: its
// own spacing (under the hero by default; between picks, set by the page).
// Phones: the button in the middle, "Don't like / the picks?" stacked on
// its left and "Make your / own!" on its right, a size up so the two
// halves match.
// The Draft button goes straight into the sim (play); a team's banner adds a
// plain link to that team's sim page under it (/draftsim/{team} — what its
// fans draft; the link search engines credit, user 2026-12-11).
export function MakeYourOwnBanner(props) {
  const { team = "", nick = "", year = "", isMobile, margin = "0 0 18px" } = props;
  if (!team) return <BannerBody {...props} />;
  const y = year && year !== SIM_YEAR ? year : "";
  return (
    <div style={{ margin }}>
      <BannerBody {...props} margin="0" />
      <div style={{ textAlign: isMobile ? "center" : "right", marginTop: 7 }}>
        <Link to={`/draftsim${y ? `/${y}` : ""}/${team.toLowerCase()}`} style={{ color: BLUE, fontWeight: 900, fontSize: 13, textDecoration: "none" }}>
          {isMobile ? `What ${nick || teamLabel(props)} fans draft in the sim →` : `What ${nick || teamLabel(props)} fans draft in the ${y || SIM_YEAR} mock draft simulator →`}
        </Link>
      </div>
    </div>
  );
}
const teamLabel = (props) => props.teamName || props.team;
// The banner (user, 2026-12-13: "upgrade … to look better", then "make it
// a better sell", no slanted watermark): the page's colors with a dark sweep
// and faint yard lines, a second-color bar on top, a DRAFT SIM eyebrow with
// the sim icon, "Don't like the picks?" over a big "Make your own!" in the
// second color (white when it won't read on the first), what you get
// (every pick, trades, a grade), the Draft button and — once the sim
// stats load — how many mock drafts fans ran this week under it. Phones
// keep the button in the middle.
function BannerBody({ team = "", teamName = "", nick = "", year = "", c1, c2, ink, isMobile, margin = "0 0 18px" }) {
  const stats = useSimInsights();
  const week = stats?.totals?.week?.sims || 0;
  const draftButton = <DraftNowButton team={team} teamName={teamName} year={year && year !== SIM_YEAR ? year : ""} c1={c1} c2={c2} isMobile={isMobile} compact play />;
  const accent = readableOn(c2, c1);
  const frame = {
    position: "relative", overflow: "hidden", margin, color: ink, borderRadius: 16,
    background: [
      "repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0 2px, transparent 2px 56px)",
      "linear-gradient(115deg, rgba(0,0,0,0.34) 0%, rgba(0,0,0,0.1) 45%, rgba(0,0,0,0) 70%)",
      `linear-gradient(115deg, ${c1} 0%, ${c1} 58%, ${c2} 150%)`,
    ].join(", "),
    boxShadow: "0 10px 26px rgba(0,0,0,0.22), inset 0 0 0 1px rgba(255,255,255,0.08)",
  };
  const bar = <div aria-hidden="true" style={{ position: "absolute", top: 0, left: 0, right: 0, height: 4, background: c2 }} />;
  const eyebrow = (
    <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: isMobile ? 9 : 11, fontWeight: 900, letterSpacing: "0.18em", textTransform: "uppercase", opacity: 0.9 }}>
      <SimIcon size={isMobile ? 13 : 16} color={accent} />
      {nick ? `Draft Sim · Run the ${nick}' war room` : "Draft Sim · Run your own mock"}
    </div>
  );
  const sells = ["Make every pick", "Get live reactions", "Sign UDFAs"];
  const check = (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="6" cy="6" r="6" fill={accent} opacity="0.22" />
      <path d="M3.3 6.2 5.2 8 8.8 4.2" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  const proof = week > 0 && (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: isMobile ? 10 : 11, fontWeight: 800, opacity: 0.85, whiteSpace: "nowrap" }}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#22c55e", boxShadow: "0 0 6px rgba(34,197,94,0.9)" }} />
      {fmtN(week)} mock drafts this week
    </div>
  );
  if (isMobile) {
    return (
      <div style={{ ...frame, padding: "14px 12px 12px" }}>
        {bar}
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 8 }}>{eyebrow}</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 10 }}>
          <span style={{ fontWeight: 900, lineHeight: 1.1, minWidth: 0, fontSize: 15, textAlign: "right" }}>Don&apos;t like<br />the picks?</span>
          {draftButton}
          <span style={{ fontWeight: 900, lineHeight: 1.05, minWidth: 0, fontSize: 19, textAlign: "left", color: accent, textTransform: "uppercase" }}>Make your<br />own!</span>
        </div>
        <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "4px 10px", marginTop: 10, fontSize: 10.5, fontWeight: 800 }}>
          {sells.map((t) => <span key={t} style={{ display: "flex", alignItems: "center", gap: 4 }}>{check}{t}</span>)}
        </div>
        {proof && <div style={{ marginTop: 6 }}>{proof}</div>}
      </div>
    );
  }
  return (
    <div style={{ ...frame, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 18, padding: "20px 26px 18px" }}>
      {bar}
      <div style={{ position: "relative", minWidth: 0 }}>
        {eyebrow}
        <div style={{ marginTop: 6, fontSize: 18, fontWeight: 900, lineHeight: 1.1 }}>Don&apos;t like the picks?</div>
        <div style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.05, color: accent, textTransform: "uppercase", letterSpacing: "0.01em", textShadow: "0 2px 10px rgba(0,0,0,0.25)" }}>
          Make your own!
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", marginTop: 10, fontSize: 12, fontWeight: 800 }}>
          {sells.map((t) => <span key={t} style={{ display: "flex", alignItems: "center", gap: 6 }}>{check}{t}</span>)}
        </div>
      </div>
      <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {draftButton}
        {proof}
      </div>
    </div>
  );
}

// The community insights snapshot (compSnapshots/simInsights — rebuilt
// every 3 hours; getSiteSnapshot reads it once a page): null until loaded
// or when it's missing.
function useSimInsights() {
  const [doc, setDoc] = useState(null);
  useEffect(() => {
    let live = true;
    getSiteSnapshot(INSIGHTS_DOC).then((d) => live && setDoc(d || null));
    return () => { live = false; };
  }, []);
  return doc;
}

// The Draft Sim's icon: a pick board (three rows, the top one on the clock).
export function SimIcon({ size = 16, color = "currentColor" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0, display: "block" }}>
      <rect x="2.5" y="3" width="19" height="18" rx="3" fill="none" stroke={color} strokeWidth="2" />
      <rect x="6" y="7" width="12" height="2.6" rx="1.3" fill={color} />
      <rect x="6" y="11.2" width="9" height="2.6" rx="1.3" fill={color} opacity="0.6" />
      <rect x="6" y="15.4" width="6" height="2.6" rx="1.3" fill={color} opacity="0.35" />
    </svg>
  );
}

// The Draft Sim's card, above the videos in a mock page's side rail (user,
// 2026-12-13: trending player, dark; overhauled 2026-12-24: "it isnt really
// enticing right now"). Leads with the pitch (you're on the clock, a pick
// clock ticking down), then the class's top riser this week (headshot, name
// to his page — sized to fit the rail, never broken mid-name — how hot as a
// meter, no numbers) and the next two, a glowing button into the sim, and
// how many fans drafted this week. No risers yet: the fans' most common
// No. 1 pick in their place. No snapshot: the pitch and the button.
//
// On a team mock (user, 2026-12-28) the card is the team's: its colors and
// logo, "{Jets} on the clock" at the first pick it holds in today's order
// (simTeam doc's held), the players ITS fans are taking more this week
// (teamRisers — the same list as its sim page; its most drafted, labeled so,
// when no one's rising), and the button drafts as the team.
const fmtN = (n) => Number(n || 0).toLocaleString();
const RAIL_BG = "radial-gradient(120% 70% at 100% 0%, rgba(0,85,165,0.55) 0%, rgba(0,85,165,0) 60%), linear-gradient(165deg, #0c1a33 0%, #0a1222 55%, #0e2240 100%)";
function HeatMeter({ level = 1, size = 14, color = GOLD }) {
  return (
    <svg width={size} height={size * 1.07} viewBox="0 0 30 32" aria-label={["", "Rising", "Hot", "On fire"][level] || "Rising"} role="img" style={{ flexShrink: 0, overflow: "visible" }}>
      {[2, 1, 0].map((k) => (
        <path key={k} d={`M4 ${28 - k * 9} L15 ${18 - k * 9} L26 ${28 - k * 9}`} fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"
          stroke={level > k ? color : "rgba(255,255,255,0.14)"} />
      ))}
    </svg>
  );
}
// The card's pick clock: 0:30 down to 0:01, then again — its own component,
// so only it re-renders each second.
function PickClock() {
  const [t, setT] = useState(30);
  useEffect(() => {
    const id = setInterval(() => setT((v) => (v <= 1 ? 30 : v - 1)), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="wd-simcard-clock" style={{ color: t <= 10 ? "#ff5a66" : "#fff" }}>0:{String(t).padStart(2, "0")}</span>
  );
}
// A last name sized to the rail's room (long ones step down, never break).
const lastSize = (s = "") => (s.length > 11 ? 13 : s.length > 9 ? 14.5 : s.length > 7 ? 16 : 18);
const SIM_CARD_CSS = `
.wd-simcard-cta { position: relative; overflow: hidden; }
.wd-simcard-cta::after { content: ""; position: absolute; top: 0; bottom: 0; left: -60%; width: 40%;
  background: linear-gradient(100deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.55) 50%, rgba(255,255,255,0) 100%);
  transform: skewX(-18deg); animation: wdSimShine 3.6s ease-in-out infinite; }
.wd-simcard-cta:hover { filter: brightness(1.06); transform: translateY(-1px); }
.wd-simcard-clock { font-variant-numeric: tabular-nums; }
.wd-simcard-dot { animation: wdSimPulse 1.2s ease-in-out infinite; }
@keyframes wdSimShine { 0%, 55% { left: -60%; } 100% { left: 130%; } }
@keyframes wdSimPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .wd-simcard-cta::after, .wd-simcard-dot { animation: none; } }
`;
// A hex color mixed toward near-black (k: how much of the color is left).
const deepen = (hex, k) => {
  const n = parseInt((/^#?([0-9a-f]{6})$/i.exec(hex || "") || [0, "12305c"])[1], 16);
  return `#${[[n >> 16, 8], [(n >> 8) & 255, 12], [n & 255, 20]].map(([v, d]) => Math.round(v * k + d * (1 - k)).toString(16).padStart(2, "0")).join("")}`;
};
// The card's colors: the site's, or the team's over a darkened primary (so
// white always reads), its accent the first of its colors legible there.
function simCardLook(t) {
  if (!t) return { bg: RAIL_BG, accent: GOLD, bar: `linear-gradient(90deg, ${GOLD}, #ffd27a, ${GOLD})`, cta: `linear-gradient(180deg, #ffc25a 0%, ${GOLD} 60%, #dc8a0c 100%)`, ctaInk: "#1a1206", glow: "rgba(246,162,29,0.4)" };
  // A primary too light for white (the Saints' gold): the secondary's card.
  const base = isReadable("#ffffff", t.c1) || !t.c2 ? t.c1 : t.c2;
  let k = 0.85;
  while (k > 0.3 && !isReadable("#ffffff", deepen(base, k), 6)) k -= 0.05;
  const top = deepen(base, k);
  const bottom = deepen(base, k * 0.38);
  const accent = [t.accent, t.c2, t.c1, t.c3].find((c) => c && isReadable(c, top) && isReadable(c, bottom)) || "#ffffff";
  const ctaInk = [base, "#ffffff"].find((c) => isReadable(c, accent, 4.5)) || "#111111";
  return { bg: `linear-gradient(165deg, ${top} 0%, ${deepen(base, k * 0.65)} 55%, ${bottom} 100%)`, accent, bar: accent, cta: accent, ctaInk, glow: "rgba(0,0,0,0.35)" };
}
// The team's sim doc: undefined while loading, null without one.
function useSimTeam(year, team) {
  const [doc, setDoc] = useState(undefined);
  useEffect(() => {
    if (!team) return undefined;
    let live = true;
    setDoc(undefined);
    getSiteSnapshot(simTeamDoc(year, team)).then((d) => live && setDoc(d || null), () => live && setDoc(null));
    return () => { live = false; };
  }, [year, team]);
  return doc;
}
export function SimStatsRail({ year = SIM_YEAR, team = null }) {
  const doc = useSimInsights();
  const [badImg, setBadImg] = useState(false);
  // An old class's mock (or "all"): the sim's current class.
  const simYear = SIM_YEARS.includes(String(year)) ? String(year) : SIM_YEAR;
  const y = simYear !== SIM_YEAR ? simYear : "";
  const td = useSimTeam(simYear, team?.team);
  const look = simCardLook(team);
  const totals = team ? { week: td?.week, all: td?.all } : doc?.totals;
  const week = totals?.week?.sims || 0;
  const all = totals?.all?.sims || 0;
  const yd = team ? null : doc?.years?.[simYear];
  const players = (team ? td?.players : doc?.players) || {};
  const rising = team ? teamRisers(td) : yd?.risers || [];
  const listed = rising.length || !team ? rising : (td?.week?.most?.length ? td.week : td?.all)?.most || [];
  const risers = listed.filter((r) => players[r.id]?.L).slice(0, 3);
  const pick = team ? td?.held?.[0] : 1;
  const simPath = `/draftsim${y ? `/${y}` : ""}${team ? `/${team.team.toLowerCase()}` : ""}`;
  const lead = risers[0];
  const lp = lead ? players[lead.id] : null;
  const top = (yd?.week?.firstRound?.[0]?.id ? yd.week : yd?.all)?.firstRound?.[0];
  const topPlayer = !lead && top?.id ? players[top.id] : null;
  const name = (p, children, style) => (p.sl
    ? <Link to={`/player/${p.sl}`} style={{ color: "inherit", textDecoration: "none", ...style }}>{children}</Link>
    : <span style={{ ...style }}>{children}</span>);
  const kicker = { fontSize: 9, fontWeight: 900, letterSpacing: "0.16em", textTransform: "uppercase", color: look.accent };
  return (
    <div style={{ position: "relative", overflow: "hidden", containerType: "inline-size", background: look.bg, borderRadius: 16, padding: 14, marginBottom: 14, fontFamily: FONT, color: "#fff", boxShadow: "0 10px 26px rgba(0,0,0,0.25), inset 0 0 0 1px rgba(255,255,255,0.08)" }}>
      <style>{SIM_CARD_CSS}</style>
      <div aria-hidden="true" style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: look.bar }} />
      {team?.logo && <img src={team.logo} alt="" aria-hidden="true" style={{ position: "absolute", top: 18, right: -34, width: 150, height: 150, objectFit: "contain", opacity: 0.13, pointerEvents: "none" }} />}

      {/* Header: the sim's mark, LIVE while fans are drafting this week. */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {team?.logo ? <img src={team.logo} alt="" style={{ width: 34, height: 34, objectFit: "contain", flexShrink: 0 }} /> : (
          <div style={{ width: 26, height: 26, borderRadius: 7, display: "grid", placeItems: "center", background: "rgba(246,162,29,0.14)", border: "1px solid rgba(246,162,29,0.4)" }}>
            <SimIcon size={15} color={look.accent} />
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em" }}>Draft Sim</div>
        {week > 0 && (
          <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 9, fontWeight: 900, letterSpacing: "0.14em", color: "#86efac" }}>
            <span className="wd-simcard-dot" style={{ width: 6, height: 6, borderRadius: "50%", background: "#22c55e", boxShadow: "0 0 6px rgba(34,197,94,0.9)" }} />LIVE
          </span>
        )}
      </div>

      {/* The pitch, with the pick clock running (type sized to the card: cqi). */}
      <div style={{ marginTop: 12, fontSize: team ? "min(23px, 10.4cqi)" : "min(23px, 13.5cqi)", lineHeight: team ? 1.05 : 0.98, textTransform: "uppercase", whiteSpace: "nowrap" }}>
        {team ? <><span style={{ color: look.accent }}>{team.nick}</span><br />on the clock</> : <>You&apos;re on<br /><span style={{ color: look.accent }}>the clock</span></>}
      </div>
      <div style={{ marginTop: 8, display: "inline-flex", alignItems: "center", gap: 7, background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 999, padding: "4px 10px" }}>
        <span className="wd-simcard-dot" style={{ width: 6, height: 6, borderRadius: "50%", background: "#e11d2e", boxShadow: "0 0 6px rgba(225,29,46,0.8)" }} />
        <span style={{ fontSize: 8.5, fontWeight: 900, letterSpacing: "0.14em", color: "rgba(255,255,255,0.6)" }}>{pick ? `PICK ${pick}` : "YOUR PICK"}</span>
        <span style={{ fontSize: 13, lineHeight: 1 }}><PickClock /></span>
      </div>
      <div style={{ marginTop: 8, fontSize: 11, lineHeight: 1.35, color: "rgba(255,255,255,0.72)", fontFamily: BODY_FONT }}>
        {team ? `Run the ${team.nick}' draft, all 7 rounds. Make trades. Get graded.` : "Pick for any team, all 7 rounds. Make trades. Get graded."}
      </div>

      {lp && (
        <div style={{ marginTop: 12, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 12, padding: "10px 10px 4px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <span style={{ ...kicker, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{!team ? "Rising this week" : rising.length ? `Rising with ${team.nick} fans` : `${team.nick} fans' favorites`}</span>
            {rising.length > 0 && <HeatMeter level={lead.level} size={14} color={look.accent} />}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
            <div style={{ width: 46, height: 46, flexShrink: 0, borderRadius: "50%", background: "rgba(255,255,255,0.08)", border: `2px solid ${look.accent}`, overflow: "hidden" }}>
              {lp.h && !badImg
                ? <img loading="lazy" src={lp.h} alt="" onError={() => setBadImg(true)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
                : lp.lg ? <img loading="lazy" src={lp.lg} alt="" style={{ width: "70%", height: "70%", margin: "15%", objectFit: "contain" }} /> : null}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              {name(lp, <>
                <div style={{ fontSize: 10.5, fontWeight: 800, color: "rgba(255,255,255,0.75)", lineHeight: 1.1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{lp.F}</div>
                <div title={`${lp.F} ${lp.L}`} style={{ fontSize: lastSize(lp.L), fontWeight: 900, lineHeight: 1.1, textTransform: "uppercase", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{lp.L}</div>
              </>, { display: "block" })}
              <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 3, fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.6)", fontFamily: BODY_FONT }}>
                {lp.lg && <img loading="lazy" src={lp.lg} alt="" style={{ width: 14, height: 14, objectFit: "contain" }} />}
                {lp.pos && <span>{lp.pos}</span>}
              </div>
            </div>
          </div>
          {risers.length > 1 && (
            <div style={{ marginTop: 8 }}>
              {risers.slice(1).map((r) => {
                const p = players[r.id];
                return (
                  <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 7, padding: "6px 0", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
                    {p.lg ? <img loading="lazy" src={p.lg} alt="" style={{ width: 16, height: 16, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 16, flexShrink: 0 }} />}
                    {name(p, `${p.F} ${p.L}`, { flex: 1, minWidth: 0, fontSize: 11, fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" })}
                    <span style={{ fontSize: 9, fontWeight: 900, color: "rgba(255,255,255,0.5)", flexShrink: 0 }}>{p.pos}</span>
                    {rising.length > 0 && <HeatMeter level={r.level} size={11} color={look.accent} />}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {topPlayer && (
        <div style={{ marginTop: 12, fontSize: 11, color: "rgba(255,255,255,0.7)", fontFamily: BODY_FONT, lineHeight: 1.35 }}>
          Fans&apos; No. 1 pick: <b style={{ color: "#fff" }}>{topPlayer.F} {topPlayer.L}</b>
        </div>
      )}

      <Link to={team ? `${simPath}?play=1` : simPath} className="wd-simcard-cta" style={{
        display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 12, padding: "11px 12px", borderRadius: 999,
        background: look.cta, color: look.ctaInk, textDecoration: "none",
        fontSize: team ? "min(13px, 6.6cqi)" : "min(13px, 7.4cqi)", whiteSpace: "nowrap", fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", boxShadow: `0 6px 18px ${look.glow}`, transition: "transform .15s ease, filter .15s ease",
      }}>
        {team ? `Draft the ${team.nick}` : "Start your mock"}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>
      </Link>
      {(week > 0 || all > 0) && (
        <div style={{ marginTop: 9, textAlign: "center", fontSize: 10.5, lineHeight: 1.4, color: "rgba(255,255,255,0.7)", fontFamily: BODY_FONT }}>
          <b style={{ color: "#fff", fontFamily: FONT }}>{fmtN(week || all)}</b> {team ? `${team.nick} ` : ""}{week > 0 ? "mocks drafted this week" : "mocks drafted"}
        </div>
      )}
      <Link to={team ? simPath : "/draftsim/community"} style={{ display: "block", marginTop: 4, textAlign: "center", fontSize: 10.5, fontWeight: 900, color: look.accent, textDecoration: "none" }}>
        {team ? `See what ${team.nick} fans draft →` : "See what fans draft →"}
      </Link>
    </div>
  );
}

// A pick in a trade card's chips (a saved trade's: { year, round, original,
// overall — null for a later draft's }): this draft's by its number
// ("No. 9"), a later draft's by year and round ("2028 R2"). from: the team
// that gave it up — another team's original pick adds whose ("PHI").
export const tradeChip = (p, from = "") => ({
  main: p.overall ? `No. ${p.overall}` : `${p.year} R${p.round}`,
  sub: p.original && from && p.original !== from ? p.original : "",
});

// A trade, as a graphic, set right before the pick it's about: a thin
// strip with the headline, then the two sides in a band — each on its own
// colors, its dark logo (LogoDark — the band is dark; Logo1 without one),
// to its team page, beside its name and the picks it
// received as one-line chips, the second side mirrored — with swap arrows
// between. sides: two [{ team, brand (fetchNflBranding's), picks:
// [tradeChip], note (in place of chips when it got none listed), label
// (after its name — "get" by default), heading (a big header in place of
// the name — the recap's RECEIVED / GAVE UP) }]. footer: a line under the band.
// A hex color's lightness — is it a light ink (white text) or a dark one?
const isLight = (hex) => {
  const m = String(hex || "").trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return true;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
};

// A side's logo and name go to hrefOf(team) — the Weekly Mock's pages pass
// the team's own mock (user, 2026-12-29) — else its team page.
export function TradeCard({ title, sides, isMobile, tag = "TRADE", footer = "", hrefOf = (t) => `/nfl/${String(t).toLowerCase()}` }) {
  const side = ({ team, brand = {}, picks = [], note = "", label = "get", heading = "" }, flip) => {
    const c1 = brand.Color1 || BLUE;
    const c2 = brand.Color2 || GOLD;
    const ink = textOn(c1, c2);
    const lightInk = isLight(ink);
    const name = brand.Team || NFL_TEAMS[team] || team;
    const logo = isMobile ? 30 : 40;
    return (
      <div key={flip ? "right" : "left"} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: flip ? "row-reverse" : "row", alignItems: "center", gap: isMobile ? 8 : 12,
        padding: isMobile ? (flip ? "8px 10px 8px 22px" : "8px 22px 8px 10px") : (flip ? "10px 16px 10px 30px" : "10px 30px 10px 16px"),
        background: `linear-gradient(${flip ? 250 : 110}deg, ${c1} 0%, ${c1} 60%, ${c2} 140%)`, color: ink }}>
        <Link to={hrefOf(team)} title={name} style={{ flexShrink: 0, lineHeight: 0 }}>
          {brand.LogoDark || brand.Logo1
            ? <img src={brand.LogoDark || brand.Logo1} alt={name} style={{ width: logo, height: logo, objectFit: "contain", filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.25))" }} />
            : <span style={{ display: "inline-block", width: logo, height: logo }} />}
        </Link>
        <div style={{ minWidth: 0, display: "flex", flexDirection: "column", alignItems: flip ? "flex-end" : "flex-start", gap: 4 }}>
          {heading ? (
            <span style={{ fontFamily: FONT, fontSize: isMobile ? 16 : 22, lineHeight: 1, letterSpacing: "0.06em", whiteSpace: "nowrap", textShadow: "0 1px 3px rgba(0,0,0,0.25)" }}>{heading}</span>
          ) : (
            <span style={{ fontSize: isMobile ? 10 : 11, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", whiteSpace: "nowrap" }}>
              <Link to={hrefOf(team)} style={{ color: "inherit", textDecoration: "none" }}>{name}</Link>{picks.length ? <span style={{ opacity: 0.7 }}> {label}</span> : null}
            </span>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: flip ? "flex-end" : "flex-start", gap: 4 }}>
            {picks.map((p, i) => (
              // A chip in the team's own colors: a see-through tint of its
              // ink over the panel, outlined, the pick in the ink color.
              <span key={i} style={{ display: "inline-flex", alignItems: "baseline", gap: 5, color: ink, borderRadius: 999,
                background: lightInk ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.10)",
                border: `1px solid ${lightInk ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.28)"}`,
                padding: isMobile ? "2px 8px" : "3px 10px", whiteSpace: "nowrap", backdropFilter: "blur(2px)" }}>
                <span style={{ fontFamily: FONT, fontSize: isMobile ? 12 : 14, textShadow: lightInk ? "0 1px 2px rgba(0,0,0,0.25)" : "none" }}>{p.main}</span>
                {p.sub && <span style={{ fontFamily: BODY_FONT, fontSize: 10, fontWeight: 800, opacity: 0.78 }}>{p.sub}</span>}
              </span>
            ))}
            {!picks.length && note && <span style={{ fontFamily: BODY_FONT, fontSize: 11, fontWeight: 700, opacity: 0.85 }}>{note}</span>}
          </div>
        </div>
      </div>
    );
  };
  return (
    <div className="wd-mock-card" style={{ borderRadius: 14, overflow: "hidden", boxShadow: CARD_SHADOW, background: "#fff" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: isMobile ? "5px 10px" : "6px 14px", background: INK, color: "#fff" }}>
        <span style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.14em", background: GOLD, color: "#1a1005", borderRadius: 999, padding: "2px 8px", whiteSpace: "nowrap" }}>{tag}</span>
        <span style={{ fontFamily: BODY_FONT, fontSize: isMobile ? 11 : 12, fontWeight: 800, minWidth: 0 }}>{title}</span>
      </div>
      <div style={{ position: "relative", display: "flex", alignItems: "stretch" }}>
        {side(sides[0], false)}
        <span aria-hidden="true" style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: isMobile ? 26 : 32, height: isMobile ? 26 : 32,
          borderRadius: "50%", background: "#fff", color: INK, display: "flex", alignItems: "center", justifyContent: "center", fontSize: isMobile ? 14 : 17, fontWeight: 900,
          boxShadow: "0 2px 6px rgba(0,0,0,0.3)" }}>⇄</span>
        {side(sides[1], true)}
      </div>
      {footer && <div style={{ padding: isMobile ? "5px 10px" : "6px 14px", fontFamily: BODY_FONT, fontSize: 11, fontWeight: 700, color: MUTED, background: "#f7f9fc" }}>{footer}</div>}
    </div>
  );
}

export const heroText = (isMobile) => ({
  margin: 0, maxWidth: 720, fontSize: isMobile ? 13 : 15, fontWeight: 600, color: "rgba(255,255,255,0.88)", lineHeight: 1.55, fontFamily: BODY_FONT,
});

export const heroPill = {
  display: "inline-block", padding: "4px 12px", borderRadius: 999, background: "rgba(255,255,255,0.14)",
  color: "#fff", fontSize: 12, fontWeight: 900, fontFamily: BODY_FONT,
};

// Filter chip (year, round) — DraftOrderPage's.
export const chip = (on, isMobile) => ({
  border: `2px solid ${on ? BLUE : "#d8dee8"}`, background: on ? BLUE : "#fff", color: on ? "#fff" : "#3a4352",
  borderRadius: 999, padding: isMobile ? "6px 11px" : "7px 16px", fontFamily: "inherit", fontWeight: 900, fontSize: isMobile ? 12 : 13,
  letterSpacing: "0.05em", cursor: "pointer",
});

// kind: "gold" (primary on the hero), "ghost" (secondary on the hero),
// "blue" / "outline" / "danger" (on white).
const BUTTON_KINDS = {
  gold: { background: GOLD, color: "#fff", border: `2px solid ${GOLD}` },
  ghost: { background: "rgba(255,255,255,0.12)", color: "#fff", border: "2px solid rgba(255,255,255,0.45)" },
  blue: { background: BLUE, color: "#fff", border: `2px solid ${BLUE}` },
  outline: { background: "#fff", color: BLUE, border: "2px solid #d8dee8" },
  danger: { background: "#fff", color: "#b42318", border: "2px solid #f1c4bf" },
};
export const button = (kind, isMobile) => ({
  ...BUTTON_KINDS[kind],
  borderRadius: 999, padding: isMobile ? "8px 14px" : "9px 20px", fontFamily: FONT, fontWeight: 900, fontSize: isMobile ? 12 : 13,
  letterSpacing: "0.05em", textTransform: "uppercase", cursor: "pointer", whiteSpace: "nowrap", textDecoration: "none",
  display: "inline-flex", alignItems: "center", gap: 6,
});

export function SectionTitle({ isMobile, children, right }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, margin: "0 2px 12px" }}>
      <h2 style={{ margin: 0, fontSize: isMobile ? 16 : 20, fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.06em" }}>{children}</h2>
      {right}
    </div>
  );
}

// Hover lift shared by the cards and pick rows.
export const MOCK_CARD_CSS = `
  .wd-mock-card { transition: transform 0.16s ease, box-shadow 0.16s ease; }
  .wd-mock-card:hover { transform: translateY(-2px); box-shadow: 0 10px 24px rgba(0,0,0,0.14) !important; }
  /* A card with the video playing in it stays put: a transform would trap Mediavine's floating player inside it. */
  .wd-mock-card:has(.wd-player-video) { transform: none !important; }
  @media (prefers-reduced-motion: reduce) { .wd-mock-card, .wd-mock-card:hover { transition: none; transform: none; } }
`;

// The NFL Homage card for phones (MarginAds shows nothing there). Holds its
// height while the ad loads so the page doesn't jump.
export function PhoneAd({ isMobile, preferTeam = "" }) {
  const ad = useAdSelection({ enabled: isMobile, preferTeam });
  if (!isMobile || ad.adFree) return null;
  return (
    <div style={{ margin: "4px 0 16px" }}>
      {ad.adData ? (
        <MobileAdCard
          ad={ad.adData}
          branding={ad.adTeamBranding}
          label={ad.adData.School || teamNameFromAbbr(ad.adData.Team)}
          allAds={ad.allAds}
          onPick={ad.setAdData}
          visible={ad.adVisible && ad.brandingReady}
        />
      ) : (
        <div aria-hidden="true" style={{ height: MOBILE_AD_HEIGHT + 17 }} />
      )}
    </div>
  );
}
