// src/components/AdminUniverseTeams.jsx — Admin → Branding → Teams → WFL / WCAA (user, 2026-12-15): the fictional
// universe's teams. Every NFL team has a WFL counterpart and every FBS school a WCAA one (src/utils/universeTeams.js);
// each starts from the real team's colors and conference and gets its own name, place and abbreviation. Colors
// you don't touch keep following the real team. Logos: Logo, Logo (Dark), Alternate Logo 1–3 — image links to our
// own art (never the real team's logos); until there's one, the badge is drawn from the colors and the abbreviation.
import { useEffect, useMemo, useState } from "react";
import { doc, setDoc, updateDoc, FieldPath, deleteField, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { UNIVERSE, LOGO_FIELDS, loadUniverse, resolveTeam, displayName, isHex } from "../utils/universeTeams";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const input = { width: "100%", boxSizing: "border-box", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 10px", fontWeight: 700, fontSize: "13px", outline: "none" };
const label = { fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" };
const chip = (on) => ({ padding: "5px 12px", fontWeight: 800, fontSize: "12px", borderRadius: "999px", cursor: "pointer", border: "2px solid " + BLUE, background: on ? BLUE : "#fff", color: on ? "#fff" : BLUE });

// the team's badge: its logo once it has one (dark: the dark version, for dark / team-color fills), else drawn
// from its colors and abbreviation (never the real team's logo)
export function UniverseBadge({ team, size = 40, dark = false }) {
  const src = dark ? team.LogoDark || team.Logo : team.Logo;
  if (src) return <img src={src} alt="" style={{ flexShrink: 0, width: size, height: size, objectFit: "contain" }} />;
  const ab = (team.abbreviation || "?").slice(0, 4);
  return (
    <div style={{ flexShrink: 0, width: size, height: size, borderRadius: size * 0.2, background: team.Color1, border: `${Math.max(2, size / 14)}px solid ${team.Color2}`, display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box" }}>
      <span style={{ color: team.Color3 || "#fff", fontWeight: 900, fontSize: size * (ab.length > 3 ? 0.24 : 0.3), letterSpacing: "0.02em" }}>{ab}</span>
    </div>
  );
}

export default function AdminUniverseTeams({ league }) {
  const U = UNIVERSE[league];
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [conf, setConf] = useState("");
  const [unnamedOnly, setUnnamedOnly] = useState(false);
  const [sel, setSel] = useState(null);     // base id
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { loadUniverse(league).then(setData).catch((e) => setErr(e.message)); }, [league]);

  const teams = useMemo(() => (data ? data.bases.map((b) => resolveTeam(league, b, data.overrides[b.id] || {})).sort((a, b) => a.basedOn.localeCompare(b.basedOn)) : []), [data, league]);
  const confs = useMemo(() => [...new Set(teams.map((t) => t.conference).filter(Boolean))].sort(), [teams]);
  const shown = teams.filter((t) => {
    if (conf && t.conference !== conf) return false;
    if (unnamedOnly && t.named) return false;
    const s = q.trim().toLowerCase();
    return !s || [t.basedOn, t.location, t.name, t.abbreviation, t.conference].some((x) => (x || "").toLowerCase().includes(s));
  });
  const named = teams.filter((t) => t.named).length;

  const pick = (id) => {
    setSel(id); setMsg("");
    const ov = data.overrides[id] || {};
    const f = { Location: ov.Location || "", Name: ov.Name || "", Abbreviation: ov.Abbreviation || "", Conference: ov.Conference || "", Color1: ov.Color1 || "", Color2: ov.Color2 || "", Color3: ov.Color3 || "" };
    LOGO_FIELDS.forEach(({ key }) => { f[key] = ov[key] || ""; });
    setForm(f);
  };
  const base = sel && data ? data.bases.find((b) => b.id === sel) : null;
  const live = base && form ? resolveTeam(league, base, form) : null;

  const save = async () => {
    if (!base) return;
    const entry = {};
    Object.entries(form).forEach(([k, v]) => {
      const x = (v || "").trim();
      if (!x) return;
      if (/^Color/.test(k)) { if (isHex(x) && (k === "Color3" || x.toLowerCase() !== String(base[k] || "").toLowerCase())) entry[k] = x.toLowerCase(); return; }
      if (k === "Conference" && x === base.conference) return;
      entry[k] = k === "Abbreviation" ? x.toUpperCase() : x;
    });
    setSaving(true); setMsg("");
    try {
      const ref = doc(db, "config", U.configDoc);
      const value = Object.keys(entry).length ? entry : deleteField();
      try { await updateDoc(ref, new FieldPath("teams", base.id), value, "updatedAt", serverTimestamp()); }
      catch (e) {
        if (e.code !== "not-found") throw e;
        await setDoc(ref, { teams: Object.keys(entry).length ? { [base.id]: entry } : {}, updatedAt: serverTimestamp() });
      }
      setData((d) => { const o = { ...d.overrides }; if (Object.keys(entry).length) o[base.id] = entry; else delete o[base.id]; return { ...d, overrides: o }; });
      setMsg("Saved.");
    } catch (e) { setMsg(`Failed: ${e.message}`); }
    finally { setSaving(false); }
  };

  if (err) return <div style={{ color: "#c0392b", fontWeight: 700 }}>Couldn't load the {U.label}: {err}</div>;
  if (!data) return <div style={{ color: "#999", fontWeight: 700 }}>Loading the {U.label}…</div>;

  const colorRow = (k, title) => {
    const baseC = k === "Color3" ? "#ffffff" : base[k] || "";
    const cur = form[k] || "";
    const eff = live[k];
    const changed = isHex(cur) && cur.toLowerCase() !== String(baseC).toLowerCase();
    return (
      <div key={k} style={{ marginBottom: "10px" }}>
        <div style={label}>{title}</div>
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <input type="color" value={isHex(eff) ? eff : "#000000"} onChange={(e) => setForm({ ...form, [k]: e.target.value })} style={{ width: "40px", height: "36px", flexShrink: 0, border: "2px solid #ddd", borderRadius: "6px", padding: "2px", cursor: "pointer", background: "#fff" }} />
          <input value={cur} onChange={(e) => setForm({ ...form, [k]: e.target.value })} placeholder={baseC ? `${baseC} (${k === "Color3" ? "default" : U.basedOn + "'s"})` : "#000000"} style={{ ...input, flex: 1 }} />
          {changed && <button onClick={() => setForm({ ...form, [k]: "" })} title={`back to ${baseC}`} style={{ flexShrink: 0, border: "2px solid #ddd", background: "#fff", borderRadius: "6px", padding: "7px 8px", fontWeight: 900, fontSize: "11px", cursor: "pointer", color: "#666" }}>↺ {k === "Color3" ? "Default" : U.basedOn}</button>}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 420px", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>{U.label} Teams</div>
          <div style={{ color: "#fff", fontSize: "12px", fontWeight: 700 }}>one for every {U.basedOn} team · {named} of {teams.length} named</div>
        </div>
        <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee", display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${U.label} name or the ${U.basedOn} team…`} style={{ ...input, flex: 1, minWidth: "220px" }} />
          <select value={conf} onChange={(e) => setConf(e.target.value)} style={{ ...input, width: "auto" }}>
            <option value="">All conferences</option>
            {confs.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <button style={chip(unnamedOnly)} onClick={() => setUnnamedOnly((x) => !x)}>Unnamed only</button>
        </div>
        <div style={{ maxHeight: "640px", overflowY: "auto" }}>
          <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>{shown.length} team{shown.length !== 1 ? "s" : ""}</div>
          {shown.map((t) => (
            <div key={t.id} onClick={() => pick(t.id)} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px 14px", cursor: "pointer", background: sel === t.id ? "#eaf1ff" : "#fff", borderLeft: `4px solid ${sel === t.id ? BLUE : "transparent"}`, borderBottom: "1px solid #f0f0f0" }}>
              <UniverseBadge team={t} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: "13px", color: t.named ? BLUE : "#999", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{displayName(t)}</div>
                <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", marginTop: "2px" }}>based on {t.basedOn}{t.conference ? ` · ${t.conference}` : ""}{t.colorsChanged ? " · colors tweaked" : ""}</div>
              </div>
              <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                {["Color1", "Color2", "Color3"].map((k) => <div key={k} title={`${k}: ${t[k]}`} style={{ width: "16px", height: "16px", borderRadius: "50%", background: t[k], border: "1px solid rgba(0,0,0,0.15)" }} />)}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px", color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          {live ? displayName(live) : "Select a team"}
        </div>
        {!live ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Pick a team to name its {U.label} counterpart. It starts with the {U.basedOn} team's colors — change any of them, or leave them to follow the real team.
          </div>
        ) : (
          <div style={{ padding: "16px" }}>
            <div style={{ borderRadius: "10px", overflow: "hidden", border: "2px solid #eee", marginBottom: "16px" }}>
              <div style={{ background: live.Color1, padding: "20px 16px", display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
                <UniverseBadge team={{ ...live, Color1: live.Color2, Color2: live.Color3, Color3: live.Color1 }} size={64} dark />
                <div style={{ color: live.Color3, fontWeight: 900, fontSize: "15px", textTransform: "uppercase", letterSpacing: "0.06em", textAlign: "center" }}>{displayName(live)}</div>
              </div>
              <div style={{ height: "6px", background: live.Color2 }} />
            </div>
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#888", marginBottom: "12px" }}>Based on the {base.label} ({U.basedOn}{base.conference ? ` · ${base.conference}` : ""})</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
              <div><div style={label}>{league === "wfl" ? "City" : "School / place"}</div><input value={form.Location} onChange={(e) => setForm({ ...form, Location: e.target.value })} placeholder={league === "wfl" ? "City" : "School"} style={input} /></div>
              <div><div style={label}>{league === "wfl" ? "Team name" : "Mascot"}</div><input value={form.Name} onChange={(e) => setForm({ ...form, Name: e.target.value })} placeholder={league === "wfl" ? "Team name" : "Mascot"} style={input} /></div>
              <div><div style={label}>Abbreviation</div><input value={form.Abbreviation} onChange={(e) => setForm({ ...form, Abbreviation: e.target.value.toUpperCase().slice(0, 4) })} placeholder="ABC" style={input} /></div>
              <div><div style={label}>Conference</div><input value={form.Conference} onChange={(e) => setForm({ ...form, Conference: e.target.value })} placeholder={base.conference || "Conference"} style={input} /></div>
            </div>
            {colorRow("Color1", "Primary color")}
            {colorRow("Color2", "Secondary color")}
            {colorRow("Color3", "Accent / text color")}
            <div style={{ ...label, marginTop: "16px", color: BLUE }}>Logos</div>
            {LOGO_FIELDS.map((f) => {
              const v = form[f.key] || "";
              return (
                <div key={f.key} style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "10px" }}>
                  <div title={f.dark ? "on a dark background" : "on a light background"} style={{ flexShrink: 0, width: "48px", height: "48px", borderRadius: "8px", border: "2px solid #ddd", background: f.dark ? "#111827" : "#fff", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                    {v ? <img src={v} alt="" style={{ width: "85%", height: "85%", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} onLoad={(e) => { e.currentTarget.style.display = ""; }} /> : <span style={{ fontSize: "10px", fontWeight: 900, color: f.dark ? "#556" : "#ccc" }}>—</span>}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ ...label, marginBottom: "3px" }}>{f.label}{f.hint ? <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 700 }}> · {f.hint}</span> : null}</div>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <input value={v} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} placeholder="https://… image link" style={{ ...input, flex: 1, fontSize: "12px" }} />
                      {v && <button onClick={() => setForm({ ...form, [f.key]: "" })} title="remove" style={{ flexShrink: 0, border: "2px solid #ddd", background: "#fff", borderRadius: "6px", padding: "0 9px", fontWeight: 900, cursor: "pointer", color: "#999" }}>×</button>}
                    </div>
                  </div>
                </div>
              );
            })}
            <div style={{ display: "flex", gap: "10px", alignItems: "center", marginTop: "14px" }}>
              <button onClick={save} disabled={saving} style={{ background: BLUE, color: "#fff", border: "none", borderRadius: "8px", padding: "10px 18px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", cursor: "pointer" }}>{saving ? "Saving…" : "Save"}</button>
              <span style={{ fontSize: "12px", fontWeight: 700, color: msg.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>{msg}</span>
            </div>
            <div style={{ fontSize: "11px", color: "#999", fontWeight: 700, marginTop: "10px" }}>Empty fields follow the {U.basedOn} team (colors, conference). Logos are our own art only — never the real team's; no dark logo uses the regular one, no logo draws a badge from the colors.</div>
          </div>
        )}
      </div>
    </div>
  );
}
