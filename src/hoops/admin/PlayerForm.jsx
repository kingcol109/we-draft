// src/hoops/admin/PlayerForm.jsx — every field of a player: editing one, or
// adding one by hand (an international league with no feed).
import { useState } from "react";
import { CLASSES, POSITIONS, heightText, parseHeight } from "../lib/constants";
import { Notice } from "../kit";

export function PositionPicker({ value = [], onChange, label = "Positions" }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", gap: 4 }}>
      {POSITIONS.map((x) => { const at = value.indexOf(x); return <button type="button" key={x} aria-pressed={at >= 0} onClick={() => onChange(at >= 0 ? value.filter((v) => v !== x) : [...value, x])} className={`hp-pill${at >= 0 ? " on" : ""}`} style={{ padding: "5px 10px", fontSize: 12 }}>{x}{value.length > 1 && at >= 0 ? <sup> {at + 1}</sup> : null}</button>; })}
    </div>
  );
}
const ht = (n) => (n ? heightText(n).replace('"', "") : "");
export default function PlayerForm({ player, onSave, onCancel, saveLabel = "Save player", children }) {
  const [f, setF] = useState(() => ({ Positions: [], Eligible: CLASSES[0], Live: true, ...player, Height: ht(player?.Height), Wingspan: ht(player?.Wingspan) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e });
  const submit = async (e) => {
    e.preventDefault();
    const Height = parseHeight(f.Height);
    const Wingspan = parseHeight(f.Wingspan);
    if (!f.First?.trim() || !f.Last?.trim()) return setError("Enter a first and last name.");
    if (!f.Positions.length) return setError("Pick at least one position.");
    if (f.Height && !Height) return setError("Write height like 6'7.");
    if (f.Wingspan && !Wingspan) return setError("Write wingspan like 7'1.");
    if (f.Birthday && !/^\d{4}-\d{2}-\d{2}$/.test(f.Birthday)) return setError("Birthday needs a full date.");
    setBusy(true); setError("");
    const trimmed = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
    try { await onSave({ ...trimmed, Height, Wingspan, Weight: Number(f.Weight) || null }); }
    catch (err) { console.error(err); setError(err.message?.includes("permission") ? "You don't have access to save that." : "That didn't save. Try again."); setBusy(false); }
    return undefined;
  };
  const field = (k, label, props) => <label key={k}><span className="hp-label">{label}</span><input className="hp-input" value={f[k] ?? ""} onChange={set(k)} {...props} /></label>;
  return (
    <form onSubmit={submit} style={{ padding: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        {field("First", "First name")}{field("Last", "Last name")}
        <label><span className="hp-label">Draft class</span><select className="hp-input" value={f.Eligible} onChange={set("Eligible")}>{CLASSES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <div><span className="hp-label">Positions, main one first</span><PositionPicker value={f.Positions} onChange={set("Positions")} /></div>
        {field("Height", "Height", { placeholder: "6'7" })}{field("Weight", "Weight (lbs)", { inputMode: "numeric" })}{field("Wingspan", "Wingspan", { placeholder: "7'1" })}{field("Birthday", "Birthday", { type: "date" })}
        {field("School", "School or team")}{field("League", "League", { placeholder: "NCAA, ACB, LNB…" })}{field("Class", "Year in school")}{field("Jersey", "Jersey")}
        {field("Hometown", "Hometown")}{field("Country", "Country")}{field("HighSchool", "High school")}{field("Headshot", "Headshot image link", { type: "url" })}
        {field("SchoolLogo", "Team logo link", { type: "url" })}{field("SchoolLogoDark", "Team logo for dark backgrounds", { type: "url" })}
        <label><span className="hp-label">Team color</span><input className="hp-input" type="color" style={{ height: 40, padding: 4 }} value={/^#[0-9a-f]{6}$/i.test(f.Color1 || "") ? f.Color1 : "#0055a5"} onChange={set("Color1")} /></label>
      </div>
      <div style={{ display: "flex", gap: 20, margin: "14px 0" }}><label style={{ fontWeight: 700 }}><input type="checkbox" checked={!!f.International} onChange={set("International")} /> International</label><label style={{ fontWeight: 700 }}><input type="checkbox" checked={f.Live !== false} onChange={set("Live")} /> Show on the board</label></div>
      <Notice>{error}</Notice>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><button className="hp-btn orange" disabled={busy}>{busy ? "Saving…" : saveLabel}</button>{onCancel && <button type="button" className="hp-btn ghost" onClick={onCancel}>Cancel</button>}{children}</div>
    </form>
  );
}
