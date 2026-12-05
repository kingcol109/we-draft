// src/components/print/LayoutControls.jsx
//
// The print layout editor's controls (utils/printLayouts.js layouts):
// header style, colors, sidebar and headshot sides, report / note line
// counts, footer text, the ranks' source (a user's own page), and the
// blocks — which column each sits in (sidebar / main / off) and in what
// order. Shared by Admin → Print (components/AdminPrint.jsx) and Profile →
// My Binder (components/profileHub/MyBinderTab.jsx).
//
// personal: the personal format (nothing mirrored: Left / Right rather
// than outside edge / gutter, one report). user: a user editing their own
// layout (no footer text; the rank source shows). onReset: the Reset
// button's action (omitted: no button).
import { BLOCKS } from "../../utils/printLayouts";
import { PRINT_LIGHT, usePrintTheme } from "./printTheme";

// Colors come from the print theme (light, or the terminal's dark — printTheme.js).
const styles = (P) => ({
  BLUE: P.accent,
  INK: P.ink2,
  card: { background: P.surface, border: `1px solid ${P.border2}`, borderRadius: 12 },
  input: { border: `1px solid ${P.inputBorder}`, borderRadius: 6, padding: "7px 9px", fontSize: 13, fontFamily: P.font, boxSizing: "border-box", width: "100%", background: P.inputBg, color: P.inputInk },
  label: { fontSize: 10, fontWeight: 900, color: P.label, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4, display: "block" },
});

export function Seg({ value, options, onChange }) {
  const P = usePrintTheme();
  return (
    <div style={{ display: "flex", border: `2px solid ${P.accent}`, borderRadius: 7, overflow: "hidden" }}>
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)} style={{
          flex: 1, padding: "5px 6px", border: "none", cursor: "pointer", fontSize: 11, fontWeight: 900, textTransform: "uppercase",
          background: value === v ? P.accent : P.surface, color: value === v ? P.accentInk : P.accent, fontFamily: P.font,
        }}>{l}</button>
      ))}
    </div>
  );
}

export function miniBtn(disabled, P = PRINT_LIGHT) {
  return {
    padding: "2px 6px", fontSize: 10, fontWeight: 900, border: `1px solid ${P.mini}`, borderRadius: 4, background: P.surface,
    color: disabled ? P.mini : P.accent, cursor: disabled ? "default" : "pointer", fontFamily: P.font,
  };
}

// Blocks a user's own page leaves out entirely (the community breakdown).
const USER_HIDDEN = new Set(["spread"]);

