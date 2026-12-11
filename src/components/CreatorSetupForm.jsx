// src/components/CreatorSetupForm.jsx — a creator's own profile (user,
// 2026-12-10): socials, their color scheme, and the shirt when theirs comes
// with one. Name and picture are their normal We-Draft.com username and
// profile picture — no separate creator ones (user, 2026-12-11). The same form is the setup prompt after they
// join (setup: saves done → users.creatorSetupAt) and Profile → Creator
// profile any time after. Saves through server/creators.js saveOwnProfile,
// which keeps /creators and their name's hover card in step.
import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { VerifiedCardBody, VERIFIED_CARD_STYLE } from "./VerifiedNameBadge";
import { myCreator, saveCreator, SOCIAL_LINKS, SHIRT_SIZES, CREATOR_THEMES } from "../utils/creators";

const BLUE = "#0055a5";
const NAVY = "#0b2545";
const BODY = "Arial, sans-serif";
const input = { width: "100%", boxSizing: "border-box", border: "2px solid #e2e8f0", borderRadius: 10, padding: "9px 11px", fontSize: 14, fontFamily: BODY, fontWeight: 700, outline: "none", color: "#0f1b2d", background: "#fff" };
const label = { fontSize: 11, fontWeight: 900, letterSpacing: ".08em", color: "#526077", textTransform: "uppercase", marginBottom: 4, fontFamily: BODY };
const hint = { fontSize: 12, color: "#64748b", fontFamily: BODY, fontWeight: 700, marginTop: 4 };
const btn = (primary) => ({
  border: primary ? "none" : `2px solid ${BLUE}`, background: primary ? BLUE : "#fff", color: primary ? "#fff" : BLUE,
  borderRadius: 999, padding: "10px 18px", fontWeight: 900, fontSize: 13, letterSpacing: ".04em", cursor: "pointer", fontFamily: BODY,
});

