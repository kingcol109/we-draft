// src/components/AdminDynasty.jsx
//
// Admin → Content → WX → Dynasty: hand-rank the dynasty rookie rankings
// (user, 2026-12-31). Two lists: 2027 (/dynasty/2027), and Devy — 2028,
// 2029 and 2030 together (/devy), which the three classes' own pages follow.
// Each list and format (Superflex, 1QB) starts from the formula (utils/dynasty/rankings.js); drag a player,
// type a rank or use the arrows. Save writes config/dynastyRanks
// (utils/dynasty/data.js) and the page follows it from then on. A player
// graded after that slots in where the formula has him, marked New here
// until the next Save.
import { useEffect, useMemo, useState } from "react";
import { DEVY, DEVY_YEARS, DYNASTY_RANK_POSITIONS, FORMATS, STAT_COLS, matchPositions, moveId, rankingsOf, statText } from "../utils/dynasty/rankings";
import { loadDynastyList, loadHandOrders, saveHandOrders } from "../utils/dynasty/data";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const RED = "#c0392b";
const INK = "#0b1a2e";
const MUTED = "#5b6b84";
const card = { background: "#fff", border: "1px solid #e3e8ef", borderRadius: 12, overflow: "hidden" };
const btn = (color, filled = false) => ({
  border: `2px solid ${color}`, background: filled ? color : "#fff", color: filled ? "#fff" : color,
  borderRadius: 6, padding: "6px 11px", fontSize: 12, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap",
});

const LISTS = [{ key: "2027", label: "2027", path: "/dynasty/2027" }, { key: DEVY, label: "Devy (2028–2030)", path: "/devy" }];

