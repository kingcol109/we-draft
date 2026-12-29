// src/components/prospectSim/Profile.jsx — the Profile tab (Prospect Sim,
// user 2026-12-19): his draft profile the way it would read on
// We-Draft.com — the round grade badge, his board spot, measurables and
// testing, last season, ratings (shown only here), strengths and
// weaknesses, his stock line and one user's evaluation. Everything stacks
// one item per row (the rail is narrow).
import { GOLD, LINE, MUTED, SOFT, BEBAS, label, GOOD, BAD, Avatar, Logo } from "./ui";
import { POSITIONS } from "../../utils/prospectSim/core";
import { COMBINE_TESTS } from "../../utils/prospectSim/drills";
import { boardSpot } from "../../utils/prospectSim/draft";
import { heightText, inchesText } from "../../utils/prospectSim/measurables";
import { profileOf } from "../../utils/prospectSim/profile";
import { trendText } from "../../utils/prospectSim/stats";
import { gradeLook } from "../../utils/gradeScale";
import { StockLine } from "./Hud";

const SHORT = { forty: "40", vertical: "VERT", broad: "BROAD", bench: "BENCH", cone: "3-CONE", shuttle: "SHUTTLE" };

export function GradeBadge({ grade, size = 54 }) {
  if (!grade) return null;
  const look = gradeLook(grade);
  return (
    <div title={grade} style={{ width: size, height: size, borderRadius: 999, background: look.bg, border: `3px solid ${look.border}`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "#fff", flexShrink: 0, boxShadow: "0 4px 14px rgba(0,0,0,.35)" }}>
      <span style={{ fontFamily: BEBAS, fontSize: size * 0.4, lineHeight: 1 }}>{look.short}</span>
      {look.qualifier && <span style={{ fontSize: size * 0.14, fontWeight: 900, letterSpacing: "0.05em", lineHeight: 1 }}>{look.qualifier}</span>}
    </div>
  );
}
function Section({ title, children, right }) {
  return (
    <div style={{ padding: "12px 0", borderTop: `1px solid ${LINE}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
        <div style={{ ...label, color: GOLD }}>{title}</div>
        {right && <div style={{ ...label, fontSize: 9 }}>{right}</div>}
      </div>
      {children}
    </div>
  );
}
function Cells({ items, cols = 4 }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`, gap: 6 }}>
      {items.map(([k, v, c]) => (
        <div key={k} style={{ background: "rgba(255,255,255,.04)", border: `1px solid ${LINE}`, borderRadius: 10, padding: "6px 8px", minWidth: 0 }}>
          <div style={{ ...label, fontSize: 8.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{k}</div>
          <div style={{ fontFamily: BEBAS, fontSize: 21, lineHeight: 1.05, color: c || "#fff", whiteSpace: "nowrap" }}>{v}</div>
        </div>
      ))}
    </div>
  );
}
// A rating: the bar to 99, a tick at an NFL starter's mean.
function RatingBar({ r }) {
  const pct = (v) => `${Math.max(0, Math.min(100, ((v - 40) / 59) * 100))}%`;
  const col = r.vs >= 4 ? GOOD : r.vs <= -4 ? BAD : GOLD;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 34px", gap: 8, alignItems: "center", padding: "3px 0" }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: SOFT, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.label}</div>
        <div style={{ position: "relative", height: 6, borderRadius: 3, background: "rgba(255,255,255,.08)", marginTop: 3 }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: pct(r.v), borderRadius: 3, background: col }} />
          <div title="NFL starter" style={{ position: "absolute", left: pct(r.v - r.vs), top: -3, bottom: -3, width: 2, background: "rgba(255,255,255,.7)" }} />
        </div>
      </div>
      <div style={{ fontFamily: BEBAS, fontSize: 20, textAlign: "right", color: "#fff" }}>{r.v}</div>
    </div>
  );
}

