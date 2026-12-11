// src/components/terminal/GraphicsMode.jsx — We-Draft+ Graphics (creators;
// user, 2026-12-10). One place to make graphics to post:
//   Board        the Board's own share dialog (pages/Whiteboard.js
//                ShareGraphicDialog — Top 5 / Top 10 / full list, Risers,
//                Sleepers …) on their board for any class
//   Lists        a quick list builder: their own title, subtitle and color,
//                players from search or one of their saved lists, Top 5 /
//                Top 10 — drawn the Board graphics' way (whiteboardGraphic
//                list "custom"), previewed live; Save / Copy / Save to account
//   Evaluations  every player they've evaluated → the player page's Share
//                Evaluation graphic (components/PlayerEvalGraphic.jsx)
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { T, GradePill } from "./theme";
import {
  BOARD_CLASSES, BOARD_POSITIONS, BOARD_ROUNDS, boardBaseline, boardGroup, loadBoard, loadClassPlayers, roundOrder,
} from "../../utils/scoutTerminal";
import { ShareGraphicDialog } from "../../pages/Whiteboard";
import { renderGraphic, saveGraphic } from "../../utils/savedGraphics";
import { loadPhotosDoc, loadPlayerDoc, loadSchoolDoc } from "../../utils/photoDocs";
import { renderShareImage } from "../../utils/exportImages";
import { gradeDisplay } from "../boardKit";
import PlayerEvalGraphic from "../PlayerEvalGraphic";
import ShareSheet, { ShareImagePreview } from "../ShareSheet";

