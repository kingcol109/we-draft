// src/components/draftSim/simKit.jsx
//
// The Draft Sim's page kit (user, 2026-12-11): the look of the team pages
// (TeamSimHub.jsx), shared by Community (SimCommunity.jsx) and the Sim
// Profile (SimProfile.jsx) — dark cards, Bebas Neue numbers and names,
// team-colored glows, the glowing Draft button, headshots that never cut
// off a head, the heat meter for risers, and the margins' team list.
// KIT_CSS goes on each page once (it loads Bebas Neue — index.js's <link>
// never renders).
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { NFL_DIVISIONS } from "../NFLTeamRail";

export const GOLD = "#f6a21d";
export const INK = "#0e1626";
export const LINE = "#1d2a44";
export const MUTED = "#8b9bb4";
export const SOFT = "#c9d4e5";
export const BODY = "Arial, sans-serif";
export const BEBAS = "'Bebas Neue', 'Arial Black', Arial, sans-serif";

// A team color bright enough to read on the dark page (else gold).
export function lum(hex) {
  const m = String(hex || "").replace("#", "").match(/^([0-9a-f]{6})$/i);
  if (!m) return 0;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const brightOf = (...cs) => cs.find((c) => lum(c) > 0.12 && lum(c) < 0.9) || GOLD;
export const rgba = (hex, a) => {
  const m = String(hex || "").replace("#", "").match(/^([0-9a-f]{6})$/i);
  if (!m) return `rgba(246,162,29,${a})`;
  return `rgba(${parseInt(m[1].slice(0, 2), 16)},${parseInt(m[1].slice(2, 4), 16)},${parseInt(m[1].slice(4, 6), 16)},${a})`;
};
export const pct = (n, of) => (of ? Math.round((100 * n) / of) : 0);
export const fmt = (n) => Number(n || 0).toLocaleString();
export const ordinal = (n) => { const s = ["th", "st", "nd", "rd"]; const v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
export const nameOf = (pl) => (pl ? `${pl.F} ${pl.L}`.trim() : "Unknown");
// Bebas size for a name: long ones shrink instead of breaking mid-word.
export const nameSize = (pl, base) => base * (nameOf(pl).length > 22 ? 0.78 : nameOf(pl).length > 17 ? 0.9 : 1);

export const KIT_CSS = `
@import url("https://fonts.googleapis.com/css2?family=Bebas+Neue&display=swap");
.tsh-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:20px;align-items:start}
.tsh-rail{display:none}
@media (min-width:1280px){
  .tsh-layout{grid-template-columns:190px minmax(0,1fr) 316px}
  .tsh-rail{display:block;position:sticky;top:14px;max-height:calc(100vh - 28px);overflow-y:auto;scrollbar-width:thin;scrollbar-color:rgba(245,166,35,.55) transparent;padding-right:2px}
  .tsh-rail::-webkit-scrollbar{width:6px}
  .tsh-rail::-webkit-scrollbar-track{background:transparent}
  .tsh-rail::-webkit-scrollbar-thumb{background:linear-gradient(#f5a623,#0055a5);border-radius:6px}
  .tsh-rail::-webkit-scrollbar-thumb:hover{background:#f5a623}
  .tsh-narrow{display:none!important}
}
.tsh-card{background:${INK};border:1px solid ${LINE};border-radius:18px;padding:20px}
.tsh-h2{font-family:${BEBAS};font-weight:400;color:#fff;font-size:30px;letter-spacing:.03em;margin:0;line-height:1}
.tsh-kick{color:${MUTED};font:900 11px ${BODY};letter-spacing:.16em;text-transform:uppercase}
.tsh-row{display:flex;align-items:center;gap:14px;padding:10px 12px;border-radius:12px;text-decoration:none;color:inherit;transition:background .15s}
.tsh-row:hover{background:rgba(255,255,255,.04)}
.tsh-seg{display:inline-flex;background:#0a1120;border:1px solid ${LINE};border-radius:999px;padding:4px}
.tsh-seg button{border:0;background:none;color:${SOFT};font:900 12px ${BODY};letter-spacing:.08em;text-transform:uppercase;padding:9px 16px;border-radius:999px;cursor:pointer}
.tsh-bar{height:10px;border-radius:999px;background:#18233a;overflow:hidden}
.tsh-bar>i{display:block;height:100%;border-radius:999px;transition:width .5s ease}
.tsh-fade{animation:tshIn .35s ease both}
@keyframes tshIn{from{opacity:0}to{opacity:1}}

/* The Draft button: a breathing glow, a shine when hovered. */
.tsh-go{position:relative;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;gap:14px;border:0;cursor:pointer;
  font:900 18px ${BODY};letter-spacing:.07em;text-transform:uppercase;border-radius:16px;text-decoration:none;
  background:linear-gradient(180deg,var(--go-hi),var(--go));color:var(--go-ink);
  box-shadow:0 0 0 0 var(--glow),0 14px 36px var(--glow2),inset 0 1px 0 rgba(255,255,255,.35);
  animation:tshGlow 2.4s ease-in-out infinite;transition:transform .15s}
.tsh-go:hover{transform:translateY(-2px) scale(1.015)}
.tsh-go:active{transform:translateY(0) scale(.99)}
.tsh-go::after{content:"";position:absolute;inset:0;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.45) 50%,transparent 65%);transform:translateX(-120%);transition:transform .7s ease}
.tsh-go:hover::after{transform:translateX(120%)}
.tsh-go .tsh-play{display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:var(--go-ink);color:var(--go);flex-shrink:0}
@keyframes tshGlow{0%,100%{box-shadow:0 0 0 0 var(--glow),0 14px 36px var(--glow2),inset 0 1px 0 rgba(255,255,255,.35)}
  50%{box-shadow:0 0 0 12px rgba(0,0,0,0),0 18px 46px var(--glow2),inset 0 1px 0 rgba(255,255,255,.35)}}
.tsh-dot{width:8px;height:8px;border-radius:50%;background:#ef4444;display:inline-block;animation:tshPulse 1.6s ease-in-out infinite}
@keyframes tshPulse{0%,100%{opacity:1}50%{opacity:.35}}
.tsh-ring{animation:tshRing 1.1s ease-out both}
@keyframes tshRing{from{stroke-dashoffset:var(--full)}}
.tsh-strip{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:2px 2px 6px}
.tsh-strip::-webkit-scrollbar{display:none}
.tsh-sticky{position:fixed;left:0;right:0;bottom:var(--wd-anchor,0px);z-index:40;padding:10px 12px calc(10px + env(safe-area-inset-bottom));
  background:linear-gradient(180deg,rgba(7,13,24,0),rgba(7,13,24,.92) 30%);transition:opacity .25s}
.tsh-flame{display:inline-block;animation:tshPulse 1.6s ease-in-out infinite}
/* The hottest trend's chevrons glow. */
.tsh-hot{animation:tshHot 1.8s ease-in-out infinite}
@keyframes tshHot{0%,100%{filter:drop-shadow(0 0 2px var(--hot))}50%{filter:drop-shadow(0 0 9px var(--hot))}}
@media (prefers-reduced-motion:reduce){.tsh-go,.tsh-dot,.tsh-ring,.tsh-fade,.tsh-hot,.tsh-flame{animation:none}.tsh-go::after{display:none}}
`;

// The Draft button. big: the header's.
export function DraftButton({ nick, accent, onClick, size = "md", full = false, label = null }) {
  const ink = lum(accent) > 0.45 ? "#0b1220" : "#fff";
  const s = { lg: { pad: "20px 34px", font: 21, play: 34 }, md: { pad: "15px 24px", font: 16, play: 26 }, sm: { pad: "13px 18px", font: 14, play: 22 } }[size];
  return (
    <button type="button" className="tsh-go" onClick={onClick}
      style={{ "--go": accent, "--go-hi": rgba(accent, 0.82), "--go-ink": ink, "--glow": rgba(accent, 0.55), "--glow2": rgba(accent, 0.38), padding: s.pad, fontSize: s.font, width: full ? "100%" : undefined }}>
      <span className="tsh-play" style={{ width: s.play, height: s.play, fontSize: s.play * 0.42 }} aria-hidden>▶</span>
      {label || `Draft as the ${nick}`}
    </button>
  );
}

export function TeamRail({ team, branding, names, pathFor, accent, title = "Draft as" }) {
  return (
    <nav className="tsh-rail" aria-label="Other teams">
      <div className="tsh-card" style={{ padding: "12px 0" }}>
        <div className="tsh-kick" style={{ padding: "0 14px 6px" }}>{title}</div>
        {NFL_DIVISIONS.map(([division, abbrs]) => (
          <div key={division}>
            <div style={{ padding: "8px 14px 3px", fontSize: 9, fontWeight: 900, color: "#5d6c86", letterSpacing: ".14em", textTransform: "uppercase" }}>{division}</div>
            {abbrs.map((abbr) => {
              const on = abbr === team;
              const t = branding?.[abbr] || {};
              return (
                <Link key={abbr} to={pathFor(abbr)} aria-current={on ? "page" : undefined}
                  style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 14px", textDecoration: "none", color: on ? "#fff" : SOFT,
                    background: on ? rgba(accent, 0.14) : "transparent", borderLeft: `3px solid ${on ? accent : "transparent"}`, fontWeight: 900, fontSize: 12.5 }}>
                  {t.LogoDark || t.Logo1 ? <img src={t.LogoDark || t.Logo1} alt="" style={{ width: 22, height: 22, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 22, fontSize: 9 }}>{abbr}</span>}
                  <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{names.nickname(abbr)}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}

// Narrow screens: every team as a swipeable strip, this one centered.
export function TeamStrip({ team, branding, pathFor, accent }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const on = el?.querySelector("[aria-current=page]");
    if (el && on) el.scrollLeft = on.offsetLeft - el.clientWidth / 2 + on.clientWidth / 2;
  }, [team]);
  return (
    <nav ref={ref} className="tsh-strip" aria-label="Other teams" style={{ padding: "2px 10px 6px" }}>
      {NFL_DIVISIONS.flatMap(([, abbrs]) => abbrs).map((abbr) => {
        const on = abbr === team;
        const t = branding?.[abbr] || {};
        return (
          <Link key={abbr} to={pathFor(abbr)} aria-current={on ? "page" : undefined} aria-label={abbr}
            style={{ flexShrink: 0, width: 46, height: 46, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center",
              background: on ? rgba(accent, 0.2) : INK, border: `2px solid ${on ? accent : LINE}` }}>
            {t.LogoDark || t.Logo1 ? <img src={t.LogoDark || t.Logo1} alt="" style={{ width: 28, height: 28, objectFit: "contain" }} /> : <span style={{ fontSize: 10, fontWeight: 900, color: SOFT }}>{abbr}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

// A headshot in a circle: the whole head, never cut off — the ESPN PNGs
// (600×436, head and shoulders) fit by height with room above.
export function Headshot({ pl, size, ring }) {
  const [bad, setBad] = useState(false);
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, overflow: "hidden", position: "relative", background: "radial-gradient(circle at 50% 38%, #2a3a5c, #0a1120 75%)", boxShadow: ring ? `0 0 0 2px ${ring}` : `inset 0 0 0 1px ${LINE}` }}>
      {pl?.h && !bad
        ? <img src={pl.h} alt="" onError={() => setBad(true)} style={{ position: "absolute", left: "50%", bottom: 0, height: "90%", width: "auto", maxWidth: "none", transform: "translateX(-50%)" }} />
        : pl?.lg ? <img src={pl.lg} alt="" style={{ position: "absolute", inset: "22%", width: "56%", height: "56%", objectFit: "contain" }} /> : null}
    </div>
  );
}
// A free-standing cutout (no circle): the fans' pick and Rising. The ESPN
// PNGs are cut square at the sides and bottom, and broad shoulders run the
// full width (Kelley Jones): fade those edges so no one ends in a hard line.
const CUT_MASK = "linear-gradient(to right, transparent 0, #000 16%, #000 84%, transparent 100%), linear-gradient(to top, transparent 0, #000 18%)";
export function Cutout({ pl, height, glow, fill = false }) {
  const [bad, setBad] = useState(false);
  return (
    <div style={{ position: "relative", height: fill ? "auto" : height, minHeight: height, alignSelf: fill ? "stretch" : undefined, width: height * 1.2, flexShrink: 0 }}>
      <div style={{ position: "absolute", left: "8%", right: "8%", bottom: 0, height: "75%", borderRadius: "50% 50% 0 0", background: `radial-gradient(circle at 50% 70%, ${glow}, transparent 70%)` }} />
      {pl?.h && !bad
        ? <img src={pl.h} alt="" onError={() => setBad(true)} style={{ position: "absolute", left: "50%", bottom: 0, height: "100%", width: "auto", maxWidth: "none", transform: "translateX(-50%)", filter: "drop-shadow(0 10px 24px rgba(0,0,0,.5))", WebkitMaskImage: CUT_MASK, maskImage: CUT_MASK, WebkitMaskComposite: "source-in", maskComposite: "intersect" }} />
        : pl?.lg ? <img src={pl.lg} alt="" style={{ position: "absolute", left: "20%", top: "20%", width: "60%", height: "60%", objectFit: "contain" }} /> : null}
    </div>
  );
}

export function PlayerName({ pl, size = 15 }) {
  const text = nameOf(pl);
  return pl?.sl ? <Link to={`/player/${pl.sl}`} style={{ color: "#fff", textDecoration: "none", fontWeight: 900, fontSize: size }}>{text}</Link>
    : <span style={{ fontWeight: 900, fontSize: size }}>{text}</span>;
}
export function Meta({ pl, school = true }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, color: MUTED, fontSize: 12.5, fontWeight: 700, marginTop: 2, minWidth: 0 }}>
      {pl?.lg && <img src={pl.lg} alt="" style={{ width: 16, height: 16, objectFit: "contain" }} />}
      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{[pl?.pos, school && pl?.s].filter(Boolean).join(" · ")}</span>
    </div>
  );
}

// The percent, as a ring.
export function Ring({ value, size, accent }) {
  const r = size / 2 - 7;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="9" />
        <circle className="tsh-ring" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={accent} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} style={{ "--full": c }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: BEBAS, fontSize: size * 0.34, lineHeight: 1 }}>
        {value}<span style={{ fontSize: "0.55em", marginTop: "0.15em" }}>%</span>
      </div>
    </div>
  );
}

// Rising this week, in the team's colors. How hard each one is rising is a
// heat meter, not numbers (user, 2026-12-11: "week / all and up numbers are
// meaningless to most users"): one to three chevrons lit, a word under them
// (Heating up · Rising · Surging) — the clearer the trend, the more lit and
// the stronger the glow.
export const HEAT_WORDS = ["", "Heating up", "Rising", "Surging"];
export function Heat({ level, accent, size = 1, label = true }) {
  const w = 30 * size;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, flexShrink: 0, width: label ? Math.max(w, 58) : w }} role="img" aria-label={HEAT_WORDS[level]}>
      <svg width={w} height={w * 1.05} viewBox="0 0 30 32" className={level === 3 ? "tsh-hot" : undefined} style={{ "--hot": rgba(accent, 0.9), overflow: "visible" }} aria-hidden>
        {[2, 1, 0].map((k) => {
          const on = level > k;
          return (
            <path key={k} d={`M4 ${28 - k * 9} L15 ${18 - k * 9} L26 ${28 - k * 9}`} fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"
              stroke={on ? accent : "rgba(255,255,255,.13)"} style={on ? { filter: `drop-shadow(0 0 ${2 + level * 2}px ${rgba(accent, 0.35 + level * 0.15)})` } : undefined} />
          );
        })}
      </svg>
      {label && <span style={{ font: `900 8.5px ${BODY}`, letterSpacing: ".06em", textTransform: "uppercase", color: level === 3 ? "#fff" : level === 2 ? SOFT : MUTED, whiteSpace: "nowrap" }}>{HEAT_WORDS[level]}</span>}
    </div>
  );
}

export function Rising({ risers, players, sub, accent, c1, logo, rail = false, title = "Rising this week", teamLogo = null }) {
  return (
    <section style={{ position: "relative", overflow: "hidden", borderRadius: 18, border: `1px solid ${rgba(accent, 0.45)}`, padding: rail ? "16px 14px" : 20,
      background: `repeating-linear-gradient(135deg, rgba(255,255,255,.03) 0 2px, transparent 2px 14px), radial-gradient(420px 240px at 100% 0%, ${rgba(accent, 0.2)}, transparent 70%), linear-gradient(165deg, ${c1} 0%, #0a1426 62%, ${INK} 100%)`,
      boxShadow: `0 18px 44px ${rgba(c1, 0.35)}` }}>
      {logo && <img src={logo} alt="" aria-hidden style={{ position: "absolute", right: -34, top: -26, width: 150, opacity: 0.12, transform: "rotate(-8deg)", pointerEvents: "none" }} />}
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 12 }}>
        <Heat level={3} accent={accent} size={0.85} label={false} />
        <div>
          <div style={{ fontFamily: BEBAS, fontSize: 30, lineHeight: 0.95 }}>{title}</div>
          <div style={{ color: "rgba(255,255,255,.72)", fontSize: 12, fontWeight: 700 }}>{sub}</div>
        </div>
      </div>
      <div style={{ position: "relative", display: "grid", gap: 8, marginTop: 14 }}>
        {risers.map((r, i) => {
          const pl = players[r.id];
          return (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, padding: i === 0 ? "8px 8px 8px 2px" : "8px 8px", borderRadius: 14,
              background: i === 0 ? rgba(accent, 0.12) : "rgba(5,10,20,.35)", border: `1px solid ${i === 0 ? rgba(accent, 0.4) : "rgba(255,255,255,.06)"}` }}>
              {i === 0 ? <Cutout pl={pl} height={rail ? 62 : 84} glow={rgba(accent, 0.45)} /> : <Headshot pl={pl} size={rail ? 46 : 56} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ lineHeight: 1.15 }}><PlayerName pl={pl} size={i === 0 ? 15 : 13.5} /></div>
                <Meta pl={pl} school={false} />
              </div>
              {teamLogo && teamLogo(r) && <img src={teamLogo(r)} alt="" title="The team fans take him for most" style={{ width: 24, height: 24, objectFit: "contain", flexShrink: 0, opacity: 0.9 }} />}
              <Heat level={r.level} accent={accent} size={rail ? 0.8 : 1} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function PlayerList({ title, kicker, rows, players, accent, stat, sub }) {
  return (
    <section className="tsh-card">
      <div className="tsh-kick">{kicker}</div>
      <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 10 }}>{title}</h2>
      {rows.map((r) => {
        const pl = players[r.id];
        const [big, small] = stat(r);
        return (
          <div key={r.id} className="tsh-row" style={{ borderTop: `1px solid ${LINE}`, borderRadius: 0 }}>
            <Headshot pl={pl} size={50} />
            <div style={{ flex: 1, minWidth: 0 }}><PlayerName pl={pl} /><Meta pl={pl} /></div>
            <div style={{ textAlign: "right", flexShrink: 0 }}>
              <div style={{ fontFamily: BEBAS, fontSize: 28, lineHeight: 1, color: accent }}>{big}</div>
              <div style={{ color: MUTED, fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>{small}</div>
              <div style={{ color: MUTED, fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap" }}>{sub(r)}</div>
            </div>
          </div>
        );
      })}
    </section>
  );
}

// ── Freshness for search (user, 2026-12-11: "make sure the seo metadata
// takes advantage of the fact that these are being updated") ──
// The snapshots rebuild every 3 hours (scripts/buildSimInsights.mjs); each
// page states when its data was built — visibly (updatedText, an absolute
// time, since bots get a cached copy up to 7 days old) and in its tags
// (SeoFresh: og:updated_time, a WebPage with dateModified and breadcrumbs).
export const builtMs = (t) => (t?.toMillis ? t.toMillis() : t?.seconds ? t.seconds * 1000 : typeof t === "number" ? t : 0);
export const updatedText = (ms) => (ms ? `Updated ${new Date(ms).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ET` : "");
const SITE = "https://we-draft.com";
// crumbs: [[name, path], …] after We-Draft.com; the last is this page.
// description: a live one (the data's own numbers) over the page's default.
// images: { wide, four3, square } (utils/draftSim/meta.js simImages).
export function SeoFresh({ url, name, description, crumbs, ms, images }) {
  const iso = ms ? new Date(ms).toISOString() : null;
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": url, url, name, ...(description ? { description } : {}), ...(iso ? { dateModified: iso } : {}), ...(images ? { image: [images.wide, images.four3, images.square], primaryImageOfPage: images.wide } : {}), isPartOf: { "@type": "WebSite", name: "We-Draft.com", url: SITE } },
      { "@type": "BreadcrumbList", itemListElement: [["We-Draft.com", "/"], ...crumbs].map(([n, path], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: `${SITE}${path}` })) },
    ],
  };
  return (
    <Helmet>
      {description && <meta name="description" content={description} />}
      {description && <meta property="og:description" content={description} />}
      {description && <meta name="twitter:description" content={description} />}
      {iso && <meta property="og:updated_time" content={iso} />}
      <script type="application/ld+json">{JSON.stringify(ld)}</script>
    </Helmet>
  );
}
