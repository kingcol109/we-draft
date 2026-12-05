// src/components/AvatarPicker.jsx
//
// Profile → pick a profile picture (see UserAvatar.jsx for the shape):
// an NFL or college logo — Light (on white), Dark (dark logo on the team's
// color) or Alt (the alternate / throwback logo, on white) — or, under
// Other, the We-Draft.com badge or the NFL Draft logo. The King Cold picture shows
// only for the account allowed to use it (admins; firestore.rules enforces).
// Saves users/{uid}.avatar and updates the signed-in profile in place.
import { useMemo, useState } from "react";
import { doc, setDoc, deleteField } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import UserAvatar, { useAvatarCatalog, avatarLabel } from "./UserAvatar";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";

export default function AvatarPicker({ open, onClose, current, name, onSaved, isMobile }) {
  const { user, profile, patchProfile } = useAuth();
  const cat = useAvatarCatalog(open);
  const canKc = profile?.role === "admin";
  const [pick, setPick] = useState(current || null);
  const [tab, setTab] = useState(current?.kind === "cfb" ? "cfb" : ["wd", "kc", "draft"].includes(current?.kind) ? "other" : "nfl");
  // light | dark | alt — one switch.
  const [mode, setMode] = useState(current?.alt ? "alt" : current?.dark === false ? "light" : "dark");
  const alt = mode === "alt";
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  const nfl = useMemo(() => Object.entries(cat?.nfl || {}).map(([id, t]) => ({ id, label: `${t.City || ""} ${t.Team || ""}`.trim(), hasAlt: !!t.Logo2 }))
    .sort((a, b) => a.label.localeCompare(b.label)), [cat]);
  const cfb = useMemo(() => Object.keys(cat?.cfb || {}).sort((a, b) => a.localeCompare(b)).map((id) => ({ id, label: id, mascot: cat.cfb[id].Mascot || "", hasAlt: !!cat.cfb[id].Logo2 })), [cat]);
  // Alt mode lists only teams that have an alternate logo.
  const list = (tab === "nfl" ? nfl : cfb).filter((x) => !alt || x.hasAlt);
  const shown = q.trim() ? list.filter((x) => `${x.label} ${x.mascot || ""} ${x.id}`.toLowerCase().includes(q.trim().toLowerCase())) : list;

  if (!open) return null;
  const choose = (a) => { setPick(a); setMsg(""); };
  const isTeam = (a) => a && (a.kind === "nfl" || a.kind === "cfb");
  const teamPick = (id, kind, m) => (m === "alt" ? { kind, id, dark: false, alt: true } : { kind, id, dark: m === "dark" });
  const hasAltFor = (a) => !!(a && cat && (a.kind === "nfl" ? cat.nfl[a.id] : cat.cfb[a.id])?.Logo2);
  const changeMode = (m) => { setMode(m); if (isTeam(pick) && (m !== "alt" || hasAltFor(pick))) setPick(teamPick(pick.id, pick.kind, m)); };
  const seg = (opts, val, set) => (
    <div style={{ display: "flex", border: `2px solid ${BLUE}`, borderRadius: 10, overflow: "hidden", flexShrink: 0 }}>
      {opts.map(([v, label]) => (
        <button key={label} type="button" onClick={() => set(v)}
          style={{ border: "none", padding: "7px 11px", fontWeight: 900, fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", fontFamily: "inherit",
            background: val === v ? BLUE : "#fff", color: val === v ? "#fff" : BLUE }}>{label}</button>
      ))}
    </div>
  );

  const save = async (value) => {
    if (!user) return;
    setSaving(true); setMsg("");
    try {
      await setDoc(doc(db, "users", user.uid), { avatar: value || deleteField() }, { merge: true });
      patchProfile({ avatar: value || null });
      onSaved?.(value || null);
      onClose();
    } catch (e) {
      console.error("Save avatar error:", e);
      setMsg("Couldn't save — try again.");
    } finally { setSaving(false); }
  };

  const tabBtn = (key, label) => (
    <button key={key} type="button" onClick={() => { setTab(key); setQ(""); }}
      style={{ flex: 1, border: "none", borderRadius: 999, padding: "8px 6px", cursor: "pointer", fontFamily: "inherit", fontWeight: 900, fontSize: 12,
        letterSpacing: "0.06em", textTransform: "uppercase", background: tab === key ? BLUE : "transparent", color: tab === key ? "#fff" : "#526077" }}>
      {label}
    </button>
  );
  const tile = (a, label, key) => {
    const on = pick && pick.kind === a.kind && (pick.id || "") === (a.id || "") && !!pick.alt === !!a.alt;
    return (
      <button key={key} type="button" onClick={() => choose(a)} title={label}
        style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5, padding: "8px 4px", borderRadius: 12, cursor: "pointer", fontFamily: "inherit",
          border: `2px solid ${on ? GOLD : "transparent"}`, background: on ? "#fff8eb" : "transparent" }}>
        <UserAvatar avatar={a} size={isMobile ? 48 : 54} ring={on ? GOLD : "#e2e8f0"} ringWidth={2} />
        <span style={{ fontSize: 10, fontWeight: 800, color: "#334155", textAlign: "center", lineHeight: 1.15, maxWidth: 76, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
      </button>
    );
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Profile picture" onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(6,20,40,0.55)", display: "flex", alignItems: isMobile ? "flex-end" : "center", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: isMobile ? "100%" : 560, maxHeight: isMobile ? "88vh" : "84vh", display: "flex", flexDirection: "column", background: "#fff",
          borderRadius: isMobile ? "18px 18px 0 0" : 18, boxShadow: "0 20px 60px rgba(0,0,0,0.3)", overflow: "hidden", fontFamily: "'Arial Black', Arial, sans-serif" }}>
        {/* Preview */}
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 18px", background: "linear-gradient(120deg, #062a55, #0055a5)" }}>
          <UserAvatar avatar={pick} name={name} size={64} />
          <div style={{ minWidth: 0, flex: 1, color: "#fff" }}>
            <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.14em", color: GOLD }}>PROFILE PICTURE</div>
            <div style={{ fontSize: 17, fontWeight: 900, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pick ? avatarLabel(pick, cat) : "No picture"}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", width: 32, height: 32, borderRadius: "50%", fontSize: 18, cursor: "pointer" }}>×</button>
        </div>

        <div style={{ padding: "12px 14px 0" }}>
          <div style={{ display: "flex", background: "#e6ebf1", borderRadius: 999, padding: 4, gap: 2 }}>
            {tabBtn("nfl", "NFL")}{tabBtn("cfb", "College")}{tabBtn("other", "Other")}
          </div>
          {tab !== "other" && (
            <>
              <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center" }}>
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "nfl" ? "Search NFL teams" : "Search colleges"}
                  style={{ flex: 1, minWidth: 0, border: "2px solid #e2e8f0", borderRadius: 10, padding: "8px 10px", fontSize: isMobile ? 16 : 13, fontFamily: "Arial, sans-serif", fontWeight: 700, outline: "none" }} />
                {seg([["light", "Light"], ["dark", "Dark"], ["alt", "Alt"]], mode, changeMode)}
              </div>
            </>
          )}
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "10px 10px 6px" }}>
          {tab === "other" ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(84px, 1fr))", gap: 4 }}>
              {tile({ kind: "wd" }, "We-Draft.com", "wd")}
              {tile({ kind: "draft" }, "NFL Draft", "draft")}
              {canKc && tile({ kind: "kc" }, "King Cold", "kc")}
            </div>
          ) : !cat ? (
            <div style={{ textAlign: "center", color: "#94a3b8", fontSize: 13, padding: 24 }}>Loading teams…</div>
          ) : shown.length === 0 ? (
            <div style={{ textAlign: "center", color: "#94a3b8", fontSize: 13, padding: 24 }}>No teams match “{q}”.</div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(84px, 1fr))", gap: 4 }}>
              {shown.map((x) => tile(teamPick(x.id, tab, mode), tab === "nfl" ? x.label.split(" ").slice(-1)[0] : x.label, x.id))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "10px 14px", borderTop: "1px solid #eef2f6", paddingBottom: isMobile ? "calc(10px + env(safe-area-inset-bottom))" : 10 }}>
          {current && (
            <button type="button" disabled={saving} onClick={() => save(null)}
              style={{ background: "none", border: "none", color: "#c0392b", fontWeight: 800, fontSize: 12, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>Remove picture</button>
          )}
          {msg && <span style={{ color: "#c0392b", fontSize: 12, fontWeight: 700 }}>{msg}</span>}
          <button type="button" disabled={saving || !pick} onClick={() => save(pick)}
            style={{ marginLeft: "auto", background: BLUE, color: "#fff", border: `2px solid ${GOLD}`, borderRadius: 999, padding: "9px 22px", fontWeight: 900, fontSize: 13,
              letterSpacing: "0.06em", textTransform: "uppercase", cursor: saving || !pick ? "default" : "pointer", opacity: saving || !pick ? 0.55 : 1, fontFamily: "inherit" }}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
