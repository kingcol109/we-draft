// src/components/WelcomeSetup.jsx
//
// Right after an account is made (user, 2026-12-30): display name, picture
// and the weekly email. Opens over the page they're on (from AuthModal.jsx)
// instead of sending them to Settings — people often sign up halfway through
// something, like saving a mock draft. Everything here is in Settings too.
import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { loadEmailPrefs, saveWeekly, useWeeklyBox } from "../utils/emailPrefs";
import { saveDisplayName } from "../utils/displayName";
import AvatarPicker from "./AvatarPicker";
import UserAvatar from "./UserAvatar";
import WeeklyBox from "./WeeklyBox";
import { snoozeAccountNotice } from "./AccountNotice";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const label = { display: "block", fontSize: 13, fontWeight: 900, color: "#0b2545", marginBottom: 6 };

export default function WelcomeSetup() {
  const { user, profile, patchProfile, finishWelcome, signupWeekly } = useAuth();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  // What they chose on the sign-up form (undefined: loading, null: not asked).
  const [saved, setSaved] = useState(undefined);
  const box = useWeeklyBox(saved !== undefined, saved ?? null);
  const uid = user.uid;
  useEffect(() => {
    let alive = true;
    const fromForm = signupWeekly.current ? signupWeekly.current.weekly : null;
    loadEmailPrefs(uid).then((p) => alive && setSaved(p ? p.weekly === true : fromForm), () => alive && setSaved(fromForm));
    return () => { alive = false; };
  }, [uid, signupWeekly]);
  const isMobile = window.innerWidth < 768;
  const avatar = profile?.avatar || null;

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await saveDisplayName(user, name);
    if (r.error) { setError(r.error); setBusy(false); return; }
    patchProfile(r.fields);
    try { await saveWeekly(user, box.choice(), "welcome"); } catch (err) {
      console.error("Weekly email:", err);
      setError("Your name is saved, but your email choice isn't. Try again, or set it later in Settings."); setBusy(false); return;
    }
    finishWelcome();
  };
  const skip = () => { snoozeAccountNotice(); finishWelcome(); };

  // The picker sits lower than this window, so it takes its place.
  if (picking) return <AvatarPicker open onClose={() => setPicking(false)} current={avatar} name={name || user.email} isMobile={isMobile} />;
  return (
    <div style={{ position: "fixed", inset: "0 0 var(--wd-anchor, 0px) 0", zIndex: 99998, background: "rgba(0,0,0,.55)", backdropFilter: "blur(2px)", display: "flex", padding: 12, overflowY: "auto", fontFamily: "'Arial Black', Arial, sans-serif" }}>
      <form onSubmit={save} role="dialog" aria-modal="true" aria-label="Set up your profile" style={{ width: "100%", maxWidth: 440, margin: "auto", background: "#fff", borderRadius: 14, overflow: "hidden", boxShadow: "0 24px 80px rgba(0,0,0,.3)" }}>
        <div style={{ background: BLUE, borderBottom: `4px solid ${GOLD}`, padding: "22px 24px 18px", color: "#fff" }}>
          <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.15 }}>Welcome to We-Draft.com</div>
          <div style={{ fontSize: 14, fontWeight: 700, fontFamily: "Arial, sans-serif", color: "rgba(255,255,255,.85)", marginTop: 5 }}>Set up how you&apos;ll appear to everyone else.</div>
        </div>
        <div style={{ padding: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 20 }}>
            <UserAvatar avatar={avatar} name={(name || user.email || "?").trim()[0]?.toUpperCase()} size={64} ring="#e2e8f0" ringWidth={2} />
            <div>
              <button type="button" onClick={() => setPicking(true)} style={{ background: "#fff", color: BLUE, border: `2px solid ${BLUE}`, borderRadius: 8, padding: "9px 16px", fontWeight: 900, fontSize: 13, fontFamily: "inherit", cursor: "pointer" }}>{avatar ? "Change picture" : "Choose a picture"}</button>
              <div style={{ fontSize: 12.5, fontFamily: "Arial, sans-serif", color: "#667085", marginTop: 6 }}>Any NFL or college team logo.</div>
            </div>
          </div>
          <label style={label} htmlFor="wd-welcome-name">Display name</label>
          <input id="wd-welcome-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="nickname" aria-invalid={!!error}
            style={{ width: "100%", boxSizing: "border-box", border: `2px solid ${error ? "#c0392b" : "#cfd7e3"}`, borderRadius: 8, padding: "11px 14px", fontSize: 16, fontWeight: 600, fontFamily: "Arial, sans-serif" }} />
          <div role={error ? "alert" : undefined} style={{ fontSize: 12.5, fontFamily: "Arial, sans-serif", fontWeight: error ? 700 : 400, color: error ? "#c0392b" : "#667085", margin: "6px 0 18px" }}>{error || "At least 6 characters. You can change it later."}</div>
          <WeeklyBox box={box} style={{ marginBottom: 20 }} />
          <button type="submit" disabled={busy || saved === undefined} style={{ width: "100%", padding: 13, borderRadius: 8, background: BLUE, color: "#fff", border: `2px solid ${GOLD}`, fontWeight: 900, fontSize: 15, fontFamily: "inherit", cursor: "pointer", opacity: busy ? 0.7 : 1 }}>{busy ? "Saving…" : "Save and continue"}</button>
          <button type="button" onClick={skip} disabled={busy} style={{ display: "block", margin: "14px auto 0", background: "none", border: 0, color: "#667085", fontWeight: 700, fontSize: 13, fontFamily: "Arial, sans-serif", cursor: "pointer", textDecoration: "underline" }}>Skip for now</button>
        </div>
      </form>
    </div>
  );
}