const SECTIONS = [["board", "Board"], ["lists", "Lists"], ["evals", "Evaluations"]];
const ACCENTS = ["#f6a21d", "#22c55e", "#ef4444", "#2dd4bf", "#a78bfa", "#60a5fa", "#f97316", "#e93d82", "#ffffff"];
const LIST_CLASSES = ["2027", "2028", "2029", "2030"];
const today = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }).toUpperCase();
const canCopyImage = () => typeof window !== "undefined" && !!window.ClipboardItem && !!navigator.clipboard?.write;
const download = (href, name) => { const a = document.createElement("a"); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
const fileSafe = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "list";

const card = { background: T.panel, borderRadius: 16, padding: 18 };
const label = { fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", color: T.faint, textTransform: "uppercase", marginBottom: 8 };
const chip = (on) => ({ border: 0, borderRadius: 999, padding: "7px 14px", fontSize: 13, fontWeight: 650, cursor: "pointer", background: on ? T.gold : "rgba(255,255,255,.06)", color: on ? "#1a1100" : T.text });

// rows / byKey: the terminal's player rows; myEvals: { key: eval };
// lists: their saved lists (users/{uid}/scoutLists).
export default function GraphicsMode({ uid, owner, rows, byKey, myEvals, lists, isMobile }) {
  const [section, setSection] = useState("board");
  return (
    <div style={{ maxWidth: 1180, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 16, flexWrap: "wrap", marginBottom: 18 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div style={{ fontFamily: T.head, fontSize: 40, lineHeight: 1, letterSpacing: "0.02em" }}>Graphics</div>
          <div style={{ color: T.dim, fontSize: 14, marginTop: 6 }}>Make graphics to post: your board, your own lists, and your evaluations.</div>
        </div>
        <div style={{ display: "flex", gap: 6, background: T.panel, borderRadius: 999, padding: 4 }}>
          {SECTIONS.map(([k, l]) => <button key={k} type="button" onClick={() => setSection(k)} style={{ ...chip(section === k), padding: "8px 18px" }}>{l}</button>)}
        </div>
      </div>
      {section === "board" && <BoardGraphics uid={uid} owner={owner} />}
      {section === "lists" && <ListGraphics uid={uid} owner={owner} rows={rows} byKey={byKey} lists={lists} isMobile={isMobile} />}
      {section === "evals" && <EvalGraphics owner={owner} byKey={byKey} myEvals={myEvals} />}
    </div>
  );
}

// ── Board ──
function BoardGraphics({ uid, owner }) {
  const [cls, setCls] = useState(BOARD_CLASSES[0]);
  const [data, setData] = useState(null); // { board, players } for cls
  const [pos, setPos] = useState(null);
  useEffect(() => {
    let live = true;
    setData(null);
    Promise.all([loadBoard(uid, cls), loadClassPlayers(cls).catch(() => [])])
      .then(([board, players]) => live && setData({ board, players }))
      .catch(() => live && setData({ board: null, players: [] }));
    return () => { live = false; };
  }, [uid, cls]);

  // What the share dialog reads, in /whiteboard's shapes (as BoardMode.jsx builds it).
  const share = useMemo(() => {
    if (!data?.board) return null;
    const { board, players } = data;
    const byKey = new Map(players.map((p) => [p.key, p]));
    Object.entries(board.prospects || {}).forEach(([k, x]) => { if (!byKey.has(k)) byKey.set(k, { key: k, first: x.First || "", last: x.Last || "", pos: x.Position || "", school: x.School || "" }); });
    const known = (id) => byKey.has(id);
    const playerById = new Map([...byKey].map(([k, p]) => [k, { id: k, First: p.first, Last: p.last, School: p.school, Position: boardGroup(p.pos) }]));
    const bigLists = Object.fromEntries(BOARD_ROUNDS.map((r) => [r, roundOrder(board, r).filter(known)]));
    const placedByPos = Object.fromEntries(BOARD_POSITIONS.map((p) => [p, BOARD_ROUNDS.reduce((n, r) => n + board.board[r][p].filter(known).length, 0)]));
    const placed = Object.values(placedByPos).reduce((a, b) => a + b, 0);
    return { playerById, bigLists, placedByPos, placed, baseline: boardBaseline(board) };
  }, [data]);

  return (
    <div style={card}>
      <div style={label}>Class</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {BOARD_CLASSES.map((c) => <button key={c} type="button" onClick={() => setCls(c)} style={chip(cls === c)}>{c}</button>)}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginTop: 18 }}>
        <div style={{ flex: 1, minWidth: 240, color: T.dim, fontSize: 14 }}>
          {!data ? "Loading your board…"
            : !share?.placed ? `Your ${cls} board is empty. Rank players in Board first, then make graphics of it here.`
            : `${share.placed} players on your ${cls} board. Top 5, Top 10 or the full list, of the whole board or one position, plus Risers, Fallers, Sleepers and more.`}
        </div>
        <button type="button" className="st-btn st-btn-gold" disabled={!share?.placed} onClick={() => setPos("ALL")} style={{ padding: "0 20px", minHeight: 42, fontSize: 14 }}>Make a board graphic</button>
      </div>
      {pos && share && (
        <ShareGraphicDialog pos={pos} onPos={setPos} onClose={() => setPos(null)}
          board={data.board.board} markers={data.board.markers} playerById={share.playerById} placedByPos={share.placedByPos}
          bigLists={share.bigLists} shortOf={{}} classYear={cls} owner={owner} uid={uid} baseline={share.baseline} />
      )}
    </div>
  );
}

// ── Lists ──
const DRAFT_KEY = (uid) => `wd-plus-listgfx-${uid}`;
const BLANK = { headline: "", sub: "", accent: ACCENTS[0], mode: "top10", classYear: LIST_CLASSES[0], ids: [] };
function ListGraphics({ uid, owner, rows, byKey, lists, isMobile }) {
  const [d, setD] = useState(() => { try { return { ...BLANK, ...JSON.parse(localStorage.getItem(DRAFT_KEY(uid)) || "{}") }; } catch { return BLANK; } });
  const set = (patch) => setD((x) => { const n = { ...x, ...patch }; try { localStorage.setItem(DRAFT_KEY(uid), JSON.stringify(n)); } catch { /* private */ } return n; });
  const max = d.mode === "top5" ? 5 : 10;
  const ids = d.ids.slice(0, max);
  const [q, setQ] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState("");
  const blob = useRef(null);

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2 || !rows) return [];
    return rows.filter((r) => `${r.first} ${r.last} ${r.school}`.toLowerCase().includes(t)).slice(0, 12);
  }, [q, rows]);

  const players = useMemo(() => ids.map((id) => {
    const r = byKey.get(id);
    return r ? { id, First: r.first, Last: r.last, School: r.school, posLabel: boardGroup(r.pos) || r.pos, pills: [] } : null;
  }).filter(Boolean), [ids, byKey]);
  const spec = useMemo(() => ({
    owner, pos: "ALL", color: d.accent, accent: d.accent, classYear: d.classYear, mode: d.mode, players, list: "custom",
    headline: (d.headline.trim() || "MY LIST").toUpperCase(), sub: d.sub.trim().toUpperCase(), date: today(),
  }), [owner, d.accent, d.classYear, d.mode, players, d.headline, d.sub]);
  const specKey = JSON.stringify(spec);

  // Draw it (a beat after the last change).
  useEffect(() => {
    let live = true;
    setBusy(true);
    const t = setTimeout(() => {
      renderGraphic(spec).then((b) => { if (!live) return; blob.current = b; setUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(b); }); })
        .catch(() => live && setNote("Couldn't draw the graphic. Try again."))
        .finally(() => live && setBusy(false));
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [specKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (id) => { if (!d.ids.includes(id) && ids.length < max) set({ ids: [...ids, id] }); setQ(""); };
  const move = (i, dir) => { const n = [...ids]; const j = i + dir; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; set({ ids: n }); };
  const fromList = (id) => { const l = (lists || []).find((x) => x.id === id); if (!l) return; set({ ids: l.items.filter((k) => byKey.has(k)).slice(0, max), headline: d.headline || l.name }); };
  const ready = !busy && !!url && players.length > 0;
  const name = `we-draft-${fileSafe(d.headline || "my-list")}.png`;
  const copy = async () => {
    try { await navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob.current })]); setNote("Copied. Paste it into a post."); }
    catch { setNote("This browser can't copy images. Use Save image."); }
  };
  const keep = async () => {
    try { await saveGraphic(uid, spec, d.headline.trim() || "My list"); setSaved(specKey); setNote("Saved to your account. Find it in Profile → Boards."); }
    catch { setNote("Couldn't save it. Try again."); }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1fr) 420px", gap: 18, alignItems: "start" }}>
      <div style={{ display: "grid", gap: 14 }}>
        <div style={card}>
          <div style={label}>Title</div>
          <input value={d.headline} onChange={(e) => set({ headline: e.target.value.slice(0, 32) })} placeholder="e.g. Top WR Sleepers" style={{ width: "100%", padding: "10px 12px", fontSize: 15, boxSizing: "border-box" }} />
          <div style={{ ...label, marginTop: 14 }}>Subtitle</div>
          <input value={d.sub} onChange={(e) => set({ sub: e.target.value.slice(0, 44) })} placeholder="e.g. Guys I'm higher on than everyone" style={{ width: "100%", padding: "10px 12px", fontSize: 14, boxSizing: "border-box" }} />
          <div style={{ display: "flex", gap: 22, flexWrap: "wrap", marginTop: 14 }}>
            <div>
              <div style={label}>Color</div>
              <div style={{ display: "flex", gap: 6 }}>
                {ACCENTS.map((c) => <button key={c} type="button" aria-label={`Color ${c}`} onClick={() => set({ accent: c })} style={{ width: 26, height: 26, borderRadius: "50%", background: c, cursor: "pointer", border: d.accent === c ? `3px solid ${T.text}` : "3px solid transparent", boxShadow: "0 0 0 1px rgba(255,255,255,.15)" }} />)}
              </div>
            </div>
            <div>
              <div style={label}>Size</div>
              <div style={{ display: "flex", gap: 6 }}>{[["top5", "Top 5"], ["top10", "Top 10"]].map(([k, l]) => <button key={k} type="button" onClick={() => set({ mode: k })} style={chip(d.mode === k)}>{l}</button>)}</div>
            </div>
            <div>
              <div style={label}>Class on it</div>
              <div style={{ display: "flex", gap: 6 }}>{LIST_CLASSES.map((c) => <button key={c} type="button" onClick={() => set({ classYear: c })} style={chip(d.classYear === c)}>{c}</button>)}</div>
            </div>
          </div>
        </div>

        <div style={card}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            <div style={{ ...label, marginBottom: 0, flex: 1 }}>Players · {ids.length}/{max}</div>
            {lists?.length > 0 && (
              <select value="" onChange={(e) => fromList(e.target.value)} style={{ padding: "7px 10px", fontSize: 13 }}>
                <option value="">Start from a saved list…</option>
                {lists.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.items.length})</option>)}
              </select>
            )}
            {ids.length > 0 && <button type="button" className="st-btn st-btn-ghost" onClick={() => set({ ids: [] })}>Clear</button>}
          </div>
          <div style={{ position: "relative" }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} disabled={ids.length >= max} placeholder={ids.length >= max ? `That's ${max} — remove one to add another` : rows ? "Add a player — search any name or school" : "Loading players…"}
              style={{ width: "100%", padding: "10px 12px", fontSize: 14, boxSizing: "border-box" }} />
            {results.length > 0 && (
              <div style={{ position: "absolute", left: 0, right: 0, top: "calc(100% + 4px)", zIndex: 30, background: T.raised, borderRadius: 12, boxShadow: "0 18px 50px rgba(0,0,0,.55)", padding: 6, maxHeight: 320, overflowY: "auto" }}>
                {results.map((r) => (
                  <button key={r.key} type="button" className="st-row" onClick={() => add(r.key)} disabled={ids.includes(r.key)}
                    style={{ display: "block", width: "100%", textAlign: "left", border: 0, background: "transparent", color: T.text, borderRadius: 8, padding: "8px 10px", opacity: ids.includes(r.key) ? 0.4 : 1 }}>
                    <span style={{ fontWeight: 650, fontSize: 14 }}>{r.first} {r.last}</span>
                    <span style={{ color: T.faint, fontSize: 12.5 }}> · {[r.pos, r.school, r.cls].filter(Boolean).join(" · ")}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
            {players.map((p, i) => (
              <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, background: T.panel2, borderRadius: 10, padding: "8px 10px" }}>
                <span style={{ width: 22, textAlign: "right", color: d.accent, fontWeight: 800 }}>{i + 1}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ fontWeight: 650 }}>{p.First} {p.Last}</span>
                  <span style={{ color: T.faint, fontSize: 12.5 }}> · {p.posLabel} · {p.School}</span>
                </span>
                <button type="button" className="st-btn st-btn-ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} style={{ minHeight: 28, padding: "0 8px" }}>↑</button>
                <button type="button" className="st-btn st-btn-ghost" aria-label="Move down" disabled={i === players.length - 1} onClick={() => move(i, 1)} style={{ minHeight: 28, padding: "0 8px" }}>↓</button>
                <button type="button" className="st-btn st-btn-ghost" aria-label="Remove" onClick={() => set({ ids: ids.filter((x) => x !== p.id) })} style={{ minHeight: 28, padding: "0 8px" }}>✕</button>
              </div>
            ))}
            {!players.length && <div style={{ color: T.faint, fontSize: 13, padding: "6px 2px" }}>Search above to add players, or start from one of your saved lists.</div>}
          </div>
        </div>
      </div>

      <div style={{ ...card, position: isMobile ? "static" : "sticky", top: 80 }}>
        <div style={{ opacity: busy && url ? 0.55 : 1, transition: "opacity .15s" }}><ShareImagePreview src={url} alt="Your list graphic" /></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <button type="button" className="st-btn st-btn-gold" disabled={!ready} onClick={() => download(url, name)}>Save image</button>
          {canCopyImage() && <button type="button" className="st-btn" disabled={!ready} onClick={copy}>Copy image</button>}
          <button type="button" className="st-btn" disabled={!ready || saved === specKey} onClick={keep}>{saved === specKey ? "Saved to account" : "Save to account"}</button>
        </div>
        {note && <div style={{ color: T.dim, fontSize: 12.5, marginTop: 8 }}>{note}</div>}
      </div>
    </div>
  );
}