export default function LayoutControls({ layout, setLayout, personal = false, user = false, onReset }) {
  const P = usePrintTheme();
  const { BLUE, INK, card, input, label } = styles(P);
  const mini = (d) => miniBtn(d, P);
  const set = (patch) => setLayout((l) => ({ ...l, ...patch }));
  const moveBlock = (key, dir) => setLayout((l) => {
    const blocks = [...l.blocks];
    const i = blocks.findIndex((b) => b.key === key);
    const zone = blocks[i].zone;
    // The next block in the same zone, in that direction.
    let j = i + dir;
    while (j >= 0 && j < blocks.length && blocks[j].zone !== zone) j += dir;
    if (j < 0 || j >= blocks.length) return l;
    [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
    return { ...l, blocks };
  });
  const setZone = (key, zone) => setLayout((l) => ({ ...l, blocks: [...l.blocks.filter((b) => b.key !== key), { key, zone }] })); // to the bottom of its new column

  // Spread: outside edge / gutter; personal (nothing mirrored): left / right.
  const sideOptions = personal ? [["outside", "Left"], ["inside", "Right"]] : [["outside", "Outside edge"], ["inside", "Gutter side"]];

  const zoneList = (zone, title) => {
    const list = layout.blocks.filter((b) => b.zone === zone && !(user && USER_HIDDEN.has(b.key)));
    return (
      <div style={{ marginBottom: 10 }}>
        <span style={label}>{title}</span>
        {!list.length && <div style={{ fontSize: 12, color: P.muted, padding: "4px 0" }}>Empty</div>}
        {list.map((b, i) => (
          <div key={b.key} style={{ display: "flex", alignItems: "center", gap: 4, padding: "5px 6px", border: `1px solid ${P.border2}`, borderRadius: 6, marginBottom: 4, background: zone === "off" ? P.off : P.surface }}>
            <span style={{ flex: 1, fontSize: 12, fontWeight: 800, color: zone === "off" ? P.muted : INK }}>{BLOCKS[b.key].label}</span>
            {zone !== "off" && <>
              <button type="button" disabled={i === 0} onClick={() => moveBlock(b.key, -1)} style={mini(i === 0)} aria-label="Move up">↑</button>
              <button type="button" disabled={i === list.length - 1} onClick={() => moveBlock(b.key, 1)} style={mini(i === list.length - 1)} aria-label="Move down">↓</button>
            </>}
            {zone !== "side" && <button type="button" onClick={() => setZone(b.key, "side")} style={mini()} title="Move to the sidebar">Side</button>}
            {zone !== "main" && <button type="button" onClick={() => setZone(b.key, "main")} style={mini()} title="Move to the main column">Main</button>}
            {zone !== "off" && <button type="button" onClick={() => setZone(b.key, "off")} style={mini()} title="Hide">Off</button>}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div style={{ display: "grid", gap: 14, fontFamily: P.font }}>
      <div style={{ ...card, padding: 12, display: "grid", gap: 10 }}>
        <span style={{ ...label, marginBottom: 0, color: INK, fontSize: 11 }}>Layout</span>
        <div><span style={label}>Header</span><Seg value={layout.header} onChange={(v) => set({ header: v })} options={[["band", "Color band"], ["clean", "Clean white"]]} /></div>
        <div><span style={label}>Colors</span><Seg value={layout.accent} onChange={(v) => set({ accent: v })} options={[["school", "School"], ["website", "Website"]]} /></div>
        <div><span style={label}>Print in</span><Seg value={layout.bw ? "bw" : "color"} onChange={(v) => set({ bw: v === "bw" })} options={[["color", "Color"], ["bw", "Black & white"]]} /></div>
        <div><span style={label}>Sidebar</span><Seg value={layout.sidebar} onChange={(v) => set({ sidebar: v })} options={sideOptions} /></div>
        <div><span style={label}>Headshot</span><Seg value={layout.headshot} onChange={(v) => set({ headshot: v })} options={sideOptions} /></div>
        {user && (
          <div>
            <span style={label}>Pages start as</span>
            <Seg value={layout.pageVersion || "mine"} onChange={(v) => set({ pageVersion: v })} options={[["mine", "My eval"], ["community", "Community"], ["blank", "Fill-in"]]} />
          </div>
        )}
        {personal && (
          <div>
            <span style={label}>{user ? "My ranks come from" : "Ranks on a user's own page"}</span>
            <Seg value={layout.rankFrom || "auto"} onChange={(v) => set({ rankFrom: v })} options={[["auto", "Whiteboard first"], ["whiteboard", "Whiteboard only"], ["grades", "My grades"]]} />
            {(layout.rankFrom || "auto") === "auto" && <div style={{ fontSize: 10.5, color: P.sub, marginTop: 4, lineHeight: 1.35 }}>His spot on your Whiteboard; if he isn't on it, where he ranks by your grades.</div>}
            {user && (
              <a href="/whiteboard" target="_blank" rel="noopener noreferrer" style={{
                display: "block", marginTop: 6, textAlign: "center", padding: "6px 10px", border: `2px solid ${BLUE}`, borderRadius: 7,
                fontSize: 11, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.04em", color: BLUE, textDecoration: "none", background: P.surface,
              }}>📋 Open my Whiteboard ↗</a>
            )}
          </div>
        )}
        {/* Community pages have no reports, so the line limit is the user's evaluation's. */}
        <div style={{ display: "grid", gridTemplateColumns: personal ? "1fr 1fr" : "1fr", gap: 6 }}>
          {personal && <div><span style={label}>Max eval lines</span><input type="number" min={2} max={80} value={layout.reportLines} onChange={(e) => set({ reportLines: Math.max(2, Math.min(80, +e.target.value || 2)) })} style={input} /></div>}
          <div><span style={label}>Note lines</span><input type="number" min={1} max={30} value={layout.notesLines} onChange={(e) => set({ notesLines: Math.max(1, Math.min(30, +e.target.value || 1)) })} style={input} /></div>
        </div>
        {!user && <div><span style={label}>Footer text</span><input value={layout.folio} onChange={(e) => set({ folio: e.target.value })} style={input} /></div>}
      </div>

      <div style={{ ...card, padding: 12 }}>
        {zoneList("side", "Sidebar (narrow column)")}
        {zoneList("main", "Main column")}
        {zoneList("off", "Not shown")}
        {onReset && (
          <button type="button" onClick={onReset} style={{
            width: "100%", marginTop: 4, padding: "6px 12px", fontWeight: 900, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.04em",
            border: `2px solid ${P.label}`, borderRadius: 7, cursor: "pointer", background: P.surface, color: P.label, fontFamily: P.font,
          }}>Reset to default</button>
        )}
      </div>
    </div>
  );
}
