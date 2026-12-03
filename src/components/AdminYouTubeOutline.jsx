// src/components/AdminYouTubeOutline.jsx
//
// Admin → Videos → Graphics → Outline: a video's rundown card (1920×1080,
// utils/youtube/outline.js) — its segments in order, for the top of the
// video, and the same card with one segment lit to drop in between segments.
// Outlines are saved by name in config/youtubeOutlines ({ outlines: [...] }).
import { useEffect, useMemo, useState } from "react";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { BLUE, field, label, btn, linkBtn, fileName, envFor, downloadSvg, useSvgUrls } from "./SocialMakerKit";
import { YT_W, YT_H, OUTLINE_MAX, outlineCard, outlineInput, outlineImageUrls } from "../utils/youtube/outline";
import WdLogo from "../assets/Logo2.png";

const STORE = doc(db, "config", "youtubeOutlines");
const blank = () => ({ id: `o${Date.now().toString(36)}`, name: "", kicker: "In This Video", title: "", color: "#0055a5", segments: [{ title: "", note: "" }, { title: "", note: "" }, { title: "", note: "" }] });

export default function AdminYouTubeOutline() {
  const [saved, setSaved] = useState([]);
  const [o, setO] = useState(blank);
  const [current, setCurrent] = useState(-1);
  const [env, setEnv] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getDoc(STORE).then((s) => setSaved(s.exists() ? s.data().outlines || [] : [])).catch((e) => setMsg(`Couldn't load saved outlines: ${e.message}`));
  }, []);

  const input = useMemo(() => outlineInput({ ...o, current, brandLogo: WdLogo }), [o, current]);
  useEffect(() => {
    let live = true;
    envFor(input, {}, outlineImageUrls(input)).then((e) => { if (live) setEnv(e); });
    return () => { live = false; };
  }, [input]);
  const svgs = useMemo(() => (env ? [outlineCard(input, env)] : []), [input, env]);
  const [url] = useSvgUrls(svgs);

  const set = (k, v) => setO((p) => ({ ...p, [k]: v }));
  const setSeg = (i, k, v) => setO((p) => ({ ...p, segments: p.segments.map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));
  const move = (i, d) => setO((p) => {
    const segs = [...p.segments];
    const j = i + d;
    if (j < 0 || j >= segs.length) return p;
    [segs[i], segs[j]] = [segs[j], segs[i]];
    return { ...p, segments: segs };
  });
  const removeSeg = (i) => { setO((p) => ({ ...p, segments: p.segments.filter((_, j) => j !== i) })); setCurrent(-1); };
  const addSeg = () => setO((p) => (p.segments.length >= OUTLINE_MAX ? p : { ...p, segments: [...p.segments, { title: "", note: "" }] }));

  const persist = async (list) => {
    await setDoc(STORE, { outlines: list, updatedAt: serverTimestamp() }, { merge: true });
    setSaved(list);
  };
  const save = async () => {
    const name = o.name.trim() || o.title.trim();
    if (!name) { setMsg("Give it a name (or a title) to save it."); return; }
    setBusy(true);
    try {
      const rec = { ...o, name };
      const list = saved.some((s) => s.id === o.id) ? saved.map((s) => (s.id === o.id ? rec : s)) : [rec, ...saved];
      await persist(list);
      setO(rec);
      setMsg(`Saved “${name}”.`);
    } catch (e) { setMsg(`Couldn't save: ${e.message}`); } finally { setBusy(false); }
  };
  const remove = async (id) => {
    const s = saved.find((x) => x.id === id);
    if (!window.confirm(`Delete the outline “${s?.name}”?`)) return;
    try {
      await persist(saved.filter((x) => x.id !== id));
      if (o.id === id) setO(blank());
    } catch (e) { setMsg(`Couldn't delete: ${e.message}`); }
  };
  const open = (s) => { setO({ ...blank(), ...s, segments: (s.segments || []).map((x) => ({ title: x.title || "", note: x.note || "" })) }); setCurrent(-1); setMsg(""); };

  const base = fileName(o.name || o.title || "rundown") || "rundown";
  const download = async () => {
    if (!svgs[0]) return;
    try { await downloadSvg(svgs[0], current >= 0 ? `${base}-${current + 1}` : base, YT_W, YT_H); } catch (e) { setMsg(`Couldn't export: ${e.message}`); }
  };
  // The full rundown, then one card a segment with it lit.
  const downloadAll = async () => {
    if (!env) return;
    setBusy(true);
    try {
      const n = input.segments.length;
      for (let i = -1; i < n; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        await downloadSvg(outlineCard({ ...input, current: i }, env), i >= 0 ? `${base}-${i + 1}` : base, YT_W, YT_H);
      }
      setMsg(`Downloaded ${n + 1} PNGs: the full rundown and one per segment.`);
    } catch (e) { setMsg(`Couldn't export: ${e.message}`); } finally { setBusy(false); }
  };

  const segCount = input.segments.length;
  return (
    <div style={{ display: "flex", gap: "20px", alignItems: "flex-start", flexWrap: "wrap" }}>
      <div style={{ flex: "0 0 360px", minWidth: "300px", display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ background: "#fff", border: "1px solid #e3e8ef", borderRadius: "10px", padding: "12px" }}>
          <div style={{ ...label, display: "flex", justifyContent: "space-between" }}>
            <span>Saved outlines</span>
            <button style={linkBtn} onClick={() => { setO(blank()); setCurrent(-1); setMsg(""); }}>+ New</button>
          </div>
          {saved.length === 0 && <div style={{ fontSize: "12px", color: "#8a94a6", fontWeight: 700 }}>None yet.</div>}
          {saved.map((s) => (
            <div key={s.id} style={{ display: "flex", alignItems: "center", gap: "6px", padding: "4px 0" }}>
              <button onClick={() => open(s)} style={{ ...linkBtn, flex: 1, textAlign: "left", fontSize: "13px", color: s.id === o.id ? BLUE : "#33415a" }}>{s.name}</button>
              <button style={{ ...linkBtn, color: "#c0392b" }} onClick={() => remove(s.id)}>Delete</button>
            </div>
          ))}
        </div>

        <div style={{ background: "#fff", border: "1px solid #e3e8ef", borderRadius: "10px", padding: "12px", display: "flex", flexDirection: "column", gap: "10px" }}>
          <div><div style={label}>Name (for the list)</div><input style={field} value={o.name} onChange={(e) => set("name", e.target.value)} placeholder="Defaults to the title" /></div>
          <div><div style={label}>Kicker</div><input style={field} value={o.kicker} onChange={(e) => set("kicker", e.target.value)} placeholder="In This Video" /></div>
          <div><div style={label}>Title</div><input style={field} value={o.title} onChange={(e) => set("title", e.target.value)} placeholder="2027 QB Class Rankings" /></div>
          <div>
            <div style={label}>Color</div>
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <input type="color" value={input.color} onChange={(e) => set("color", e.target.value)} style={{ width: "44px", height: "32px", border: "none", padding: 0, background: "none" }} />
              <input style={{ ...field, width: "110px" }} value={o.color} onChange={(e) => set("color", e.target.value)} />
            </div>
          </div>
          <div>
            <div style={{ ...label, display: "flex", justifyContent: "space-between" }}>
              <span>Segments ({o.segments.length}/{OUTLINE_MAX})</span>
              {o.segments.length < OUTLINE_MAX && <button style={linkBtn} onClick={addSeg}>+ Add</button>}
            </div>
            {o.segments.map((s, i) => (
              <div key={i} style={{ display: "flex", gap: "6px", alignItems: "flex-start", marginBottom: "8px" }}>
                <div style={{ width: "18px", paddingTop: "7px", fontWeight: 900, fontSize: "12px", color: "#7a8597" }}>{i + 1}</div>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "4px" }}>
                  <input style={field} value={s.title} onChange={(e) => setSeg(i, "title", e.target.value)} placeholder="Segment" />
                  <input style={{ ...field, fontSize: "12px", fontWeight: 600 }} value={s.note} onChange={(e) => setSeg(i, "note", e.target.value)} placeholder="Note (optional)" />
                </div>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <button style={linkBtn} onClick={() => move(i, -1)} title="Up">▲</button>
                  <button style={linkBtn} onClick={() => move(i, 1)} title="Down">▼</button>
                  <button style={{ ...linkBtn, color: "#c0392b" }} onClick={() => removeSeg(i)} title="Remove">✕</button>
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button style={btn(true)} disabled={busy} onClick={save}>Save</button>
          </div>
        </div>
      </div>

      <div style={{ flex: "1 1 560px", minWidth: "320px", display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ ...label, marginBottom: 0 }}>Show</div>
          <select style={{ ...field, width: "auto" }} value={current} onChange={(e) => setCurrent(Number(e.target.value))}>
            <option value={-1}>Full rundown</option>
            {input.segments.map((s, i) => <option key={i} value={i}>Segment {i + 1} lit: {s.title}</option>)}
          </select>
          <button style={btn(true)} disabled={!url || busy} onClick={download}>Download PNG</button>
          <button style={btn(false)} disabled={!env || busy || !segCount} onClick={downloadAll}>Download all ({segCount + 1})</button>
        </div>
        <div style={{ background: "repeating-conic-gradient(#eef1f5 0% 25%, #fff 0% 50%) 50% / 20px 20px", borderRadius: "10px", border: "1px solid #e3e8ef", overflow: "hidden" }}>
          {url ? <img src={url} alt="Rundown preview" style={{ width: "100%", display: "block" }} /> : <div style={{ aspectRatio: "16 / 9" }} />}
        </div>
        <div style={{ fontSize: "12px", color: "#7a8597", fontWeight: 700 }}>
          1920×1080 PNG. Use the full rundown at the top of the video; between segments, use the card with that segment lit (the ones before it get checked off, the ones after it dim). Up to five segments sit in one column; six or more go in two.
        </div>
        {msg && <div style={{ fontSize: "12px", fontWeight: 800, color: "#33415a" }}>{msg}</div>}
      </div>
    </div>
  );
}
