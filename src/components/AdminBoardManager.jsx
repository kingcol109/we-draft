// src/components/AdminBoardManager.jsx
//
// Admin → Players → Offseason Manager → Board Manager. Send players from one
// draft class to another in bulk (2027 → 2028 now), when the admin is ready —
// nothing moves until "Move N →" is clicked.
//
// Suggested (highlighted gold): players in the source class who are in this
// cycle's Transfer Portal — on We-Draft (InPortal, or entered/withdrew this
// PortalCycle) or matched in CFBD's portal (transferPortal/{season}.matches) —
// and still have eligibility for the target class (lastClassFor) and aren't
// locked (Declared). They're assumed to be coming back to school.
// Staged: anyone else the admin ticks to include — saved to
// offseason/boardManager.staged so a week of picks survives reloads.
// Move: every suggested + staged player through classChange() (Eligible,
// ClassHistory — "transfer" for portal players, "returning" otherwise —
// Declared cleared, slug deferred to Feb 1), batched; moved ids leave staged.
// Visible: the player's Live switch (hidden players keep their page off the
// site's lists), saved on click.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { collection, deleteField, doc, documentId, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import { averageGradesFor } from "../utils/communityGrades";
import { gradeLabel } from "../utils/gradeScale";
import { activePortalSeason, classTag, currentDraftClass, lastClassFor } from "../utils/eligibility";
import { classChange } from "./AdminEligibility";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const GREEN = "#2e7d32";
const RED = "#c0392b";
const PAGE = 150;
const STAGE_REF = () => doc(db, "offseason", "boardManager");
const btn = (on, color = BLUE) => ({
  padding: "6px 12px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.05em",
  border: `2px solid ${color}`, borderRadius: "8px", cursor: "pointer", background: on ? color : "#fff", color: on ? "#fff" : color, whiteSpace: "nowrap",
});
const small = (color = BLUE, on = false) => ({ ...btn(on, color), padding: "3px 8px", fontSize: "11px", borderRadius: "6px" });
const isHidden = (p) => p.Live === false || p.Live === "false" || p.Live === "no";