export default function CreatorSetupForm({ setup = false, onDone, onLater }) {
  const { patchProfile, profile } = useAuth();
  const [me, setMe] = useState(null);
  const [err, setErr] = useState("");
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");

  useEffect(() => {
    myCreator().then((m) => {
      setMe(m);
      setForm({ socials: { ...m.socials }, theme: m.theme || null, shirt: m.shirt ? { size: "", name: "", line1: "", line2: "", city: "", state: "", zip: "", ...m.shirt } : null });
    }).catch((e) => setErr(e.message));
  }, []);

  if (err && !me) return <div style={{ color: "#b91c1c", fontFamily: BODY, fontWeight: 700 }}>{err}</div>;
  if (!me || !form) return <div style={{ color: "#94a3b8", fontFamily: BODY, fontWeight: 700 }}>Loading…</div>;

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const shirtLocked = me.shirt && ["shipped", "delivered"].includes(me.shirt.status);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(""); setSaved("");
    try {
      const body = { socials: form.socials, theme: form.theme, ...(form.shirt && !shirtLocked ? { shirt: form.shirt } : {}), ...(setup ? { done: true } : {}) };
      const r = await saveCreator(body);
      if (r.profile) patchProfile(r.profile);
      setSaved("Saved.");
      if (onDone) onDone();
    } catch (er) { setErr(er.message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <div style={label}>Socials (handle or link)</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
          {SOCIAL_LINKS.map((s) => (
            <input key={s.key} style={input} value={form.socials[s.key] || ""} onChange={(e) => set("socials", { ...form.socials, [s.key]: e.target.value })} placeholder={s.label} />
          ))}
        </div>
        <div style={hint}>Shown on a card wherever your verified name appears.</div>
      </div>

      <ThemePicker value={form.theme} onChange={(t) => set("theme", t)} />

      {/* Live: the card that opens on their name, as they edit. */}
      <div>
        <div style={label}>Your card</div>
        <div style={{ background: "#eef2f7", borderRadius: 12, padding: 16, display: "flex", justifyContent: "center" }}>
          <div style={{ ...VERIFIED_CARD_STYLE, maxWidth: "100%" }}>
            <VerifiedCardBody name={profile?.username || me.username}
              socials={{ ...form.socials, avatar: profile?.avatar || null, username: profile?.username || me.username, creator: true, theme: form.theme }} />
          </div>
        </div>
        <div style={hint}>What people see when they hover or tap your name. Your name and picture come from your profile.</div>
      </div>

      {form.shirt && (
        <div style={{ border: "1px solid #fde68a", background: "#fffbeb", borderRadius: 12, padding: 12 }}>
          <div style={{ ...label, color: "#a16207" }}>Your free We-Draft.com tee</div>
          {shirtLocked ? (
            <div style={{ fontFamily: BODY, fontSize: 13, fontWeight: 700 }}>It's {me.shirt.status === "delivered" ? "been delivered" : "on its way"}{me.shirt.tracking ? ` — tracking ${me.shirt.tracking}` : ""}.</div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
              <select style={input} value={form.shirt.size || ""} onChange={(e) => set("shirt", { ...form.shirt, size: e.target.value })}>
                <option value="">Size</option>
                {SHIRT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              {[["name", "Name"], ["line1", "Street"], ["line2", "Apt (optional)"], ["city", "City"], ["state", "State (2 letters)"], ["zip", "ZIP"]].map(([k, l]) => (
                <input key={k} style={input} value={form.shirt[k] || ""} onChange={(e) => set("shirt", { ...form.shirt, [k]: e.target.value })} placeholder={l} />
              ))}
            </div>
          )}
          {!shirtLocked && <div style={hint}>US addresses only. Leave it blank to fill in later.</div>}
        </div>
      )}

      {err && <div style={{ color: "#b91c1c", fontFamily: BODY, fontWeight: 700, fontSize: 13 }}>{err}</div>}
      {saved && !setup && <div style={{ color: "#15803d", fontFamily: BODY, fontWeight: 700, fontSize: 13 }}>{saved}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="submit" style={btn(true)} disabled={busy}>{busy ? "Saving…" : setup ? "Save and finish" : "Save"}</button>
        {onLater && <button type="button" style={btn(false)} onClick={onLater}>Later</button>}
      </div>
    </form>
  );
}

// Their color theme: a base and a corner color — their name's hover card
// and the default colors of their Plus → Creator graphics.
function ThemePicker({ value, onChange }) {
  const t = value || null;
  const sw = (bg, on) => ({ width: 30, height: 30, borderRadius: "50%", border: 0, padding: 0, cursor: "pointer", background: bg, boxShadow: on ? `0 0 0 2px #fff, 0 0 0 4px ${NAVY}` : "inset 0 0 0 1px rgba(0,0,0,.15)" });
  const custom = (k) => (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: BODY, fontWeight: 800, fontSize: 12.5, color: "#334155", cursor: "pointer" }}>
      <span style={{ position: "relative", ...sw(t?.[k] || "#cbd5e1", false) }}>
        <input type="color" value={t?.[k] || (k === "base" ? "#0a3a6e" : "#f6a21d")} onChange={(e) => onChange({ base: t?.base || "#0a3a6e", corner: t?.corner || "#f6a21d", [k]: e.target.value })}
          style={{ position: "absolute", inset: 0, opacity: 0, width: "100%", height: "100%", cursor: "pointer" }} />
      </span>
      {k === "base" ? "Base color" : "Accent color"}
    </label>
  );
  return (
    <div>
      <div style={label}>Your colors</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" title="None (We-Draft.com default)" onClick={() => onChange(null)} style={{ ...sw("#fff", !t), boxShadow: !t ? `0 0 0 2px #fff, 0 0 0 4px ${NAVY}` : "inset 0 0 0 2px #cbd5e1", color: "#94a3b8", fontWeight: 900, fontFamily: BODY }}>∅</button>
        {CREATOR_THEMES.map((p) => (
          <button key={p.label} type="button" title={p.label} aria-label={p.label} onClick={() => onChange({ base: p.base, corner: p.corner })}
            style={sw(`radial-gradient(circle at 78% 22%, ${p.corner} 0 32%, ${p.base} 34%)`, t && t.base === p.base && t.corner === p.corner)} />
        ))}
      </div>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center", marginTop: 10 }}>
        {custom("base")}
        {custom("corner")}
      </div>
      <div style={hint}>Your verified name's card uses these, and they're the starting colors for your graphics in We-Draft+ → Creator.</div>
    </div>
  );
}