export function ProfileTab({ game, school, board }) {
  const p = game.player;
  const pf = profileOf(game);
  const spot = boardSpot(game, board);
  const c1 = school?.Color1 || "#1b3156";
  const logo = school?.LogoDark || school?.Logo1 || "";
  const combine = game.results?.combine || {};
  const tested = COMBINE_TESTS.filter((t) => combine[t.id]);
  const ev = pf.eval;
  return (
    <div>
      {/* The header: who he is and the grade. */}
      <div style={{ position: "relative", overflow: "hidden", borderRadius: 14, padding: "12px 14px", background: `linear-gradient(125deg, ${c1} 0%, #101b31 85%)`, border: "1px solid rgba(255,255,255,.1)", marginBottom: 12 }}>
        {logo && <img src={logo} alt="" aria-hidden style={{ position: "absolute", right: -14, top: -10, width: 110, height: 110, objectFit: "contain", opacity: 0.12 }} />}
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 12 }}>
          {logo && <Logo src={logo} size={38} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...label, fontSize: 9, color: "rgba(255,255,255,.75)" }}>{POSITIONS[p.pos].label.toUpperCase()} · {p.school.toUpperCase()}</div>
            <div style={{ fontFamily: BEBAS, fontSize: 28, lineHeight: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.first} {p.last}</div>
            <div style={{ fontSize: 12, fontWeight: 800, color: GOLD, marginTop: 2 }}>{pf.grade.label}</div>
          </div>
          <GradeBadge grade={pf.grade.label} />
        </div>
      </div>
      <Cells items={[
        ["BIG BOARD", `#${spot?.overall ?? game.stock.rank}`],
        ["POSITION", spot?.posRank ? `${spot.pos}${spot.posRank}` : p.pos, GOLD],
        ["PROJECTED", pf.projection.round ? `RD ${pf.projection.round}` : "UDFA"],
        ["OVR", pf.ovr],
      ]} />
      <Section title="MEASURABLES">
        <Cells items={[["HEIGHT", heightText(p.height)], ["WEIGHT", p.weight], ["ARM", inchesText(p.arm)], ["HAND", inchesText(p.hand)]]} />
        {tested.length > 0
          ? <div style={{ marginTop: 6 }}><Cells cols={3} items={tested.map((t) => [SHORT[t.id] || t.label, combine[t.id], GOLD])} /></div>
          : <div style={{ color: MUTED, fontSize: 12, fontWeight: 700, marginTop: 8 }}>Testing numbers show up after the combine.</div>}
      </Section>
      {pf.stats.length > 0 && (
        <Section title="2026 SEASON">
          <Cells cols={Math.min(4, pf.stats.length)} items={pf.stats.slice(0, 8).map((b) => [b.label, b.value])} />
        </Section>
      )}
      <Section title="STOCK" right={trendText(game).toUpperCase()}>
        <StockLine game={game} height={40} />
      </Section>
      <Section title="STRENGTHS">
        {pf.strengths.length ? pf.strengths.map((r) => <Point key={r.k} good r={r} />) : <div style={{ color: MUTED, fontSize: 12, fontWeight: 700 }}>Nothing above an NFL starter yet.</div>}
      </Section>
      <Section title="WEAKNESSES">
        {pf.weaknesses.length ? pf.weaknesses.map((r) => <Point key={r.k} r={r} />) : <div style={{ color: MUTED, fontSize: 12, fontWeight: 700 }}>No glaring holes.</div>}
      </Section>
      <Section title="RATINGS" right="| = NFL STARTER">
        <div style={{ ...label, fontSize: 9, marginBottom: 2 }}>ATHLETIC</div>
        {pf.ratings.athletic.map((r) => <RatingBar key={r.k} r={r} />)}
        <div style={{ ...label, fontSize: 9, margin: "10px 0 2px" }}>FOOTBALL</div>
        {pf.ratings.football.map((r) => <RatingBar key={r.k} r={r} />)}
      </Section>
      <Section title="USER EVALUATION">
        <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
          <Avatar initials={ev.user.slice(0, 2).toUpperCase()} color="#24406b" size={34} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontWeight: 900, fontSize: 13 }}>@{ev.user}</span>
              <span style={{ marginLeft: "auto" }}><GradeBadge grade={ev.grade} size={30} /></span>
            </div>
            <div style={{ color: SOFT, fontSize: 13, fontWeight: 600, lineHeight: 1.45, marginTop: 4 }}>{ev.text}</div>
            <div style={{ ...label, fontSize: 9, marginTop: 6 }}>GRADE: {String(ev.grade).toUpperCase()}</div>
          </div>
        </div>
      </Section>
    </div>
  );
}
function Point({ r, good }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 13, fontWeight: 800 }}>
      <span style={{ color: good ? GOOD : BAD, fontSize: 14 }}>{good ? "▲" : "▼"}</span>
      <span style={{ flex: 1, minWidth: 0 }}>{r.label}</span>
      <span style={{ fontFamily: BEBAS, fontSize: 18 }}>{r.v}</span>
      <span style={{ color: good ? GOOD : BAD, fontSize: 11, whiteSpace: "nowrap", textAlign: "right" }}>{r.vs > 0 ? "+" : ""}{Math.round(r.vs)} VS NFL</span>
    </div>
  );
}
