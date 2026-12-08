// src/components/playlistThumbs/PlaylistThumbs.jsx
//
// Admin → Videos → Packages → Playlist Thumbs (user, 2026-12-08: "a place to
// make thumbnails for the playlists for each position. they will feel similar
// to the main thumbs but much less text. will have 3 action shots for 3
// different players of that position with the position label in it").
//
// One thumbnail a position (the board's groups: QB … DB). The main
// thumbnail's look (AdminDraftBreakdowns thumbKit: the blue → deep backdrop,
// the diagonal lines, the gold bar, cutouts with the gold glow + white
// outline) with three of the class's players across it — the middle one
// biggest, in front — and the position's name big along the bottom. An
// optional small line over it; nothing else.
//
// Pick a position → pick the three (the We-Draft board's class at that
// position) and each one's action shot (Content → Photos), drag them on the
// preview (scroll = size), Download PNG (1920 × 1080).
// Saved: this browser (wd.plthumb.{POS}) + config/playlistThumbs.{POS} (newest wins).
import { useEffect, useMemo, useRef, useState } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { loadSimData, SIM_YEAR } from "../../utils/draftSim/data";
import { BOARD_POSITIONS, POSITION_NAMES } from "../../utils/boardLists";
import { draftLogo } from "../../utils/draftLogos";
import { ensureFonts, thumbKit } from "../AdminDraftBreakdowns";
import { loadImage } from "../AdminSideGraphics";
import { usePlayerImages } from "../drafthouse/assets";
import { playerShots } from "../DraftCardGraphic";
import { UI_BLUE, btn, mini, box } from "../drafthouse/ui";

const YEAR = SIM_YEAR;
const GOLD = "#f6a21d";
const NAVY = "#00264d";
const inp = { border: "1px solid #cfd7e3", borderRadius: 6, padding: "5px 8px", fontSize: 13, fontFamily: "inherit" };
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
const storeKey = (pos) => `wd.plthumb.${pos}`;
// A raw position → the board's groups (the Draft Lottery's).
const GROUP = { CB: "DB", S: "DB", FS: "DB", SS: "DB", OT: "OL", OG: "OL", G: "OL", T: "OL", C: "OL", IOL: "OL", DT: "DL", NT: "DL", DE: "EDGE", OLB: "LB", ILB: "LB", MLB: "LB", HB: "RB", FB: "RB" };
const groupOf = (pos) => GROUP[String(pos || "").toUpperCase()] || String(pos || "").toUpperCase();
// Where each of the three stands: left, middle (in front, biggest), right — x = his center, y = his feet.
const SPOTS = [{ x: 500, y: 1080, s: 0.84 }, { x: 960, y: 1080, s: 1 }, { x: 1420, y: 1080, s: 0.84 }];
const EMPTY = () => ({ players: [{}, {}, {}], label: "", line: "", logo: true, updatedAt: 0 });
const labelOf = (st, pos) => (st.label || POSITION_NAMES[pos] || pos).toUpperCase();

// ── The drawing ──
// Each cutout's box on the thumbnail (for dragging): { x, y, w, h } | null.
function cutBox(img, pos) {
  if (!img) return null;
  const h = thumbKit.THUMB_H * (pos.s || 1);
  const w = (img.width / img.height) * h;
  return { x: pos.x - w / 2, y: pos.y - h, w, h };
}
const posOf = (st, i) => ({ ...SPOTS[i], ...(st.players[i]?.pos || {}) });

