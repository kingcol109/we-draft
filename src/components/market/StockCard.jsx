// src/components/market/StockCard.jsx
//
// One prospect's stock (utils/market/market.js): his ticker, price, what
// it implies (a pick and round), market cap, and the fundamentals the IPO
// price came from: community board rank, Community Grade, Draft Sim ADP and
// how often fans drafted him. Built for the market's detail panel
// (pages/Market.jsx) and, later, the Stock tab on his player page, where
// it doubles as the market's ad (user, 2026-12-26).
//
// Trading isn't open: Buy / Sell show what's coming, disabled.
import { Link } from "react-router-dom";
import { gradeLabel } from "../../utils/gradeScale";
import { money, compact, roundOf, SHARES_OUT, SECTORS } from "../../utils/market/market";

export const M = {
  bg: "#0b1220", panel: "#111a2e", panel2: "#16213a", line: "#22304d", ink: "#e8eefc", mut: "#8a9ab8",
  up: "#16c784", down: "#ea3943", gold: "#f6a21d", blue: "#3b82f6",
  num: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  font: "Arial, sans-serif", head: "'Arial Black', Arial, sans-serif",
};

const Row = ({ k, v, sub }) => (
  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, padding: "8px 0", borderTop: `1px solid ${M.line}` }}>
    <span style={{ color: M.mut, fontSize: 13 }}>{k}</span>
    <span style={{ textAlign: "right" }}>
      <span style={{ fontFamily: M.num, fontWeight: 800, color: M.ink }}>{v}</span>
      {sub && <span style={{ display: "block", fontSize: 11, color: M.mut }}>{sub}</span>}
    </span>
  </div>
);

export default function StockCard({ x, watched = false, onWatch, onClose }) {
  if (!x) return null;
  const label = x.g ? gradeLabel(x.g) : null;
  return (
    <div style={{ background: M.panel, color: M.ink, borderRadius: 16, border: `1px solid ${M.line}`, overflow: "hidden", fontFamily: M.font }}>
      <div style={{ padding: "18px 20px", background: `linear-gradient(135deg, ${M.panel2}, ${M.panel})`, borderBottom: `1px solid ${M.line}` }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
          {x.ld || x.lg ? <img src={x.ld || x.lg} alt="" style={{ width: 44, height: 44, objectFit: "contain", flexShrink: 0 }} /> : null}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontFamily: M.num, fontWeight: 900, fontSize: 20, letterSpacing: "0.04em" }}>{x.t}</span>
              <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", color: M.bg, background: M.gold, borderRadius: 4, padding: "2px 6px" }}>IPO</span>
              <span style={{ fontSize: 11, fontWeight: 800, color: M.mut, border: `1px solid ${M.line}`, borderRadius: 4, padding: "1px 6px" }}>{SECTORS[x.pos] || x.pos}</span>
            </div>
            <div style={{ fontWeight: 800, fontSize: 15, marginTop: 4 }}>{x.F} {x.L} <span style={{ color: M.mut, fontWeight: 600, fontSize: 13 }}>{x.pos} · {x.s}</span></div>
          </div>
          {onClose && <button type="button" onClick={onClose} aria-label="Close" style={{ background: "none", border: "none", color: M.mut, fontSize: 22, cursor: "pointer", lineHeight: 1 }}>×</button>}
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginTop: 14 }}>
          <span style={{ fontFamily: M.num, fontSize: 36, fontWeight: 900 }}>{money(x.p)}</span>
          <span style={{ fontFamily: M.num, fontSize: 14, fontWeight: 800, color: M.mut }}>+0.00 (0.00%)</span>
        </div>
        <div style={{ fontSize: 12, color: M.mut, marginTop: 2 }}>IPO price · the market hasn&apos;t opened yet</div>
      </div>

      <div style={{ padding: "6px 20px 16px" }}>
        <div style={{ height: 90, margin: "10px 0 6px", borderRadius: 10, background: M.bg, border: `1px dashed ${M.line}`, position: "relative", overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 0, right: 0, top: "50%", borderTop: `2px solid ${M.gold}`, opacity: 0.7 }} />
          <div style={{ position: "absolute", left: 12, bottom: 8, fontSize: 11, color: M.mut }}>Price history starts at the opening bell</div>
        </div>
        <Row k="Implied draft slot" v={x.pick <= 262 ? `Pick ${Math.round(x.pick)}` : "Undrafted"} sub={roundOf(x.pick) === "UDFA" ? "projected past the draft" : `${roundOf(x.pick).replace("R", "Round ")}`} />
        <Row k="Market cap" v={compact(x.p * SHARES_OUT)} sub={`${(SHARES_OUT / 1e6).toFixed(0)}M shares`} />
        <div style={{ marginTop: 12, fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", color: M.gold }}>FUNDAMENTALS</div>
        <Row k="Community board" v={x.cr ? `No. ${x.cr}` : "—"} sub={`${x.F}'s rank in the class`} />
        <Row k="Community Grade" v={label || "—"} sub={x.gc ? `${x.gc} evaluation${x.gc === 1 ? "" : "s"}` : "not graded yet"} />
        <Row k="Draft Sim ADP" v={x.adp ? x.adp.toFixed(1) : "—"} sub={x.sn ? `drafted ${x.sn.toLocaleString("en-US")}× in sims this week` : "not drafted enough to count"} />

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 16 }}>
          {["Buy", "Sell"].map((a) => (
            <button key={a} type="button" disabled title="Trading opens soon" style={{ padding: "11px 0", borderRadius: 10, border: "none", fontWeight: 900, fontSize: 15, cursor: "not-allowed", opacity: 0.45, color: "#fff", background: a === "Buy" ? M.up : M.down }}>{a}</button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 10, gap: 10 }}>
          {onWatch ? (
            <button type="button" onClick={() => onWatch(x.i)} style={{ background: "none", border: `1px solid ${watched ? M.gold : M.line}`, color: watched ? M.gold : M.ink, borderRadius: 999, padding: "6px 12px", fontWeight: 800, fontSize: 12, cursor: "pointer" }}>
              {watched ? "★ On your watchlist" : "☆ Add to watchlist"}
            </button>
          ) : <span />}
          {x.sl && <Link to={`/player/${x.sl}`} style={{ color: M.blue, fontWeight: 800, fontSize: 13, textDecoration: "none" }}>Scouting report ›</Link>}
        </div>
      </div>
    </div>
  );
}
