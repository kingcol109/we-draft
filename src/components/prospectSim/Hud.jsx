// src/components/prospectSim/Hud.jsx — the player card on top (always-on
// Draft Stock, his season stats and trend), the phone's sticky game bar, and the
// season calendar strip.
import { useEffect, useRef } from "react";
import { GOLD, LINE, MUTED, SOFT, BEBAS, BODY, H, label, GOOD, BAD, NAV, GAME_BAR, Logo, Tag, useMobile } from "./ui";
import { STORYLINES, POSITIONS, projection, ovrOf } from "../../utils/prospectSim/core";
import { shortDate, nextEvent } from "../../utils/prospectSim/calendar";
import { weeksOf } from "../../utils/prospectSim/game";
import { boardSpot } from "../../utils/prospectSim/draft";
import { statBits, trendOf } from "../../utils/prospectSim/stats";

// We-Draft.com's colors: the site blue and gold.
export const WD_BLUE = "#0055a5";
export const WD_NAVY = "#00305c";
export const WD_GOLD = "#f6a21d";

const lastDelta = (game) => game.stock.history[game.stock.history.length - 1]?.delta || 0;
function Delta({ d, size = 18 }) {
  if (!d) return null;
  return <span style={{ color: d > 0 ? GOOD : BAD, marginLeft: 6, fontFamily: BEBAS, fontSize: size }}>{d > 0 ? "▲" : "▼"}{Math.abs(d)}</span>;
}

const ftIn = (h) => (h ? `${Math.floor(h / 12)}'${h % 12}"` : "");