export function drawPlaylistThumb(ctx, st, pos, photos, draft) {
  const { W, H } = thumbKit;
  thumbKit.siteTheme();
  const { BLUE, DEEP } = thumbKit.colors();
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  const g = ctx.createLinearGradient(0, 0, W * 0.7, H);
  g.addColorStop(0, BLUE);
  g.addColorStop(1, DEEP);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  thumbKit.stripes(ctx, 0, 0, W, H);
  // A gold glow behind the middle one.
  const rg = ctx.createRadialGradient(W / 2, H * 0.55, 40, W / 2, H * 0.55, H * 0.75);
  rg.addColorStop(0, "rgba(246,162,29,0.30)");
  rg.addColorStop(1, "rgba(246,162,29,0)");
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);
  // The sides first, the middle one in front.
  [0, 2, 1].forEach((i) => { if (photos[i]) thumbKit.placeCutoutFx(ctx, photos[i], posOf(st, i), thumbKit.THUMB_H, { glow: true, outline: true }); });
  // The foot of the frame darkens so the name reads.
  const fade = ctx.createLinearGradient(0, H - 430, 0, H);
  fade.addColorStop(0, "rgba(0,24,51,0)");
  fade.addColorStop(0.55, "rgba(0,24,51,0.78)");
  fade.addColorStop(1, "rgba(0,24,51,0.96)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, H - 430, W, 430);
  // The gold bar (the main thumbnail's).
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 0, 26, H);
  // The NFL Draft logo, top left.
  if (st.logo !== false && draft) {
    const lh = 190;
    const lw = Math.min((draft.width / draft.height) * lh, 300);
    ctx.save();
    ctx.shadowColor = "rgba(0,10,30,0.55)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    thumbKit.contain(ctx, draft, 70, 46, lw, lh);
    ctx.restore();
  }
  // The position, big along the bottom (one line, as big as it fits).
  const label = labelOf(st, pos);
  let size = 250;
  ctx.font = thumbKit.heavy(size);
  while (size > 90 && ctx.measureText(label).width > W - 200) { size -= 4; ctx.font = thumbKit.heavy(size); }
  const by = H - 62;
  ctx.save();
  ctx.textAlign = "center";
  ctx.shadowColor = "rgba(0,10,30,0.7)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  ctx.lineJoin = "round";
  ctx.lineWidth = 14;
  ctx.strokeStyle = NAVY;
  ctx.strokeText(label, W / 2, by);
  ctx.shadowColor = "transparent";
  ctx.fillStyle = GOLD;
  ctx.fillText(label, W / 2, by);
  // The small line over it (optional).
  const line = String(st.line || "").trim().toUpperCase();
  if (line) {
    let ls = 64;
    ctx.font = thumbKit.heavy(ls);
    while (ls > 30 && ctx.measureText(line).width > W - 300) { ls -= 2; ctx.font = thumbKit.heavy(ls); }
    ctx.shadowColor = "rgba(0,10,30,0.7)";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(line, W / 2, by - size * 0.86);
  }
  ctx.restore();
}

