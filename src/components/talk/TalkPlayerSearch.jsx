// src/components/talk/TalkPlayerSearch.jsx
//
// /talk's "Find a player" box: every released prospect from the _search
// snapshot (one read, loaded on first focus), matched on name / school /
// position. A pick opens his page on the Talk tab (/player/{slug}?tab=talk),
// where his thread lives.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { isUnreleasedYear } from "../../utils/prospectYears";
import BoardIcon from "./BoardIcon";

const INK = "#0f172a";
const LINE = "#e6ebf2";
const MAX = 8;

let rowsCache = null;
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, "");

// Rank: full name starts with the query, then last name, then anywhere
// (name, school, position); newer classes first within a tier.
export function searchPlayers(rows, q) {
  const n = norm(q).trim();
  if (n.length < 2) return [];
  const words = n.split(/\s+/);
  const out = [];
  for (const r of rows) {
    const name = norm(`${r.F} ${r.L}`);
    const hay = `${name} ${norm(r.S)} ${norm(r.P)}`;
    if (!words.every((w) => hay.includes(w))) continue;
    const tier = name.startsWith(n) ? 0 : norm(r.L).startsWith(n) ? 1 : name.includes(n) ? 2 : 3;
    out.push([tier, -Number(r.E || 0), r]);
  }
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || `${a[2].L} ${a[2].F}`.localeCompare(`${b[2].L} ${b[2].F}`));
  return out.slice(0, MAX).map((x) => x[2]);
}

export default function TalkPlayerSearch({ cat, accent = "#b45309", isMobile = false }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState(rowsCache);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef(null);

  const load = () => {
    if (rows) return;
    getSiteSnapshot("_search").then((d) => {
      rowsCache = (d?.rows || []).filter((r) => r.i && r.sl && r.F && !isUnreleasedYear(r.E));
      setRows(rowsCache);
    }).catch(() => setRows([]));
  };
  useEffect(() => {
    const h = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const hits = useMemo(() => (rows ? searchPlayers(rows, q) : []), [rows, q]);
  useEffect(() => { setHi(0); }, [q]);

  const go = (r) => { setOpen(false); setQ(""); navigate(`/player/${r.sl}?tab=talk`); };
  const onKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, hits.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter" && hits[hi]) { e.preventDefault(); go(hits[hi]); }
    else if (e.key === "Escape") setOpen(false);
  };
  const showList = open && norm(q).trim().length >= 2;

  return (
    <div ref={box} style={{ position: "relative" }}>
      <label style={{ display: "flex", alignItems: "center", gap: 8, background: "#f8fafc", border: `1.5px solid ${open ? accent : LINE}`, borderRadius: 12,
        padding: "10px 12px", transition: "border-color .15s ease" }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" style={{ flexShrink: 0 }}>
          <circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L20 20" />
        </svg>
        <input value={q} placeholder="Find a player…" aria-label="Find a player's Talk thread"
          onFocus={() => { load(); setOpen(true); }} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown={onKey}
          style={{ border: "none", outline: "none", background: "transparent", width: "100%", minWidth: 0, fontFamily: "Arial, sans-serif", fontWeight: 700, fontSize: isMobile ? 16 : 14.5, color: INK }} />
      </label>
      {showList && (
        <div role="listbox" style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, zIndex: 30, background: "#fff", border: `1px solid ${LINE}`,
          borderRadius: 14, boxShadow: "0 14px 34px rgba(15,23,42,0.18)", overflow: "hidden" }}>
          {!rows ? (
            <div style={{ padding: 14, fontFamily: "Arial, sans-serif", fontWeight: 700, fontSize: 13, color: "#64748b" }}>Loading players…</div>
          ) : hits.length === 0 ? (
            <div style={{ padding: 14, fontFamily: "Arial, sans-serif", fontWeight: 700, fontSize: 13, color: "#64748b" }}>No player matches “{q.trim()}”.</div>
          ) : hits.map((r, i) => {
            const t = cat?.cfb?.[r.S];
            return (
              <button key={r.i} type="button" role="option" aria-selected={i === hi} onMouseEnter={() => setHi(i)} onClick={() => go(r)}
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left", border: "none", cursor: "pointer", padding: "9px 12px",
                  background: i === hi ? `${accent}12` : "#fff", borderTop: i ? `1px solid #f1f5f9` : "none", fontFamily: "inherit" }}>
                <span style={{ width: 30, height: 30, borderRadius: 9, flexShrink: 0, background: "#f8fafc", border: `1px solid ${LINE}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {t?.Logo1 ? <img src={t.Logo1} alt="" style={{ width: "76%", height: "76%", objectFit: "contain" }} /> : <BoardIcon name="players" size={15} style={{ color: accent }} />}
                </span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: "block", fontWeight: 900, fontSize: 13.5, color: INK, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.F} {r.L}</span>
                  <span style={{ display: "block", fontFamily: "Arial, sans-serif", fontWeight: 700, fontSize: 11.5, color: "#64748b", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {[r.P, r.S, r.E && `${String(r.E).slice(0, 4)} Class`].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span style={{ fontWeight: 900, fontSize: 11, color: accent, letterSpacing: "0.04em", flexShrink: 0 }}>TALK →</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
