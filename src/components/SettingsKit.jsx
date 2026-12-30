// src/components/SettingsKit.jsx — the Settings tab's pieces
// (profileHub/SettingsTab.jsx): full-width cards of rows, what it is on the
// left and its control on the right (stacked on phones).
export const BLUE = "#0055a5";
const NAVY = "#0b2545";

export function Section({ title, children }) {
  return (
    <section style={{ background: "#fff", borderRadius: 14, border: "1px solid #e6ebf2", boxShadow: "0 4px 16px rgba(15,27,45,.08)", marginBottom: 18, overflow: "hidden" }}>
      <h2 className="wd-set-title" style={{ margin: 0, fontSize: 16, fontWeight: 900, color: NAVY, background: "#f5f7fb", borderBottom: "1px solid #e6ebf2" }}>{title}</h2>
      <div className="wd-set-rows">{children}</div>
    </section>
  );
}
export function Row({ title, note, children, inline = false }) {
  return (
    <div className={`wd-set-row${inline ? " wd-set-inline" : ""}`}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14.5, fontWeight: 900, color: NAVY }}>{title}</div>
        {note && <div style={{ fontSize: 13, fontFamily: "Arial, sans-serif", color: "#667085", lineHeight: 1.45, marginTop: 3 }}>{note}</div>}
      </div>
      <div className="wd-set-control">{children}</div>
    </div>
  );
}
// Once, around the sections.
export const SettingsCss = () => (
  <style>{`
    .wd-set-title { padding: 15px 24px; }
    .wd-set-row { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 32px; align-items: center; padding: 18px 24px; }
    .wd-set-row + .wd-set-row { border-top: 1px solid #edf1f6; }
    .wd-set-inline { grid-template-columns: minmax(0, 1fr) auto; }
    @media (max-width: 767px) {
      .wd-set-title { padding: 14px 16px; }
      .wd-set-row { grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 16px; }
      .wd-set-inline { grid-template-columns: minmax(0, 1fr) auto; gap: 16px; }
    }
  `}</style>
);
export function Switch({ on, label, onClick, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} onClick={onClick} disabled={disabled}
      style={{ position: "relative", display: "block", width: 48, height: 28, padding: 0, border: 0, borderRadius: 999, background: on ? "#22a559" : "#c3ccd8", transition: "background .18s", cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.6 : 1 }}>
      <span aria-hidden="true" style={{ position: "absolute", top: 3, left: on ? 23 : 3, width: 22, height: 22, borderRadius: "50%", background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,.25)", transition: "left .18s" }} />
    </button>
  );
}
export const Note = ({ ok, children }) => (
  <div role={ok ? "status" : "alert"} style={{ fontSize: 13, fontWeight: 700, fontFamily: "Arial, sans-serif", color: ok ? "#1a7f37" : "#c0392b", marginTop: 8 }}>{children}</div>
);
