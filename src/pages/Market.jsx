// src/pages/Market.jsx
//
// /market: the Prospect Market (name subject to change; user, 2026-12-26).
// A play-money stock market on draft prospects: no cash, no prizes, a
// social-credit game. Admin-only and noindex until it opens.
//
// Today it's IPO day: every 2027 prospect lists at the price our data puts
// on him (scripts/buildMarketIpo.mjs → utils/market/ipo2027.json; zero
// Firestore reads). Built to feel like a trading floor: ticker tape, an
// index (the WD100), movers boards, sectors (positions), a full listing
// and a stock card per prospect (components/market/StockCard.jsx, the
// future Stock tab on player pages).
//
// Coming later (not built): trading, portfolios saved per user, price
// history, the Stock tab, SEO copy. No price history is invented: charts
// start at the opening bell.
import { useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useSearchParams } from "react-router-dom";
import IPO from "../utils/market/ipo2027.json";
import { money, compact, roundOf, indexOf, SECTORS, SHARES_OUT, STARTING_CASH } from "../utils/market/market";
import { gradeLabel } from "../utils/gradeScale";
import StockCard, { M } from "../components/market/StockCard";
import { useIsMobile } from "../components/MockDraftKit";

const LIST = IPO.players;
const BY_ID = new Map(LIST.map((x) => [x.i, x]));
const BY_T = new Map(LIST.map((x) => [x.t, x]));
const WATCH_KEY = "wd-market-watch";
const PAGE = 50;
const fmtDay = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");

const CSS = `
@keyframes wdTape { from { transform: translateX(0); } to { transform: translateX(-50%); } }
@keyframes wdPulse { 0%,100% { opacity: 1; } 50% { opacity: .35; } }
.wd-mkt-row:hover { background: ${M.panel2}; }
.wd-mkt-tape:hover .wd-mkt-tape-in { animation-play-state: paused; }
`;

function Tape({ onPick }) {
  const items = LIST.slice(0, 40);
  const one = items.map((x) => (
    <button key={x.i} type="button" onClick={() => onPick(x)} style={{ background: "none", border: "none", cursor: "pointer", padding: "0 18px", fontFamily: M.num, fontSize: 13, color: M.ink, whiteSpace: "nowrap" }}>
      <b>{x.t}</b> <span>{money(x.p)}</span> <span style={{ color: M.mut }}>▬ 0.00%</span>
    </button>
  ));
  return (
    <div className="wd-mkt-tape" style={{ overflow: "hidden", background: "#060b16", borderBottom: `1px solid ${M.line}`, padding: "8px 0" }}>
      <div className="wd-mkt-tape-in" style={{ display: "inline-flex", animation: "wdTape 120s linear infinite" }}>{one}{one}</div>
    </div>
  );
}

const Panel = ({ title, sub, children, right }) => (
  <section style={{ background: M.panel, border: `1px solid ${M.line}`, borderRadius: 14, padding: "14px 16px", minWidth: 0 }}>
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
      <div>
        <div style={{ fontFamily: M.head, fontSize: 13, letterSpacing: "0.1em", color: M.ink }}>{title}</div>
        {sub && <div style={{ fontSize: 12, color: M.mut, marginTop: 2 }}>{sub}</div>}
      </div>
      {right}
    </div>
    {children}
  </section>
);

// One line on a board: ticker, name, price, and a right-hand figure.
const Line = ({ x, onPick, right, rightColor }) => (
  <button type="button" className="wd-mkt-row" onClick={() => onPick(x)} style={{ display: "grid", gridTemplateColumns: "58px 1fr auto", alignItems: "center", gap: 10, width: "100%", textAlign: "left", background: "none", border: "none", borderTop: `1px solid ${M.line}`, padding: "8px 4px", cursor: "pointer", color: M.ink }}>
    <span style={{ fontFamily: M.num, fontWeight: 900, fontSize: 13 }}>{x.t}</span>
    <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13 }}>{x.F} {x.L} <span style={{ color: M.mut }}>{x.pos} · {x.s}</span></span>
    <span style={{ textAlign: "right", fontFamily: M.num, fontSize: 13 }}>
      <b>{money(x.p)}</b>
      {right != null && <span style={{ display: "block", fontSize: 11, color: rightColor || M.mut }}>{right}</span>}
    </span>
  </button>
);