// ── Evaluations ──
function EvalGraphics({ owner, byKey, myEvals }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null); // a row
  const mine = useMemo(() => Object.entries(myEvals || {})
    .map(([k, ev]) => ({ k, ev, r: byKey.get(k) }))
    .filter((x) => x.r && (x.ev.grade || x.ev.evaluation || x.ev.strengths?.length))
    .sort((a, b) => `${a.r.last}${a.r.first}`.localeCompare(`${b.r.last}${b.r.first}`)), [myEvals, byKey]);
  const shown = mine.filter((x) => !q.trim() || `${x.r.first} ${x.r.last} ${x.r.school} ${x.r.pos}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div style={card}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ ...label, marginBottom: 0, flex: 1 }}>Your evaluations · {mine.length}</div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a player" style={{ width: 240, padding: "8px 12px", fontSize: 13 }} />
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        {shown.map(({ k, ev, r }) => (
          <div key={k} style={{ display: "flex", alignItems: "center", gap: 12, background: T.panel2, borderRadius: 10, padding: "9px 12px" }}>
            <GradePill grade={ev.grade} size="sm" />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ fontWeight: 650, fontSize: 14.5 }}>{r.first} {r.last}</span>
              <span style={{ color: T.faint, fontSize: 12.5 }}> · {[r.pos, r.school, r.cls && `${r.cls} class`].filter(Boolean).join(" · ")}</span>
            </span>
            <button type="button" className="st-btn st-btn-gold" onClick={() => setOpen({ k, ev, r })}>Make graphic</button>
          </div>
        ))}
        {!mine.length && <div style={{ color: T.faint, fontSize: 13 }}>No evaluations yet. Grade a player in Scout and his graphic shows up here.</div>}
        {mine.length > 0 && !shown.length && <div style={{ color: T.faint, fontSize: 13 }}>Nobody matches that.</div>}
      </div>
      {open && <EvalDialog row={open.r} ev={open.ev} owner={owner} onClose={() => setOpen(null)} />}
    </div>
  );
}

// The player page's Share Evaluation graphic for one of their evaluations,
// built off screen and shown in the site's share dialog.
function EvalDialog({ row, ev, owner, onClose }) {
  const ref = useRef(null);
  const [props, setProps] = useState(null);
  const [img, setImg] = useState("");
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    let live = true;
    (async () => {
      const p = row.wd ? await loadPlayerDoc(row.key).catch(() => null) : null;
      const player = { First: p?.First || row.first, Last: p?.Last || row.last, Position: p?.Position || row.pos, School: p?.School || row.school };
      const [sch, ph] = await Promise.all([loadSchoolDoc(player.School).catch(() => null), row.wd ? loadPhotosDoc(row.key).catch(() => null) : null]);
      const wt = p?.Weight ? (/^\d+$/.test(String(p.Weight).trim()) ? `${String(p.Weight).trim()} lbs` : String(p.Weight)) : "";
      const cls = String(p?.Eligible || row.cls || "");
      if (!live) return;
      setProps({
        player,
        facts: [player.Position, player.School, cls].filter(Boolean).join(" · "),
        size: [p?.Height || "", wt].filter(Boolean).join(" · "),
        color1: sch?.Color1 || "#0055a5", color2: sch?.Color2 || "#f6a21d",
        logo: sch?.LogoDark || sch?.Logo1 || "", headshot: ph?.headshot?.url || "",
        site: (p?.Slug ? `we-draft.com/player/${p.Slug}` : "we-draft.com").toUpperCase(),
        grade: ev.grade ? gradeDisplay(ev.grade) : null, gradeLabel: ev.grade || "", by: owner,
        strengths: ev.strengths || [], weaknesses: ev.weaknesses || [], evaluation: ev.evaluation || "",
      });
    })().catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [row, ev, owner]);
  useEffect(() => {
    if (!props) return undefined;
    let live = true;
    const t = setTimeout(() => {
      if (!ref.current) return;
      renderShareImage(ref.current, { pixelRatio: 1.5, backgroundColor: "#06162c" })
        .then((u) => live && setImg(u)).catch(() => live && setFailed(true));
    }, 50);
    return () => { live = false; clearTimeout(t); };
  }, [props]);
  const name = `WeDraft_${row.first}${row.last}_ScoutingReport.png`.replace(/[^\w.-]/g, "");
  const copy = async () => {
    try { const b = await (await fetch(img)).blob(); await navigator.clipboard.write([new window.ClipboardItem({ "image/png": b })]); setNote("Copied. Paste it into a post."); }
    catch { setNote("This browser can't copy images. Use Save image."); }
  };
  return (
    <>
      <ShareSheet open onClose={onClose} title={`${row.first} ${row.last}`} subtitle="Your scouting report, ready to post."
        preview={<ShareImagePreview src={img} alt={`${row.first} ${row.last} scouting report`} failed={failed} failedText="Couldn't build the image. Try again." />}
        primary={[{ label: "Save image", icon: "download", onClick: () => download(img, name), disabled: !img }]}
        actions={canCopyImage() ? [{ key: "copy", label: "Copy image", icon: "copy", onClick: copy, disabled: !img }] : []}
        note={note} />
      {props && createPortal(<div style={{ position: "absolute", left: -9999, top: 0 }} aria-hidden="true"><PlayerEvalGraphic ref={ref} {...props} /></div>, document.body)}
    </>
  );
}