export default function AdminBoardManager({ allPlayers, setAllPlayers }) {
  const current = currentDraftClass();
  const season = activePortalSeason();
  const [from, setFrom] = useState(current);
  const [to, setTo] = useState(String(+current + 1));
  const [cfbd, setCfbd] = useState(null); // { [playerId]: { dest, origin } }
  const [staged, setStaged] = useState(null); // { [id]: true }
  const [grades, setGrades] = useState({});
  const [view, setView] = useState("all"); // all | suggested | staged | move
  const [showLocked, setShowLocked] = useState(false);
  const [q, setQ] = useState("");
  const [pos, setPos] = useState(""); // "" = every position
  // Locked (declared) this session — kept on screen though "Show locked" is off.
  const [justLocked, setJustLocked] = useState({});
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  // The list scrolls in its own fixed-height box (controls stay put); back to
  // its top whenever the filter changes.
  const listRef = useRef(null);
  // Ticking a player moves his row up to the picks, but the view stays put:
  // before the change, note the first visible row that isn't him and where it
  // sits; after the re-render, scroll so it sits there again. (The browser's
  // own scroll anchoring is off — it would follow the ticked row to the top.)
  const anchor = useRef(null);
  const holdView = (movingId) => {
    const box = listRef.current;
    if (!box) return;
    const row = [...box.querySelectorAll("[data-row]")].find((el) => el.dataset.row !== movingId && el.offsetTop + el.offsetHeight > box.scrollTop);
    anchor.current = row ? { id: row.dataset.row, off: row.offsetTop - box.scrollTop } : null;
  };
  useEffect(() => { if (listRef.current) listRef.current.scrollTop = 0; }, [q, view, from, showLocked, pos]);

  // CFBD's portal for the open cycle: matched We-Draft ids → their entry.
  useEffect(() => {
    (async () => {
      try {
        const m = (await getDoc(doc(db, "transferPortal", String(season)))).data();
        const out = {};
        if (m?.matches?.length) {
          const byKey = new Map();
          if (m.chunks) {
            const ids = Array.from({ length: m.chunks }, (_, n) => `${season}_${n}`);
            for (let i = 0; i < ids.length; i += 10) {
              const snap = await getDocs(query(collection(db, "transferPortal"), where(documentId(), "in", ids.slice(i, i + 10))));
              snap.docs.forEach((d) => (d.data().entries || []).forEach((e) => byKey.set(e.key, e)));
            }
          }
          m.matches.forEach((x) => (x.playerIds || []).forEach((id) => {
            const e = byKey.get(x.key);
            out[id] = { dest: e?.destSchool || e?.dest || "", origin: e?.origin || "" };
          }));
        }
        setCfbd(out);
      } catch (e) { console.error("Board Manager portal load:", e); setCfbd({}); }
    })();
    getDoc(STAGE_REF()).then((s) => setStaged(s.data()?.staged || {})).catch(() => setStaged({}));
  }, [season]);

  const classes = useMemo(() => [...new Set(allPlayers.map((p) => String(p.Eligible || "")).filter((c) => Number(c) >= Number(current)))].sort(), [allPlayers, current]);
  const inClass = useMemo(() => allPlayers.filter((p) => String(p.Eligible) === String(from)), [allPlayers, from]);
  useEffect(() => { averageGradesFor(inClass.map((p) => p.id)).then(setGrades).catch(() => {}); }, [inClass.length, from]); // eslint-disable-line react-hooks/exhaustive-deps

  // Why a player is (or can't be) a mover.
  const info = (p) => {
    const last = lastClassFor(p.RecruitYear);
    const eligible = last == null || Number(to) <= last;
    const wdPortal = p.InPortal || (String(p.PortalCycle) === String(season) && !!p.PortalEnteredAt);
    const cf = cfbd?.[p.id];
    const portal = wdPortal || !!cf;
    const portalText = p.InPortal ? "In portal" : p.PortalCommittedAt && String(p.PortalCycle) === String(season) ? `Committed → ${p.School}`
      : p.PortalWithdrawnAt && String(p.PortalCycle) === String(season) ? "Withdrew from portal"
      : cf ? `CFBD portal${cf.dest ? ` → ${cf.dest}` : ""}` : "";
    return { eligible, last, portal, portalText, suggested: portal && eligible && !p.Declared };
  };

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return inClass.map((p) => ({ p, ...info(p), staged: !!staged?.[p.id] }))
      .filter((r) => showLocked || !r.p.Declared || r.staged || justLocked[r.p.id])
      .filter((r) => !pos || r.p.Position === pos)
      .filter((r) => !needle || `${r.p.First} ${r.p.Last} ${r.p.School} ${r.p.Position}`.toLowerCase().includes(needle))
      .filter((r) => view === "all" || (view === "suggested" ? r.suggested : view === "staged" ? r.staged : r.suggested || r.staged))
      .sort((a, b) => (b.suggested - a.suggested) || (b.staged - a.staged) || ((grades[a.p.id] ?? 99) - (grades[b.p.id] ?? 99)) || (a.p.Last || "").localeCompare(b.p.Last || ""));
  }, [inClass, staged, cfbd, grades, q, view, showLocked, to, pos]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const a = anchor.current;
    const box = listRef.current;
    anchor.current = null;
    if (!a || !box) return;
    const el = box.querySelector(`[data-row="${a.id}"]`);
    if (el) box.scrollTop = el.offsetTop - a.off;
  }, [rows]);

  const all = useMemo(() => inClass.map((p) => ({ p, ...info(p), staged: !!staged?.[p.id] })), [inClass, staged, cfbd, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const movers = all.filter((r) => (r.suggested || r.staged) && r.eligible);
  const positions = useMemo(() => {
    const have = new Set(inClass.map((p) => p.Position).filter(Boolean));
    return [...POS_ORDER.filter((x) => have.has(x)), ...[...have].filter((x) => !POS_ORDER.includes(x)).sort()];
  }, [inClass]);
  const counts = { suggested: all.filter((r) => r.suggested).length, staged: all.filter((r) => r.staged).length, blocked: all.filter((r) => r.staged && !r.eligible).length };

  const patchPlayers = (map) => setAllPlayers((prev) => prev.map((p) => {
    const m = map[p.id];
    if (!m) return p;
    const next = { ...p, ...m.local };
    (m.removed || []).forEach((k) => delete next[k]);
    return next;
  }));

  const toggleStage = async (p) => {
    holdView(p.id);
    const on = !staged?.[p.id];
    setStaged((s) => { const n = { ...(s || {}) }; if (on) n[p.id] = true; else delete n[p.id]; return n; });
    try { await setDoc(STAGE_REF(), { staged: { [p.id]: on ? true : deleteField() } }, { merge: true }); }
    catch (e) { setMessage(`Couldn't save the pick: ${e.message}`); }
  };

  // Declare (the Offseason Manager's lock) for the class he's in, or unlock.
  // No updatedAt, no notification — the same write as the Eligibility
  // Manager's Declare. A declared player leaves the picks (he isn't going back).
  const toggleDeclare = async (p) => {
    const on = !p.Declared;
    setBusy("decl" + p.id);
    try {
      await updateDoc(doc(db, "players", p.id), on ? { Declared: true, DeclaredAt: serverTimestamp() } : { Declared: deleteField(), DeclaredAt: deleteField() });
      patchPlayers({ [p.id]: on ? { local: { Declared: true, DeclaredAt: new Date() } } : { local: {}, removed: ["Declared", "DeclaredAt"] } });
      if (on) setJustLocked((j) => ({ ...j, [p.id]: true }));
      if (on && staged?.[p.id]) await toggleStage(p);
    } catch (e) { setMessage(`Couldn't change the lock: ${e.message}`); }
    setBusy("");
  };

  const toggleLive = async (p) => {
    const live = isHidden(p);
    setBusy("live" + p.id);
    try {
      await updateDoc(doc(db, "players", p.id), { Live: live });
      patchPlayers({ [p.id]: { local: { Live: live } } });
    } catch (e) { setMessage(`Couldn't change visibility: ${e.message}`); }
    setBusy("");
  };

  const moveAll = async () => {
    if (!movers.length) return;
    const list = movers.map((r) => `${r.p.First} ${r.p.Last}${r.suggested ? " (portal)" : ""}`);
    if (!window.confirm(`Move ${movers.length} players from ${from} to the ${to} class?\n\n${list.slice(0, 15).join("\n")}${list.length > 15 ? `\n…and ${list.length - 15} more` : ""}\n\nSlugs update Feb 1. Locks are cleared.`)) return;
    setBusy("move"); setMessage("");
    try {
      const local = {};
      for (let i = 0; i < movers.length; i += 400) {
        const b = writeBatch(db);
        movers.slice(i, i + 400).forEach((r) => {
          const ch = classChange(r.p, to, r.portal ? "transfer" : "returning");
          b.update(doc(db, "players", r.p.id), ch.fields);
          local[r.p.id] = ch;
        });
        await b.commit();
      }
      // Moved players leave the staged list.
      const done = Object.keys(local);
      await setDoc(STAGE_REF(), { staged: Object.fromEntries(done.map((id) => [id, deleteField()])) }, { merge: true });
      setStaged((s) => { const n = { ...(s || {}) }; done.forEach((id) => delete n[id]); return n; });
      patchPlayers(local);
      setMessage(`Moved ${done.length} players to the ${to} class. Slugs update Feb 1.`);
    } catch (e) { setMessage(`Move failed: ${e.message}`); }
    setBusy("");
  };

  if (!cfbd || !staged) return <div style={{ padding: 20, fontWeight: 800, color: "#7a8597" }}>Loading…</div>;

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
        <span style={{ fontSize: 12, fontWeight: 900, color: "#555" }}>FROM</span>
        {classes.map((c) => <button key={c} type="button" onClick={() => { setFrom(c); if (Number(to) <= Number(c)) setTo(String(+c + 1)); setShown(PAGE); }} style={small(GOLD, from === c)}>{c}</button>)}
        <span style={{ fontSize: 12, fontWeight: 900, color: "#555", marginLeft: 8 }}>TO</span>
        {[1, 2, 3].map((k) => String(+from + k)).map((c) => <button key={c} type="button" onClick={() => setTo(c)} style={small(BLUE, to === c)}>{c}</button>)}
        <button type="button" disabled={!movers.length || !!busy} onClick={moveAll} style={{ ...btn(true, GREEN), marginLeft: "auto", opacity: movers.length ? 1 : 0.5 }}>
          {busy === "move" ? "Moving…" : `Move ${movers.length} → ${to}`}
        </button>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
        {[[`${from} class`, inClass.length, "#1d2733"], ["Suggested (portal)", counts.suggested, GOLD], ["Picked by you", counts.staged, BLUE], ["Moving", movers.length, GREEN]]
          .map(([label, n, color]) => (
            <div key={label} style={{ border: `2px solid ${color}`, borderRadius: "10px", padding: "6px 12px", background: "#fff" }}>
              <div style={{ fontSize: "20px", fontWeight: 900, color, lineHeight: 1 }}>{n}</div>
              <div style={{ fontSize: "11px", fontWeight: 800, color: "#666", textTransform: "uppercase", letterSpacing: "0.04em" }}>{label}</div>
            </div>
          ))}
      </div>
      {counts.blocked > 0 && <div style={{ fontSize: 12, fontWeight: 800, color: RED, marginBottom: 8 }}>{counts.blocked} picked player{counts.blocked > 1 ? "s have" : " has"} no eligibility for {to} and won't move.</div>}
      {message && <div style={{ marginBottom: "12px", fontSize: "13px", fontWeight: 800, color: /failed|couldn't/i.test(message) ? RED : GREEN }}>{message}</div>}

      {/* Position by position: each chip shows how many there are moving. The Move button still moves every position's. */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center", marginBottom: "8px" }}>
        {["", ...positions].map((x) => {
          const n = x ? movers.filter((r) => r.p.Position === x).length : movers.length;
          return (
            <button key={x || "all"} type="button" onClick={() => { setPos(x); setShown(PAGE); }} style={small(GOLD, pos === x)}>
              {x || "All positions"}{n ? <span style={{ marginLeft: 5, color: pos === x ? "#fff" : GREEN }}>{n}</span> : null}
            </button>
          );
        })}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center", marginBottom: "10px" }}>
        {[["all", "All"], ["suggested", "Suggested"], ["staged", "Picked"], ["move", "Moving"]].map(([v, label]) => (
          <button key={v} type="button" onClick={() => { setView(v); setShown(PAGE); }} style={small(BLUE, view === v)}>{label}</button>
        ))}
        <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 800, color: "#555", marginLeft: 6 }}>
          <input type="checkbox" checked={showLocked} onChange={(e) => setShowLocked(e.target.checked)} /> Show locked
        </label>
        <input value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} placeholder="Search name, school, position…"
          style={{ flex: "1 1 200px", maxWidth: "300px", border: "2px solid #d6dce5", borderRadius: "8px", padding: "6px 10px", fontWeight: 700, marginLeft: "auto" }} />
        <span style={{ fontSize: 12, fontWeight: 800, color: "#888" }}>{rows.length} players</span>
      </div>

      <div ref={listRef} style={{ position: "relative", overflowAnchor: "none", border: "1px solid #e3e7ee", borderRadius: "8px", overflow: "auto", background: "#fff", height: "calc(100vh - 370px)", minHeight: "320px" }}>
        <div style={{ minWidth: "940px" }}>
          <div style={{ position: "sticky", top: 0, zIndex: 1, background: "#fff", display: "grid", gridTemplateColumns: COLS, gap: "10px", padding: "7px 12px", fontSize: "11px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.04em", borderBottom: "2px solid #e3e7ee" }}>
            <span>Move</span><span>Player</span><span>Grade</span><span>Tag</span><span>Why</span><span>Declare</span><span>Visible</span>
          </div>
          {rows.slice(0, shown).map(({ p, suggested, staged: st, eligible, last, portalText }) => {
            const ticked = suggested || st;
            return (
              <div key={p.id} data-row={p.id} style={{
                display: "grid", gridTemplateColumns: COLS, gap: "10px", alignItems: "center", padding: "6px 12px", fontSize: "13px", borderBottom: "1px solid #f0f0f0",
                background: suggested ? "#fff6e5" : st ? "#eaf2fb" : "#fff", borderLeft: `4px solid ${suggested ? GOLD : st ? BLUE : "transparent"}`,
              }}>
                <span>
                  {suggested
                    ? <span title="In the portal — moves with the group" style={{ fontSize: 16 }}>✔</span>
                    : <input type="checkbox" checked={ticked} disabled={!eligible && !st} onChange={() => toggleStage(p)} title={eligible ? "Include in the move" : `No eligibility for ${to}`} />}
                </span>
                <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  <a href={`/player/${p.Slug}`} target="_blank" rel="noopener noreferrer" style={{ color: BLUE, fontWeight: 900 }}>{p.First} {p.Last}</a>
                  <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 800, color: "#888" }}>{p.Position} · {p.School}</span>
                </span>
                <span style={{ fontSize: 11, fontWeight: 800, color: "#666" }}>{gradeLabel(grades[p.id]) || "—"}</span>
                <span style={{ fontSize: 11, fontWeight: 900, color: "#555" }}>{classTag(p.Eligible, p.RecruitYear) || "—"}</span>
                <span style={{ fontSize: 11, fontWeight: 900, color: !eligible ? RED : suggested ? "#9a5b00" : p.Declared ? GREEN : "#888" }}>
                  {!eligible ? `No eligibility for ${to}${last ? ` (last ${last})` : ""}` : [portalText, p.Declared && "Locked 🔒", st && !suggested && "Picked"].filter(Boolean).join(" · ") || "—"}
                </span>
                <span>
                  <button type="button" disabled={!!busy} onClick={() => toggleDeclare(p)} style={small(p.Declared ? "#888" : GREEN, !p.Declared)}
                    title={p.Declared ? "Unlock — he's undecided again" : `Lock him into the ${p.Eligible} draft`}>
                    {busy === "decl" + p.id ? "…" : p.Declared ? "Unlock" : `Declare ${p.Eligible}`}
                  </button>
                </span>
                <span>
                  <button type="button" disabled={!!busy} onClick={() => toggleLive(p)} style={small(isHidden(p) ? "#888" : GREEN, !isHidden(p))}>
                    {busy === "live" + p.id ? "…" : isHidden(p) ? "Hidden" : "Visible"}
                  </button>
                </span>
              </div>
            );
          })}
          {rows.length === 0 && <div style={{ padding: "20px", textAlign: "center", color: "#999", fontWeight: 700 }}>No players match.</div>}
        </div>
      </div>
      {rows.length > shown && <button type="button" onClick={() => setShown((s) => s + PAGE)} style={{ ...btn(false), marginTop: "10px" }}>Show more ({rows.length - shown} left)</button>}
      <div style={{ fontSize: "11px", fontWeight: 700, color: "#999", marginTop: "8px" }}>
        Gold = in this cycle's Transfer Portal with eligibility left — assumed coming back, moves with the group. Tick anyone else to include them; picks are saved until you move.
        Moves go through the same class change as the Eligibility Manager (ClassHistory, lock cleared, slug updates Feb 1).
      </div>
    </div>
  );
}

const POS_ORDER = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB", "K", "P", "LS"];
const COLS = "44px minmax(240px, 2fr) 90px 50px minmax(170px, 1.3fr) 110px 84px";