const SORTS = {
  p: { label: "Price", f: (x) => -x.p },
  pick: { label: "Implied pick", f: (x) => x.pick },
  cr: { label: "Board", f: (x) => x.cr ?? 9999 },
  g: { label: "Grade", f: (x) => x.g ?? 99 },
  adp: { label: "Sim ADP", f: (x) => x.adp ?? 9999 },
  sn: { label: "Volume", f: (x) => -x.sn },
};

export default function Market() {
  const isMobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const sel = BY_T.get((params.get("t") || "").toUpperCase()) || null;
  const pick = (x) => { const n = new URLSearchParams(params); if (x) n.set("t", x.t); else n.delete("t"); setParams(n, { replace: true }); };
  const [watch, setWatch] = useState(() => { try { return JSON.parse(localStorage.getItem(WATCH_KEY) || "[]"); } catch { return []; } });
  useEffect(() => { try { localStorage.setItem(WATCH_KEY, JSON.stringify(watch)); } catch { /* private mode */ } }, [watch]);
  const toggleWatch = (i) => setWatch((w) => (w.includes(i) ? w.filter((x) => x !== i) : [...w, i]));

  const [q, setQ] = useState("");
  const [sector, setSector] = useState("ALL");
  const [sort, setSort] = useState("p");
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [q, sector, sort]);

  const stats = useMemo(() => {
    const cap = LIST.reduce((a, x) => a + x.p * SHARES_OUT, 0);
    const vol = LIST.reduce((a, x) => a + x.sn, 0);
    const active = [...LIST].sort((a, b) => b.sn - a.sn).slice(0, 8);
    // Analysts divided: fans' Draft Sim ADP far from the community board.
    const divided = LIST.filter((x) => x.adp && x.cr && x.sn >= 15)
      .map((x) => ({ x, gap: x.cr - x.adp }))
      .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 8);
    // Penny stocks worth a look: under $5, best on the community board.
    const pennies = LIST.filter((x) => x.p < 5 && x.cr).sort((a, b) => a.cr - b.cr).slice(0, 8);
    const sectors = Object.keys(SECTORS).map((k) => {
      const xs = LIST.filter((x) => x.pos === k);
      return { k, n: xs.length, cap: xs.reduce((a, x) => a + x.p * SHARES_OUT, 0), top: xs[0], r1: xs.filter((x) => x.pick <= 32).length };
    }).sort((a, b) => b.cap - a.cap);
    return { cap, vol, active, divided, pennies, sectors };
  }, []);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    let xs = LIST.filter((x) => (sector === "ALL" || x.pos === sector)
      && (!t || x.t.toLowerCase().startsWith(t) || `${x.F} ${x.L}`.toLowerCase().includes(t) || x.s.toLowerCase().includes(t)));
    const f = SORTS[sort].f;
    xs = [...xs].sort((a, b) => f(a) - f(b) || b.p - a.p);
    return xs;
  }, [q, sector, sort]);

  const idx = indexOf(LIST);
  const watched = watch.map((i) => BY_ID.get(i)).filter(Boolean);
  const pad = isMobile ? 12 : 24;
  const grid = (cols) => ({ display: "grid", gridTemplateColumns: isMobile ? "1fr" : cols, gap: 14 });

  return (
    <div style={{ background: M.bg, color: M.ink, minHeight: "100vh", fontFamily: M.font }}>
      <Helmet>
        <title>The Prospect Market | We-Draft.com</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <style>{CSS}</style>
      <Tape onPick={pick} />

      <div style={{ maxWidth: 1240, margin: "0 auto", padding: `${isMobile ? 16 : 26}px ${pad}px 80px` }}>
        {/* Masthead */}
        <div style={{ display: "flex", alignItems: isMobile ? "flex-start" : "flex-end", justifyContent: "space-between", gap: 16, flexDirection: isMobile ? "column" : "row", marginBottom: 18 }}>
          <div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 900, letterSpacing: "0.14em", color: M.gold, border: `1px solid ${M.gold}55`, borderRadius: 999, padding: "4px 10px" }}>
              <span style={{ width: 7, height: 7, borderRadius: 7, background: M.gold, animation: "wdPulse 1.6s ease-in-out infinite" }} />
              PRE-MARKET · IPO DAY
            </div>
            <h1 style={{ fontFamily: M.head, fontSize: isMobile ? 30 : 42, margin: "10px 0 4px", letterSpacing: "-0.01em" }}>The Prospect Market</h1>
            <div style={{ color: M.mut, fontSize: 14, maxWidth: 620 }}>
              Buy and sell shares in {IPO.year} draft prospects with play money. Shares settle on draft night at the price of the pick he goes at, so find the ones the market has wrong.
            </div>
          </div>
          <div style={{ fontSize: 12, color: M.mut, textAlign: isMobile ? "left" : "right", fontFamily: M.num }}>
            IPO priced {fmtDay(IPO.builtAt.slice(0, 10))}
            {IPO.sims && <div>Sim volume {fmtDay(IPO.sims.from)}–{fmtDay(IPO.sims.to)}</div>}
          </div>
        </div>

        {/* Index + portfolio */}
        <div style={{ ...grid("1.6fr 1fr"), marginBottom: 14 }}>
          <Panel title="WD100 INDEX" sub="The market's 100 biggest listings">
            <div style={{ display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap" }}>
              <span style={{ fontFamily: M.num, fontSize: isMobile ? 34 : 46, fontWeight: 900 }}>{idx.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
              <span style={{ fontFamily: M.num, fontWeight: 800, color: M.mut }}>+0.00 (0.00%)</span>
            </div>
            <div style={{ position: "relative", height: 70, margin: "10px 0 12px", borderRadius: 10, background: M.bg, border: `1px dashed ${M.line}` }}>
              <div style={{ position: "absolute", left: 0, right: 0, top: "50%", borderTop: `2px solid ${M.gold}`, opacity: 0.7 }} />
              <span style={{ position: "absolute", left: 12, bottom: 6, fontSize: 11, color: M.mut }}>Chart starts at the opening bell</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10 }}>
              {[
                ["Listings", LIST.length.toLocaleString("en-US")],
                ["Market cap", compact(stats.cap)],
                ["Pre-market volume", `${stats.vol.toLocaleString("en-US")} picks`],
                ["Top listing", `${LIST[0].t} ${money(LIST[0].p, { cents: false })}`],
              ].map(([k, v]) => (
                <div key={k} style={{ background: M.panel2, borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ fontSize: 11, color: M.mut, fontWeight: 700 }}>{k}</div>
                  <div style={{ fontFamily: M.num, fontWeight: 900, fontSize: 16, marginTop: 2 }}>{v}</div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="YOUR PORTFOLIO" sub="Play money only: no cash, no prizes. Bragging rights.">
            <div style={{ fontSize: 12, color: M.mut }}>Buying power</div>
            <div style={{ fontFamily: M.num, fontSize: 30, fontWeight: 900 }}>{money(STARTING_CASH)}</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, margin: "10px 0" }}>
              <div style={{ background: M.panel2, borderRadius: 10, padding: "8px 10px" }}><div style={{ fontSize: 11, color: M.mut }}>Holdings</div><div style={{ fontFamily: M.num, fontWeight: 900 }}>0</div></div>
              <div style={{ background: M.panel2, borderRadius: 10, padding: "8px 10px" }}><div style={{ fontSize: 11, color: M.mut }}>Return</div><div style={{ fontFamily: M.num, fontWeight: 900 }}>0.00%</div></div>
            </div>
            <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: "0.1em", color: M.gold, margin: "12px 0 4px" }}>WATCHLIST</div>
            {watched.length ? watched.map((x) => <Line key={x.i} x={x} onPick={pick} right={`≈ pick ${Math.round(x.pick)}`} />)
              : <div style={{ fontSize: 13, color: M.mut, padding: "6px 0" }}>Star a stock to follow it until the opening bell.</div>}
          </Panel>
        </div>

        {/* Boards */}
        <div style={{ ...grid("repeat(3, 1fr)"), marginBottom: 14 }}>
          <Panel title="BLUE CHIPS" sub="The highest-priced listings">
            {LIST.slice(0, 8).map((x) => <Line key={x.i} x={x} onPick={pick} right={`≈ pick ${Math.round(x.pick)}`} />)}
          </Panel>
          <Panel title="MOST ACTIVE" sub="Drafted most in Draft Sims this week">
            {stats.active.map((x) => <Line key={x.i} x={x} onPick={pick} right={`${x.sn.toLocaleString("en-US")} picks`} />)}
          </Panel>
          <Panel title="ANALYSTS DIVIDED" sub="Fans' sim ADP vs. the community board">
            {stats.divided.map(({ x, gap }) => (
              <Line key={x.i} x={x} onPick={pick} rightColor={gap > 0 ? M.up : M.down}
                right={`${gap > 0 ? "▲" : "▼"} ADP ${x.adp.toFixed(0)} · board ${x.cr}`} />
            ))}
          </Panel>
        </div>

        <div style={{ ...grid("2fr 1fr"), marginBottom: 14 }}>
          <Panel title="SECTORS" sub="Positions, by market cap">
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(3, 1fr)", gap: 8 }}>
              {stats.sectors.map((s) => (
                <button key={s.k} type="button" onClick={() => { setSector(s.k); document.getElementById("wd-mkt-list")?.scrollIntoView({ behavior: "smooth" }); }}
                  style={{ textAlign: "left", background: M.panel2, border: `1px solid ${sector === s.k ? M.gold : "transparent"}`, borderRadius: 10, padding: "10px 12px", cursor: "pointer", color: M.ink }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                    <b style={{ fontSize: 13 }}>{SECTORS[s.k]}</b>
                    <span style={{ fontFamily: M.num, fontSize: 11, color: M.mut }}>{s.k}</span>
                  </div>
                  <div style={{ fontFamily: M.num, fontWeight: 900, fontSize: 17, margin: "4px 0 2px" }}>{compact(s.cap)}</div>
                  <div style={{ fontSize: 11, color: M.mut }}>{s.n} listed · {s.r1} round-1 priced</div>
                  {s.top && <div style={{ fontSize: 11, color: M.mut, marginTop: 2 }}>Leader: <b style={{ color: M.ink, fontFamily: M.num }}>{s.top.t}</b> {money(s.top.p, { cents: false })}</div>}
                </button>
              ))}
            </div>
          </Panel>
          <Panel title="PENNY STOCKS" sub="Under $5, the best on the community board">
            {stats.pennies.map((x) => <Line key={x.i} x={x} onPick={pick} right={`board ${x.cr}`} />)}
          </Panel>
        </div>

        {/* Full listing */}
        <div id="wd-mkt-list">
          <Panel title="ALL LISTINGS" sub={`${rows.length.toLocaleString("en-US")} of ${LIST.length.toLocaleString("en-US")} stocks`}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "4px 0 10px" }}>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ticker, name or school"
                style={{ flex: "1 1 220px", background: M.bg, color: M.ink, border: `1px solid ${M.line}`, borderRadius: 8, padding: "9px 12px", fontSize: 14 }} />
              <select value={sector} onChange={(e) => setSector(e.target.value)} style={{ background: M.bg, color: M.ink, border: `1px solid ${M.line}`, borderRadius: 8, padding: "9px 10px", fontSize: 14 }}>
                <option value="ALL">All sectors</option>
                {Object.entries(SECTORS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value)} style={{ background: M.bg, color: M.ink, border: `1px solid ${M.line}`, borderRadius: 8, padding: "9px 10px", fontSize: 14 }}>
                {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>Sort: {v.label}</option>)}
              </select>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: isMobile ? 560 : 0 }}>
                <thead>
                  <tr style={{ color: M.mut, fontSize: 11, textAlign: "left", letterSpacing: "0.06em" }}>
                    {[["", null], ["SYMBOL", null], ["PROSPECT", null], ["PRICE", "p"], ["CHG", null], ["IMPLIED", "pick"], ["BOARD", "cr"], ["GRADE", "g"], ["SIM ADP", "adp"], ["VOLUME", "sn"]].map(([h, k], n) => (
                      <th key={n} onClick={k ? () => setSort(k) : undefined}
                        style={{ padding: "6px 6px", fontWeight: 800, cursor: k ? "pointer" : "default", color: k && sort === k ? M.gold : M.mut, textAlign: n >= 3 ? "right" : "left", whiteSpace: "nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, shown).map((x) => (
                    <tr key={x.i} className="wd-mkt-row" onClick={() => pick(x)} style={{ borderTop: `1px solid ${M.line}`, cursor: "pointer", background: sel?.i === x.i ? M.panel2 : undefined }}>
                      <td style={{ padding: "8px 6px", width: 22 }}>
                        <span role="button" tabIndex={0} aria-label="Watch" onClick={(e) => { e.stopPropagation(); toggleWatch(x.i); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); toggleWatch(x.i); } }}
                          style={{ color: watch.includes(x.i) ? M.gold : M.line, fontSize: 15 }}>★</span>
                      </td>
                      <td style={{ padding: "8px 6px", fontFamily: M.num, fontWeight: 900 }}>{x.t}</td>
                      <td style={{ padding: "8px 6px", whiteSpace: "nowrap" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          {x.ld || x.lg ? <img src={x.ld || x.lg} alt="" style={{ width: 20, height: 20, objectFit: "contain", display: "inline-block" }} /> : <span style={{ width: 20 }} />}
                          <span>{x.F} {x.L} <span style={{ color: M.mut }}>{x.pos} · {x.s}</span></span>
                        </span>
                      </td>
                      <td style={{ padding: "8px 6px", textAlign: "right", fontFamily: M.num, fontWeight: 900 }}>{money(x.p)}</td>
                      <td style={{ padding: "8px 6px", textAlign: "right", fontFamily: M.num, color: M.mut }}>0.00%</td>
                      <td style={{ padding: "8px 6px", textAlign: "right", fontFamily: M.num }}>{x.pick <= 262 ? `${Math.round(x.pick)} · ${roundOf(x.pick)}` : "UDFA"}</td>
                      <td style={{ padding: "8px 6px", textAlign: "right", fontFamily: M.num }}>{x.cr ?? "—"}</td>
                      <td style={{ padding: "8px 6px", textAlign: "right", whiteSpace: "nowrap" }}>{x.g ? gradeLabel(x.g) : "—"}</td>
                      <td style={{ padding: "8px 6px", textAlign: "right", fontFamily: M.num }}>{x.adp ? x.adp.toFixed(1) : "—"}</td>
                      <td style={{ padding: "8px 6px", textAlign: "right", fontFamily: M.num, color: x.sn ? M.ink : M.mut }}>{x.sn ? x.sn.toLocaleString("en-US") : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {shown < rows.length && (
              <button type="button" onClick={() => setShown((n) => n + PAGE)} style={{ display: "block", margin: "12px auto 0", background: M.panel2, color: M.ink, border: `1px solid ${M.line}`, borderRadius: 999, padding: "8px 18px", fontWeight: 800, cursor: "pointer" }}>
                Show {Math.min(PAGE, rows.length - shown)} more
              </button>
            )}
          </Panel>
        </div>

        {/* How it works */}
        <div style={{ ...grid("repeat(3, 1fr)"), marginTop: 14 }}>
          {[
            ["How IPO prices are set", "Each prospect lists at where our data says he'll be drafted: the community big board, Community Grades and where fans take him in the Draft Sim. A projected No. 1 pick lists near $500; a day-3 pick lists for under $40."],
            ["How shares settle", "On draft night, every share pays out the value of the pick he actually goes at. Buy the prospects the market has too low, sell the ones it has too high."],
            ["What's at stake", "Play money and bragging rights only. There's no cash to win and nothing to buy. Every portfolio starts with $100,000."],
          ].map(([h, b]) => (
            <Panel key={h} title={h.toUpperCase()}><div style={{ fontSize: 13, color: M.mut, lineHeight: 1.55 }}>{b}</div></Panel>
          ))}
        </div>
        <div style={{ marginTop: 18, fontSize: 12, color: M.mut, textAlign: "center" }}>
          Prices from We-Draft.com community data · <Link to="/draftsim" style={{ color: M.blue }}>Draft Sim</Link> · <Link to="/community" style={{ color: M.blue }}>Community board</Link>
        </div>
      </div>

      {/* Stock detail: side drawer on desktop, bottom sheet on phones */}
      {sel && (
        <>
          <div onClick={() => pick(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 100000 }} />
          <div style={isMobile
            ? { position: "fixed", left: 0, right: 0, bottom: 0, maxHeight: "88vh", overflowY: "auto", zIndex: 100001, padding: 8 }
            : { position: "fixed", top: 0, right: 0, bottom: 0, width: 420, overflowY: "auto", zIndex: 100001, padding: 16, background: M.bg, borderLeft: `1px solid ${M.line}` }}>
            <StockCard x={sel} watched={watch.includes(sel.i)} onWatch={toggleWatch} onClose={() => pick(null)} />
          </div>
        </>
      )}
    </div>
  );
}