// ── The page ──
export default function PlaylistThumbs() {
  const [pos, setPos] = useState(() => load("wd.plthumb.pos") || "");
  useEffect(() => save("wd.plthumb.pos", pos), [pos]);
  useEffect(() => { ensureFonts(); }, []);
  const [board, setBoard] = useState(null);
  useEffect(() => { loadSimData(YEAR).then((d) => setBoard(d.board || [])).catch(() => setBoard([])); }, []);
  if (pos) return <Editor key={pos} pos={pos} board={board} onBack={() => setPos("")} />;
  return (
    <div style={{ display: "grid", gap: 12, maxWidth: 1100 }}>
      <div style={box}>
        <div style={{ fontSize: 20, fontWeight: 900 }}>Playlist Thumbnails · {YEAR}</div>
        <div style={{ fontSize: 14, color: "#46526a", lineHeight: 1.5 }}>
          One thumbnail a position playlist: the main thumbnails' look with three of the class's players across it and the position's name along the bottom — little else. Pick a position.
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
        {BOARD_POSITIONS.map((p) => {
          const st = load(storeKey(p));
          const n = (st?.players || []).filter((x) => x.id).length;
          const shot = (() => { try { return localStorage.getItem(`wd.plthumb.img.${p}`) || ""; } catch { return ""; } })();
          return (
            <button key={p} type="button" onClick={() => setPos(p)}
              style={{ display: "grid", gap: 6, border: "1px solid #e3e8ef", borderRadius: 12, background: "#fff", padding: 8, cursor: "pointer", textAlign: "left" }}>
              <div style={{ aspectRatio: "16 / 9", borderRadius: 8, background: shot ? `center / cover url(${shot})` : `linear-gradient(135deg, ${UI_BLUE}, ${NAVY})`, display: "grid", placeItems: "center" }}>
                {!shot && <span style={{ color: GOLD, fontWeight: 900, fontSize: 22, fontStyle: "italic" }}>{p}</span>}
              </div>
              <div style={{ fontWeight: 900, fontSize: 14 }}>{POSITION_NAMES[p] || p}</div>
              <div style={{ fontSize: 12, color: n === 3 ? "#15803d" : "#7a8597", fontWeight: 700 }}>{n ? `${n} of 3 players` : "Not started"}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Editor({ pos, board, onBack }) {
  const [st, setSt] = useState(() => ({ ...EMPTY(), ...(load(storeKey(pos)) || {}) }));
  const set = (patch) => setSt((s) => ({ ...s, ...(typeof patch === "function" ? patch(s) : patch), updatedAt: Date.now() }));
  const setPlayer = (i, patch) => set((s) => ({ players: s.players.map((p, j) => (j === i ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p)) }));
  // The cloud's copy when it's newer (another computer).
  useEffect(() => {
    getDoc(doc(db, "config", "playlistThumbs")).then((d) => {
      const cl = d.exists() ? d.data()[pos] : null;
      if (cl && (cl.updatedAt || 0) > (st.updatedAt || 0)) setSt({ ...EMPTY(), ...cl });
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Saved here at once, to the cloud a moment after the last change.
  const cloudT = useRef(null);
  const [cloudMsg, setCloudMsg] = useState("");
  useEffect(() => {
    save(storeKey(pos), st);
    if (!st.updatedAt) return undefined;
    clearTimeout(cloudT.current);
    cloudT.current = setTimeout(() => {
      setDoc(doc(db, "config", "playlistThumbs"), { [pos]: st }, { merge: true }).then(() => setCloudMsg("")).catch((e) => setCloudMsg(`Saved on this computer only (${e.code || e.message}).`));
    }, 1200);
    return () => clearTimeout(cloudT.current);
  }, [st]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => Object.fromEntries((board || []).map((p) => [p.id, p])), [board]);
  const imgPlayers = useMemo(() => st.players.filter((p) => p.id).map((p) => ({ id: p.id, shot: p.shot || "" })), [st.players]);
  const imgs = usePlayerImages(imgPlayers, { year: YEAR });
  const photos = st.players.map((p) => (p.id ? imgs[p.id]?.photo || null : null));
  const [draft, setDraft] = useState(null);
  useEffect(() => { loadImage(draftLogo(YEAR)).then(setDraft).catch(() => setDraft(null)); }, []);

  // ── The preview: drag a player to move him, scroll over him to size him ──
  const canvasRef = useRef(null);
  const [, setFontsIn] = useState(0);
  useEffect(() => { ensureFonts().then(() => setFontsIn((n) => n + 1)); }, []);
  const snapT = useRef(null);
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    drawPlaylistThumb(c.getContext("2d"), st, pos, photos, draft);
    // The positions page's little preview (a moment after the last change).
    clearTimeout(snapT.current);
    snapT.current = setTimeout(() => {
      try {
        const sm = Object.assign(document.createElement("canvas"), { width: 480, height: 270 });
        sm.getContext("2d").drawImage(c, 0, 0, 480, 270);
        localStorage.setItem(`wd.plthumb.img.${pos}`, sm.toDataURL("image/jpeg", 0.7));
      } catch { /* full, or a tainted image */ }
    }, 900);
  });
  useEffect(() => () => clearTimeout(snapT.current), []);
  const ptOf = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * thumbKit.W, y: ((e.clientY - r.top) / r.height) * thumbKit.H };
  };
  // The one under the pointer (the middle one is in front).
  const hitAt = (pt) => [1, 0, 2].find((i) => { const b = cutBox(photos[i], posOf(st, i)); return b && pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h; });
  const drag = useRef(null);
  const [sel, setSel] = useState(null);
  const onDown = (e) => {
    const pt = ptOf(e);
    const i = hitAt(pt);
    if (i == null) { setSel(null); return; }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setSel(i);
    drag.current = { i, x0: pt.x, y0: pt.y, from: posOf(st, i) };
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const pt = ptOf(e);
    setPlayer(d.i, { pos: { ...d.from, x: Math.round(d.from.x + pt.x - d.x0), y: Math.round(d.from.y + pt.y - d.y0) } });
  };
  const onUp = () => { drag.current = null; };
  const live = useRef({});
  live.current = { st, photos, hitAt, setPlayer };
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return undefined;
    const onWheel = (e) => {
      const L = live.current;
      const r = c.getBoundingClientRect();
      const i = L.hitAt({ x: ((e.clientX - r.left) / r.width) * thumbKit.W, y: ((e.clientY - r.top) / r.height) * thumbKit.H });
      if (i == null) return;
      e.preventDefault();
      const p = posOf(L.st, i);
      L.setPlayer(i, { pos: { ...p, s: Math.round(Math.min(2, Math.max(0.4, p.s * (e.deltaY < 0 ? 1.04 : 1 / 1.04))) * 1000) / 1000 } });
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => c.removeEventListener("wheel", onWheel);
  }, []);

  const download = () => {
    const c = document.createElement("canvas");
    c.width = thumbKit.W;
    c.height = thumbKit.H;
    drawPlaylistThumb(c.getContext("2d"), st, pos, photos, draft);
    c.toBlob((b) => {
      if (!b) return;
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: `We-Draft-${YEAR}-${(POSITION_NAMES[pos] || pos).replace(/\s+/g, "-")}-Playlist-Thumbnail.png` });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }, "image/png");
  };
  const taken = st.players.map((p) => p.id).filter(Boolean);
  const move = (i, d) => set((s) => {
    const ps = [...s.players];
    const j = i + d;
    if (j < 0 || j > 2) return {};
    // They swap spots (each keeps his shot; their places reset to the new spot's).
    [ps[i], ps[j]] = [{ ...ps[j], pos: undefined }, { ...ps[i], pos: undefined }];
    return { players: ps };
  });

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button type="button" style={mini} onClick={onBack}>← Positions</button>
        <div style={{ fontSize: 20, fontWeight: 900 }}>{POSITION_NAMES[pos] || pos} · playlist thumbnail</div>
        <span style={{ flex: 1 }} />
        <button type="button" style={btn(true)} onClick={download}>Download PNG</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 420px", gap: 12, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 6 }}>
          <canvas ref={canvasRef} width={thumbKit.W} height={thumbKit.H} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 10, background: NAVY, cursor: "grab", touchAction: "none" }} />
          <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>Drag a player to move him · scroll over him to size him · the middle one stands in front.{cloudMsg ? ` ${cloudMsg}` : ""}</div>
        </div>
        <div style={{ display: "grid", gap: 10 }}>
          <div style={box}>
            <div style={{ fontSize: 12, fontWeight: 900, color: "#5b6b84", textTransform: "uppercase" }}>Words</div>
            <label style={{ display: "grid", gap: 3, fontSize: 12, fontWeight: 800 }}>Position label
              <input value={st.label} placeholder={(POSITION_NAMES[pos] || pos).toUpperCase()} onChange={(e) => set({ label: e.target.value })} style={inp} />
            </label>
            <label style={{ display: "grid", gap: 3, fontSize: 12, fontWeight: 800 }}>Small line over it (optional)
              <input value={st.line} placeholder="e.g. 2027 DRAFT BREAKDOWNS" onChange={(e) => set({ line: e.target.value })} style={inp} />
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800 }}>
              <input type="checkbox" checked={st.logo !== false} onChange={(e) => set({ logo: e.target.checked })} /> NFL Draft logo (top left)
            </label>
          </div>
          {[0, 1, 2].map((i) => (
            <PlayerSlot key={i} i={i} pos={pos} board={board} p={st.players[i] || {}} info={byId[st.players[i]?.id]} img={imgs[st.players[i]?.id]} taken={taken} on={sel === i}
              onPick={(b) => setPlayer(i, { id: b.id, first: b.First, last: b.Last, school: b.School, shot: "", pos: undefined })}
              onShot={(url) => setPlayer(i, { shot: url })}
              onReset={() => setPlayer(i, { pos: undefined })}
              onClear={() => setPlayer(i, () => ({}))}
              onLeft={i > 0 ? () => move(i, -1) : null} onRight={i < 2 ? () => move(i, 1) : null} />
          ))}
        </div>
      </div>
    </div>
  );
}