export default function AdminDynasty() {
  const [year, setYear] = useState(LISTS[0].key); // the list: 2027 or devy
  const [cls, setCls] = useState(""); // devy: one class only
  const [format, setFormat] = useState("sf");
  const [pos, setPos] = useState("");
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [drafts, setDrafts] = useState({}); // { [format]: [ids], or null = back to the formula } — unsaved changes
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [drag, setDrag] = useState("");
  const [over, setOver] = useState("");

  useEffect(() => {
    let live = true;
    setData(null); setFailed(false); setCls(""); setDrafts({}); setMsg("");
    // The saved orders fresh, and never guessed at: a failed read must not
    // look like "no order yet" and get saved over.
    Promise.all([loadDynastyList(year), loadHandOrders(year)])
      .then(([d, hand]) => live && setData({ ...d, hand }))
      .catch((e) => { console.error("Dynasty admin load error:", e); if (live) setFailed(true); });
    return () => { live = false; };
  }, [year]);

  const dirty = Object.keys(drafts).length > 0;
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const orderOf = (f) => (f in drafts ? drafts[f] : data?.hand[f]) || null;
  const listOf = (f, order) => rankingsOf(data, f, order);
  const order = orderOf(format);
  const { ranked, unranked } = useMemo(() => (data ? listOf(format, order) : { ranked: [], unranked: [] }), [data, format, order]); // eslint-disable-line react-hooks/exhaustive-deps
  const formulaRank = useMemo(() => new Map(data ? listOf(format, null).ranked.map((p) => [p.id, p.rank]) : []), [data, format]); // eslint-disable-line react-hooks/exhaustive-deps

  const ids = ranked.map((p) => p.id);
  const draft = (next) => { setDrafts((d) => ({ ...d, [format]: next })); setMsg(""); };
  const moveTo = (id, rank) => { const next = moveId(ids, id, rank - 1); if (next !== ids) draft(next); };
  const shown = ranked.filter((p) => (!pos || p.pos === pos) && (!cls || p.year === cls));
  const rest = unranked.filter((p) => (!pos || p.pos === pos) && (!cls || p.year === cls));
  const other = FORMATS.find((f) => f.key !== format);
  const label = FORMATS.find((f) => f.key === format).label;

  const matchOther = () => {
    const from = listOf(other.key, orderOf(other.key)).ranked.map((p) => p.id);
    const posOf = Object.fromEntries(data.players.map((p) => [p.id, p.pos]));
    draft(matchPositions(ids, from, (id) => posOf[id]));
  };
  async function save() {
    setBusy(true); setMsg("");
    try {
      await saveHandOrders(year, drafts);
      setData((d) => ({ ...d, hand: { ...d.hand, ...drafts } }));
      setDrafts({});
      setMsg("Saved. The page has the new order.");
    } catch (e) {
      console.error("Dynasty ranks save error:", e);
      setMsg(`Couldn't save: ${e.message}`);
    } finally { setBusy(false); }
  }

  return (
    <div style={{ display: "grid", gap: 14, fontFamily: "Arial, sans-serif", color: INK }}>
      <div style={{ ...card, padding: "12px 14px", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", position: "sticky", top: "var(--wd-nav-offset, 66px)", zIndex: 5 }}>
        <b style={{ fontSize: 15, marginRight: 4 }}>Dynasty Rankings</b>
        {LISTS.map(({ key: y, label: name }) => <button key={y} type="button" disabled={busy} onClick={() => { if (y !== year && (!dirty || window.confirm("Discard unsaved changes?"))) setYear(y); }} style={btn(BLUE, y === year)}>{name}</button>)}
        <span style={{ width: 8 }} />
        {FORMATS.map((f) => <button key={f.key} type="button" aria-pressed={f.key === format} onClick={() => setFormat(f.key)} style={btn(INK, f.key === format)}>{f.label}{f.key in drafts ? " •" : ""}</button>)}
        <a href={`${LISTS.find((l) => l.key === year).path}${format === "1qb" ? "?format=1qb" : ""}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, fontWeight: 800, color: BLUE, marginLeft: 4 }}>View page ↗</a>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
          {msg && <span role="status" style={{ fontSize: 12, fontWeight: 800, color: msg.startsWith("Couldn't") ? RED : "#15803d" }}>{msg}</span>}
          <button type="button" onClick={save} disabled={busy || !dirty} style={{ ...btn(GOLD, true), color: INK, opacity: busy || !dirty ? 0.5 : 1 }}>{busy ? "Saving…" : dirty ? "Save changes" : "Saved"}</button>
        </span>
      </div>

      {failed ? <div style={{ padding: 20, color: RED, fontWeight: 800 }}>The rankings didn't load. Refresh to try again.</div>
        : !data ? <div style={{ padding: 20, color: MUTED, fontWeight: 800 }}>Loading…</div> : (
          <>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {["", ...DYNASTY_RANK_POSITIONS].map((p) => <button key={p || "all"} type="button" aria-pressed={pos === p} onClick={() => setPos(p)} style={btn(BLUE, pos === p)}>{p || "All"}</button>)}
              {year === DEVY && <span style={{ display: "flex", gap: 6, marginLeft: 10 }}>{["", ...DEVY_YEARS].map((y) => <button key={y || "all"} type="button" aria-pressed={cls === y} onClick={() => setCls(y)} style={btn(INK, cls === y)}>{y || "Every class"}</button>)}</span>}
              <span style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button type="button" onClick={matchOther} title={`Keeps each position's spots in ${label}, filled in the order you have them in ${other.label}`} style={btn(MUTED)}>Copy each position's order from {other.label}</button>
                <button type="button" disabled={!order} onClick={() => { if (window.confirm(`Put ${year === DEVY ? "Devy" : year} ${label} back to the formula's order? It goes live when you save.`)) draft(null); }} style={{ ...btn(RED), opacity: order ? 1 : 0.4 }}>Reset to formula</button>
              </span>
            </div>
            <div style={card}>
              <div style={{ padding: "10px 14px", background: BLUE, color: "#fff", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "baseline" }}>
                <b style={{ fontSize: 14 }}>{year === DEVY ? "Devy" : year} {label}</b>
                <span style={{ fontSize: 12, fontWeight: 700 }}>{order ? "Your order" : "Formula order"} · drag, type a rank or use the arrows{year === DEVY ? " · ranks are out of all three classes" : ""}</span>
              </div>
              {shown.map((p, i) => (
                <Row key={p.id} p={p} showYear={year === DEVY} formula={formulaRank.get(p.id)} over={over === p.id && drag !== p.id} dragging={drag === p.id}
                  onRank={(n) => moveTo(p.id, n)}
                  onUp={i > 0 ? () => moveTo(p.id, shown[i - 1].rank) : null} onDown={i < shown.length - 1 ? () => moveTo(p.id, shown[i + 1].rank) : null}
                  onUnrank={formulaRank.has(p.id) ? null : () => draft(ids.filter((id) => id !== p.id))}
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", p.id); setDrag(p.id); }}
                  onDragEnd={() => { setDrag(""); setOver(""); }}
                  onDragOver={(e) => { if (drag) { e.preventDefault(); if (over !== p.id) setOver(p.id); } }}
                  onDrop={(e) => { e.preventDefault(); if (drag) moveTo(drag, p.rank); setDrag(""); setOver(""); }} />
              ))}
              {!shown.length && <div style={{ padding: 14, color: MUTED, fontSize: 13 }}>Nobody ranked.</div>}
            </div>
            {rest.length > 0 && (
              <div style={card}>
                <div style={{ padding: "10px 14px", background: "#f4f7fb", fontSize: 13 }}><b>Not ranked</b> · no community grade yet. Rank one yourself and he joins the bottom of the list.</div>
                {rest.map((p) => (
                  <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", borderTop: "1px solid #eef1f5" }}>
                    <Who p={p} showYear={year === DEVY} />
                    <button type="button" onClick={() => draft([...ids, p.id])} style={btn(BLUE)}>+ Rank</button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
    </div>
  );
}

function Who({ p, showYear }) {
  return (
    <>
      {p.logo ? <img src={p.logo} alt="" draggable={false} loading="lazy" style={{ width: 28, height: 28, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 28 }} />}
      <span style={{ flex: 1, minWidth: 170 }}>
        <a href={`/player/${p.slug}`} target="_blank" rel="noopener noreferrer" draggable={false} style={{ fontWeight: 900, fontSize: 14, color: INK, textDecoration: "none" }}>{p.name}</a>
        <span style={{ fontSize: 12, fontWeight: 700, color: MUTED }}> · {p.pos}{p.posRank || ""} · {p.school}{showYear ? ` · ${p.year}` : ""}</span>
        {p.isNew && <b style={{ marginLeft: 6, fontSize: 11, color: "#9a5d00" }}>New</b>}
        {p.stats && <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{STAT_COLS[p.pos].map((c) => `${statText(c.get(p.stats))} ${c.label}`).join(" · ")}</div>}
      </span>
    </>
  );
}

function Row({ p, showYear, formula, over, dragging, onRank, onUp, onDown, onUnrank, ...dnd }) {
  const [text, setText] = useState(String(p.rank));
  useEffect(() => setText(String(p.rank)), [p.rank]);
  const commit = () => { const n = parseInt(text, 10); if (n > 0 && n !== p.rank) onRank(n); else setText(String(p.rank)); };
  const moved = formula ? formula - p.rank : 0;
  const arrow = (on) => ({ ...btn("#7a8597"), padding: "0 7px", fontSize: 10, opacity: on ? 1 : 0.3 });
  return (
    <div draggable {...dnd} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "7px 14px", borderTop: over ? `3px solid ${GOLD}` : "1px solid #eef1f5", background: dragging ? "#eef5ff" : "#fff", opacity: dragging ? 0.5 : 1 }}>
      <span aria-hidden="true" style={{ cursor: "grab", color: "#9aa4b2", fontSize: 16 }}>⠿</span>
      <input value={text} inputMode="numeric" aria-label={`${p.name} rank`} onChange={(e) => setText(e.target.value.replace(/\D/g, ""))} onFocus={(e) => e.target.select()} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        style={{ width: 46, textAlign: "center", fontWeight: 900, fontSize: 16, color: INK, padding: "5px 2px", border: "1px solid #d5dbe4", borderRadius: 6 }} />
      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <button type="button" aria-label={`Move ${p.name} up`} disabled={!onUp} onClick={onUp} style={arrow(onUp)}>▲</button>
        <button type="button" aria-label={`Move ${p.name} down`} disabled={!onDown} onClick={onDown} style={arrow(onDown)}>▼</button>
      </span>
      <Who p={p} showYear={showYear} />
      <span style={{ width: 92, textAlign: "right", fontSize: 12, fontWeight: 700, color: MUTED }}>
        {formula ? <>Formula {formula}{moved ? <b style={{ color: moved > 0 ? "#15803d" : RED }}> {moved > 0 ? "▲" : "▼"}{Math.abs(moved)}</b> : null}</> : <button type="button" onClick={onUnrank} style={btn(RED)}>Unrank</button>}
      </span>
    </div>
  );
}