// The stage: the player on the left (school colors, logo, size, story,
// last season's stats, his trend), his Draft Stock on the right (We-Draft.com's
// 2027 Big Board). Stacked on a phone.
export function Hud({ game, school, board }) {
  const m = useMobile();
  const c1 = school?.Color1 || "#1b3156";
  const c2 = school?.Color2 || "#0b1426";
  const logo = school?.LogoDark || school?.Logo1 || "";
  const p = game.player;
  const ovr = ovrOf(game);
  const chips = (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: m ? 0 : 8, flexWrap: "wrap" }}>
      <Chip>{p.pos}</Chip>
      {p.height && <Chip>{ftIn(p.height)} · {p.weight} LBS</Chip>}
      {game.comp && <Chip><span style={{ color: GOLD }}>NFL COMP</span> {game.comp.name.toUpperCase()}</Chip>}
      <Tag color={GOLD}>{STORYLINES[game.storyline].label.toUpperCase()}</Tag>
    </div>
  );
  return (
    <div style={{ display: "grid", gridTemplateColumns: m ? "minmax(0,1fr)" : "minmax(0,1fr) minmax(0,460px)", borderRadius: m ? 18 : 22, overflow: "hidden", border: "1px solid rgba(255,255,255,.1)", boxShadow: "0 18px 44px rgba(0,0,0,.45)", background: "#0b1426" }}>
      {/* The player */}
      <div style={{ position: "relative", overflow: "hidden", minWidth: 0, display: "flex", flexDirection: "column", background: `linear-gradient(125deg, ${c1} 0%, ${c1}d9 28%, #101b31 78%)` }}>
        {/* school stripe + logo watermark */}
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 6, background: c2, opacity: 0.9 }} />
        {logo && <img src={logo} alt="" aria-hidden style={{ position: "absolute", right: m ? -30 : -20, top: "50%", transform: "translateY(-50%)", width: m ? 190 : 280, height: m ? 190 : 280, objectFit: "contain", opacity: 0.1, pointerEvents: "none" }} />}
        <div style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(115deg, rgba(255,255,255,.025) 0 2px, transparent 2px 14px)", pointerEvents: "none" }} />
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: m ? 12 : 18, padding: m ? "12px 14px 10px 18px" : "14px 22px 10px 28px", flex: 1 }}>
          <div style={{ width: m ? 56 : 74, height: m ? 56 : 74, flexShrink: 0, borderRadius: m ? 14 : 18, background: "rgba(0,0,0,.32)", display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(255,255,255,.16)", boxShadow: "inset 0 0 24px rgba(0,0,0,.25)" }}>
            {logo ? <Logo src={logo} size={m ? 40 : 54} /> : <span style={{ ...H, fontSize: m ? 24 : 34 }}>{p.pos}</span>}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...label, fontSize: m ? 10 : 11, color: "rgba(255,255,255,.75)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m ? p.school.toUpperCase() : `${POSITIONS[p.pos].label.toUpperCase()} · ${p.school.toUpperCase()}`}</div>
            <div style={{ ...H, fontSize: m ? 30 : 44, lineHeight: 0.95, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textShadow: "0 3px 14px rgba(0,0,0,.35)" }}>
              {p.first} {p.last}
            </div>
            {!m && chips}
          </div>
          <div style={{ flexShrink: 0, textAlign: "center" }}>
            <div style={{ width: m ? 52 : 62, height: m ? 52 : 62, borderRadius: 999, border: `3px solid ${GOLD}`, background: "rgba(0,0,0,.35)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: BEBAS, fontSize: m ? 26 : 32, color: "#fff", lineHeight: 1 }}>{ovr}</div>
            <div style={{ ...label, fontSize: 9, marginTop: 4, color: "rgba(255,255,255,.75)" }}>OVR</div>
          </div>
        </div>
        {m && <div style={{ position: "relative", padding: "0 14px 12px 18px" }}>{chips}</div>}
        <StatStrip game={game} />
      </div>
      {/* His stock */}
      <StockCard game={game} board={board} />
    </div>
  );
}
// Last season's numbers and where his stock is heading.
function StatStrip({ game }) {
  const m = useMobile();
  const bits = statBits(game).slice(0, m ? 3 : 4);
  const t = trendOf(game);
  const col = t.dir === "up" ? GOOD : t.dir === "down" ? BAD : "rgba(255,255,255,.6)";
  return (
    <div style={{ position: "relative", display: "flex", alignItems: "center", gap: m ? 10 : 16, padding: m ? "7px 14px 8px 18px" : "7px 22px 8px 28px", background: "rgba(0,0,0,.22)", minWidth: 0 }}>
      <div style={{ ...label, fontSize: 9, color: "rgba(255,255,255,.6)", lineHeight: 1.1, flexShrink: 0 }}>2026<br />SEASON</div>
      <div style={{ display: "flex", gap: m ? 10 : 16, minWidth: 0, overflow: "hidden" }}>
        {bits.map((b) => (
          <div key={b.k} style={{ flexShrink: 0 }}>
            <div style={{ fontFamily: BEBAS, fontSize: m ? 19 : 22, lineHeight: 1 }}>{b.value}</div>
            <div style={{ ...label, fontSize: 8.5, color: "rgba(255,255,255,.6)" }}>{b.label}</div>
          </div>
        ))}
      </div>
      <div style={{ marginLeft: "auto", textAlign: "right", flexShrink: 0 }}>
        <div style={{ ...label, fontSize: 8.5, color: "rgba(255,255,255,.6)" }}>TREND</div>
        <div style={{ fontFamily: BEBAS, fontSize: m ? 17 : 19, lineHeight: 1.05, color: col, whiteSpace: "nowrap" }}>{trendShort(t)}</div>
      </div>
    </div>
  );
}
export const trendShort = (t) => (t.dir === "flat" || !t.streak ? "STEADY" : `${t.dir === "up" ? "▲" : "▼"} ${Math.abs(t.moved)}${t.streak > 1 ? ` · ${t.streak} WKS` : ""}`);
function Chip({ children }) {
  return <span style={{ fontFamily: BEBAS, fontSize: 15, letterSpacing: "0.05em", lineHeight: 1, padding: "5px 9px 4px", borderRadius: 8, background: "rgba(0,0,0,.35)", border: "1px solid rgba(255,255,255,.16)", color: "#fff", whiteSpace: "nowrap" }}>{children}</span>;
}

// His rank since he declared, as a line (up = better).
export function StockLine({ game, height = 46 }) {
  const pts = [game.stock.start, ...game.stock.history.map((h) => h.rank)].slice(-14);
  if (pts.length < 2) return <div style={{ height, display: "flex", alignItems: "center", color: "rgba(255,255,255,.55)", fontSize: 12, fontWeight: 700 }}>Debuted at No. {game.stock.start}. The line starts moving with his first big week.</div>;
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const span = Math.max(hi - lo, 6);
  const W = 300;
  const y = (r) => 4 + ((r - lo) / span) * (height - 8);
  const x = (i) => (i / (pts.length - 1)) * W;
  const d = pts.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(r).toFixed(1)}`).join(" ");
  const up = pts[pts.length - 1] <= pts[0];
  const col = up ? GOOD : BAD;
  return (
    <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ width: "100%", height, display: "block", overflow: "visible" }} aria-label={`Board rank from ${pts[0]} to ${pts[pts.length - 1]}`}>
      <path d={`${d} L${W},${height} L0,${height} Z`} fill={col} opacity="0.12" />
      <path d={d} fill="none" stroke={col} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1])} r="4" fill={col} />
    </svg>
  );
}

// Draft Stock, We-Draft.com style: his spot on the real 2027 Big Board —
// overall and position rank among the site's real rankings, the real
// players either side of him, the round it projects to, and the trend.
export function StockCard({ game, board }) {
  const m = useMobile();
  const pr = projection(game.stock.rank);
  const spot = boardSpot(game, board) || { overall: game.stock.rank, pos: POSITIONS[game.player.pos].sim, posRank: null };
  const d = lastDelta(game);
  const since = game.stock.start - game.stock.rank;
  const sinceText = since ? `${since > 0 ? "+" : ""}${since} since declaring` : "Even since declaring";
  return (
    <div style={{ position: "relative", minWidth: 0, display: "flex", flexDirection: "column", background: `linear-gradient(150deg, ${WD_BLUE} 0%, ${WD_NAVY} 85%)`, borderLeft: m ? "none" : `3px solid ${WD_GOLD}`, borderTop: m ? `3px solid ${WD_GOLD}` : "none" }}>
      <img src="/wd-icon.png" alt="" aria-hidden style={{ position: "absolute", right: -26, bottom: -26, width: 170, height: 170, opacity: 0.06, pointerEvents: "none" }} />
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: m ? "7px 14px" : "7px 18px", background: "rgba(0,0,0,.2)", borderBottom: "1px solid rgba(255,255,255,.1)" }}>
        <img src="/wd-icon.png" alt="" width={20} height={20} style={{ borderRadius: 4 }} />
        <span style={{ fontFamily: BEBAS, fontSize: m ? 15 : 16, letterSpacing: "0.06em", color: "#fff", whiteSpace: "nowrap" }}>2027 BIG BOARD</span>
        <span style={{ marginLeft: "auto", fontFamily: BEBAS, fontSize: m ? 14 : 15, letterSpacing: "0.06em", color: WD_GOLD, whiteSpace: "nowrap" }}>DRAFT STOCK</span>
      </div>
      <div style={{ position: "relative", padding: m ? "10px 14px 12px" : "10px 18px 10px", display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: m ? 12 : 16 }}>
          <div>
            <div style={{ ...label, fontSize: 9, color: "rgba(255,255,255,.7)" }}>OVERALL</div>
            <div style={{ fontFamily: BEBAS, fontSize: m ? 52 : 58, lineHeight: 0.85, color: "#fff" }}>#{spot.overall}</div>
          </div>
          {spot.posRank && (
            <div>
              <div style={{ ...label, fontSize: 9, color: "rgba(255,255,255,.7)" }}>POSITION</div>
              <div style={{ fontFamily: BEBAS, fontSize: m ? 30 : 36, lineHeight: 1, color: WD_NAVY, background: WD_GOLD, borderRadius: 8, padding: "3px 10px 1px", marginTop: 3 }}>{spot.pos}{spot.posRank}</div>
            </div>
          )}
          {!m && (
            <div style={{ marginLeft: "auto", textAlign: "right" }}>
              <div style={{ ...label, fontSize: 9, color: "rgba(255,255,255,.7)" }}>THIS WEEK</div>
              <div style={{ fontFamily: BEBAS, fontSize: 28, lineHeight: 1, color: d > 0 ? GOOD : d < 0 ? BAD : "rgba(255,255,255,.6)" }}>{d ? `${d > 0 ? "▲" : "▼"}${Math.abs(d)}` : "—"}</div>
              <div style={{ fontSize: 11, fontWeight: 800, color: since > 0 ? GOOD : since < 0 ? BAD : "rgba(255,255,255,.6)", marginTop: 2, whiteSpace: "nowrap" }}>{sinceText}</div>
            </div>
          )}
          {m && d !== 0 && <div style={{ fontFamily: BEBAS, fontSize: 24, lineHeight: 1, color: d > 0 ? GOOD : BAD, alignSelf: "flex-start", marginTop: 14 }}>{d > 0 ? "▲" : "▼"}{Math.abs(d)}</div>}
        </div>
        <div style={{ fontFamily: BEBAS, fontSize: m ? 21 : 21, color: WD_GOLD, lineHeight: 1.05 }}>{pr.round ? `Projected Round ${pr.round} · Picks ${pr.lo}–${pr.hi}` : "Projected Undrafted"}</div>
        {m && <div style={{ fontSize: 11, fontWeight: 800, color: since > 0 ? GOOD : since < 0 ? BAD : "rgba(255,255,255,.6)", marginBottom: -6 }}>{sinceText.toUpperCase()}</div>}
        <StockLine game={game} height={m ? 36 : 34} />
      </div>
    </div>
  );
}

// Phone: a bar stuck to the top of the screen — Draft Stock is always in
// view, his trend too, and the Desk / Phone open from here (unread badge).
export function MobileBar({ game, board, unread, onOpen }) {
  const pr = projection(game.stock.rank);
  const spot = boardSpot(game, board);
  return (
    <div style={{ position: "sticky", top: NAV, zIndex: 50, height: GAME_BAR, display: "flex", flexDirection: "column", justifyContent: "center", margin: "0 -10px", padding: "0 10px", background: "rgba(7,13,24,.94)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", borderBottom: `1px solid ${LINE}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ ...label, fontSize: 9, whiteSpace: "nowrap", display: "flex", alignItems: "baseline", gap: 6 }}>
            <span><img src="/wd-icon.png" alt="" width={11} height={11} style={{ verticalAlign: "-1px", marginRight: 4, borderRadius: 2 }} />STOCK #{spot?.overall || game.stock.rank}{spot ? ` · ${spot.pos}${spot.posRank}` : ""}<Delta d={lastDelta(game)} size={12} /></span>
            {(() => { const t = trendOf(game); return t.streak > 1 && t.dir !== "flat" ? <span style={{ color: t.dir === "up" ? GOOD : BAD }}>{t.dir === "up" ? "▲" : "▼"} {t.streak} WKS</span> : null; })()}
          </div>
          <div style={{ ...H, fontSize: 20, color: GOLD, lineHeight: 1.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pr.round ? `RD ${pr.round} · ${pr.lo}–${pr.hi}` : "UDFA PROJECTION"}</div>
        </div>
        <BarButton onClick={() => onOpen("desk")}>DESK</BarButton>
        {game.phoneOn && <BarButton onClick={() => onOpen("phone")} badge={unread}>PHONE</BarButton>}
      </div>
    </div>
  );
}
function BarButton({ children, onClick, badge }) {
  return (
    <button onClick={onClick} style={{ position: "relative", flexShrink: 0, minHeight: 40, padding: "0 11px", borderRadius: 999, border: `1px solid ${badge ? GOLD : LINE}`, background: "#0f1a31", color: "#fff", fontFamily: BEBAS, fontSize: 15, letterSpacing: "0.05em", cursor: "pointer" }}>
      {children}
      {badge > 0 && <span style={{ position: "absolute", top: -6, right: -4, minWidth: 18, height: 18, borderRadius: 99, background: BAD, color: "#fff", fontFamily: BODY, fontSize: 10, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 5px" }}>{badge}</span>}
    </button>
  );
}

// The season, week by week: past weeks checked, this week lit, events marked.
// tools: buttons on the header's right (desktop). compact: the phone's
// one-line strip under the game bar (anchored).
export function Calendar({ game, tools = null, compact = false }) {
  const m = useMobile();
  const weeks = weeksOf(game);
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current?.querySelector("[data-now]");
    if (el && ref.current) {
      const left = Math.max(0, el.offsetLeft - ref.current.offsetLeft - (m ? 16 : 80));
      if (ref.current.scrollTo) ref.current.scrollTo({ left, behavior: "smooth" });
      else ref.current.scrollLeft = left;
    }
  }, [game.wi, m]);
  const from = game.wi + (weeks[game.wi]?.event ? 1 : 0);
  const up = nextEvent(weeks, from);
  const away = up ? from + up.weeksAway - game.wi : 0;
  if (compact) {
    return (
      <div style={{ minWidth: 0 }}>
        <div ref={ref} className="ps-noscroll" style={{ display: "flex", gap: 5, overflowX: "auto" }}>
          {weeks.map((wk, i) => {
            const past = i < game.wi;
            const now = i === game.wi;
            return (
              <div key={wk.n} data-now={now ? "" : undefined} style={{ flex: "0 0 auto", borderRadius: 999, padding: "4px 10px", fontFamily: BEBAS, fontSize: 14, letterSpacing: "0.04em", whiteSpace: "nowrap", lineHeight: 1.2,
                background: now ? "rgba(246,162,29,.16)" : wk.event ? "#101d36" : "transparent", border: `1px solid ${now ? GOLD : wk.event ? "#2a4170" : LINE}`, color: now ? GOLD : wk.event ? "#fff" : MUTED, opacity: past ? 0.45 : 1 }}>
                {past ? "✓ " : ""}{wk.event ? wk.short : shortDate(wk.start).toUpperCase()}
              </div>
            );
          })}
        </div>
        {up && <div style={{ ...label, fontSize: 9, color: GOLD, marginTop: 4 }}>WEEK {Math.min(game.wi + 1, weeks.length)} OF {weeks.length} · NEXT: {up.week.title.toUpperCase()}{away ? ` · IN ${away} WK${away > 1 ? "S" : ""}` : " · THIS WEEK"}</div>}
      </div>
    );
  }
  const w = m ? 86 : 108;
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
        <div style={label}>{m ? "" : "SEASON CALENDAR · "}WEEK {Math.min(game.wi + 1, weeks.length)} OF {weeks.length}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginLeft: "auto" }}>
          {up && <div style={{ ...label, color: GOLD }}>NEXT: {up.week.title.toUpperCase()}{away ? ` · IN ${away} WK${away > 1 ? "S" : ""}` : " · THIS WEEK"}</div>}
          {tools}
        </div>
      </div>
      <div ref={ref} className={m ? "ps-noscroll" : "ps-scroll"} style={{ display: "flex", gap: m ? 6 : 8, overflowX: "auto", scrollSnapType: m ? "x proximity" : undefined, margin: m ? "0 -10px" : 0, padding: m ? "0 10px 6px" : "0 0 6px" }}>
        {weeks.map((wk, i) => {
          const past = i < game.wi;
          const now = i === game.wi;
          return (
            <div key={wk.n} data-now={now ? "" : undefined} title={[wk.title, wk.when, ...(wk.extras || []).map((x) => `${x.title} · ${x.when}`)].filter(Boolean).join("\n")} style={{
              flex: "0 0 auto", width: w, borderRadius: 12, padding: m ? "7px 8px" : "8px 10px", scrollSnapAlign: "start",
              background: now ? "linear-gradient(180deg,#2a2412,#171a22)" : wk.event ? "#101d36" : "#0b1426",
              border: `1px solid ${now ? GOLD : wk.event ? "#2a4170" : LINE}`, opacity: past ? 0.5 : 1,
            }}>
              <div style={{ ...label, fontSize: 9, color: now ? GOLD : MUTED }}>{shortDate(wk.start).toUpperCase()}</div>
              <div style={{ fontFamily: BEBAS, fontSize: wk.short.length > 6 ? (m ? 13 : 15) : (m ? 15 : 17), color: wk.event ? "#fff" : SOFT, lineHeight: 1.15, marginTop: 2, whiteSpace: "nowrap" }}>{past ? "✓ " : ""}{wk.logo && !past && <img src={wk.logo} alt="" width={14} height={14} style={{ objectFit: "contain", verticalAlign: "-2px", marginRight: 4 }} />}{wk.short}</div>
              <div style={{ fontSize: 10, fontWeight: 700, color: wk.event ? SOFT : MUTED, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {wk.event ? wk.when : wk.extras?.[0] ? wk.extras[0].short : `WK ${i + 1}`}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