const SLOT_NAMES = ["Left", "Middle (in front)", "Right"];
function PlayerSlot({ i, pos, board, p, info, img, taken, on, onPick, onShot, onReset, onClear, onLeft, onRight }) {
  const [open, setOpen] = useState(!p.id);
  const [q, setQ] = useState("");
  const [allPos, setAllPos] = useState(false);
  const hits = useMemo(() => {
    if (!board) return [];
    const s = q.trim().toLowerCase();
    return board.filter((b) => (allPos || groupOf(b.Position) === pos) && !taken.includes(b.id) && (!s || `${b.First} ${b.Last} ${b.School}`.toLowerCase().includes(s))).slice(0, s ? 40 : 80);
  }, [board, q, allPos, pos, taken]);
  const [shots, setShots] = useState(null);
  useEffect(() => { let c = false; setShots(null); if (p.id) playerShots(p.id).then((x) => { if (!c) setShots(x || []); }); return () => { c = true; }; }, [p.id]);
  const cur = p.shot || shots?.[0]?.url || "";
  return (
    <div style={{ ...box, gap: 6, borderColor: on ? GOLD : undefined }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 900, color: "#5b6b84", textTransform: "uppercase" }}>{SLOT_NAMES[i]}</span>
        <span style={{ flex: 1 }} />
        {onLeft && <button type="button" style={mini} onClick={onLeft} title="Swap with the one to the left">◀</button>}
        {onRight && <button type="button" style={mini} onClick={onRight} title="Swap with the one to the right">▶</button>}
      </div>
      {p.id && (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {img?.head && <img src={img.head.src} alt="" style={{ width: 36, height: 36, borderRadius: 18, objectFit: "cover", background: "#eef2f7" }} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 14 }}>{p.first} {p.last}</div>
            <div style={{ fontSize: 11, color: "#5b6b84", fontWeight: 700 }}>{[info?.Position, p.school, info?.positionRank && `#${info.positionRank} ${info.Position}`].filter(Boolean).join(" · ")}{!img?.photo ? " · no action shot yet" : ""}</div>
          </div>
          <button type="button" style={mini} onClick={() => setOpen((o) => !o)}>{open ? "Done" : "Change"}</button>
          <button type="button" style={mini} onClick={onReset} title="Back to his spot">↺</button>
          <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={onClear}>✕</button>
        </div>
      )}
      {p.id && shots && shots.length > 1 && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {shots.map((s) => (
            <button key={s.url} type="button" onClick={() => onShot(s.url)} title="Use this action shot"
              style={{ width: 54, height: 54, padding: 0, borderRadius: 6, border: `2px solid ${s.url === cur ? GOLD : "#e3e8ef"}`, background: `#0b1f3a center / contain no-repeat url(${s.url})`, cursor: "pointer" }} />
          ))}
        </div>
      )}
      {p.id && shots && !shots.length && <div style={{ fontSize: 11, fontWeight: 700, color: "#b7791f" }}>No action shots — add one in Content → Photos.</div>}
      {(open || !p.id) && (
        <div style={{ display: "grid", gap: 4 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search the ${YEAR} class${allPos ? "" : ` at ${pos}`}…`} style={{ ...inp, flex: 1 }} />
            <label style={{ fontSize: 11, display: "flex", gap: 3, alignItems: "center", whiteSpace: "nowrap" }}><input type="checkbox" checked={allPos} onChange={(e) => setAllPos(e.target.checked)} /> Any position</label>
          </div>
          {board === null && <span style={{ fontSize: 12, color: "#7a8597" }}>Loading the board…</span>}
          <div style={{ display: "grid", gap: 3, maxHeight: 220, overflowY: "auto" }}>
            {hits.map((b) => (
              <button key={b.id} type="button" onClick={() => { onPick(b); setOpen(false); setQ(""); }}
                style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid #e3e8ef", borderRadius: 8, background: "#f8fafc", padding: "4px 8px", cursor: "pointer", textAlign: "left", fontSize: 12 }}>
                {(b.logo || b.logoDark) && <img src={b.logo || b.logoDark} alt="" style={{ width: 20, height: 20, objectFit: "contain" }} />}
                <span style={{ flex: 1, minWidth: 0 }}><b>{b.First} {b.Last}</b> <span style={{ color: "#5b6b84" }}>{b.Position} · {b.School}</span></span>
                <span style={{ color: "#5b6b84", fontWeight: 800, whiteSpace: "nowrap" }}>#{b.positionRank} {b.Position}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
