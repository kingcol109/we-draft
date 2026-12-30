// src/components/profileHub/SettingsTab.jsx
//
// Profile → Settings (pages/UserProfile.js): full-width cards, one setting a
// row (user, 2026-12-30: the old narrow column on the left felt lopsided).
// onPickPicture opens the page's own AvatarPicker; onName: the saved name.
import { useEffect, useState } from "react";
import { addDoc, collection, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import { isCreator } from "../../utils/creators";
import { hasBannedWord, saveDisplayName } from "../../utils/displayName";
import CreatorSetupForm from "../CreatorSetupForm";
import { BLUE, Note, Row, Section, SettingsCss } from "../SettingsKit";
import SiteUpdatesToggle from "../SiteUpdatesToggle";
import UserAvatar from "../UserAvatar";
import WeeklyEmailToggle from "../WeeklyEmailToggle";

const field = { width: "100%", boxSizing: "border-box", border: "2px solid #cfd7e3", borderRadius: 8, padding: "10px 12px", fontSize: 16, fontWeight: 600, fontFamily: "Arial, sans-serif", color: "#1b2533", background: "#fff" };
const btn = (primary) => ({ border: `2px solid ${BLUE}`, borderRadius: 8, padding: "10px 18px", background: primary ? BLUE : "#fff", color: primary ? "#fff" : BLUE, fontWeight: 900, fontSize: 13.5, fontFamily: "inherit", cursor: "pointer", whiteSpace: "nowrap" });
const stack = { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10 };

function NameRow({ onName }) {
  const { user, profile, patchProfile } = useAuth();
  const [name, setName] = useState(profile?.username || "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const r = await saveDisplayName(user, name);
    setBusy(false);
    if (r.error) { setMsg({ text: r.error }); return; }
    patchProfile(r.fields);
    onName(r.fields.username);
    setMsg({ ok: true, text: "Saved." });
  };
  return (
    <Row title="Display name" note="What everyone sees on your grades, picks and posts.">
      <form onSubmit={save} style={{ display: "flex", gap: 10 }}>
        <input aria-label="Display name" value={name} onChange={(e) => { setName(e.target.value); setMsg(null); }} maxLength={40} style={{ ...field, flex: 1, minWidth: 0 }} />
        <button type="submit" disabled={busy} style={btn(true)}>{busy ? "Saving…" : "Save"}</button>
      </form>
      {msg && <Note ok={msg.ok}>{msg.text}</Note>}
    </Row>
  );
}

function EmailRow() {
  const { user, emailUnconfirmed, resendConfirmation, checkConfirmed } = useAuth();
  const [state, setState] = useState(""); // "" | busy | sent | failed
  useEffect(() => {
    if (state !== "sent") return undefined;
    const check = () => { checkConfirmed().catch(() => {}); };
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [state, checkConfirmed]);
  const send = async () => {
    setState("busy");
    try { await resendConfirmation(); setState("sent"); } catch (e) { console.error("Confirmation email:", e); setState("failed"); }
  };
  return (
    <Row title="Email" note="The address you sign in with.">
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px 14px", fontFamily: "Arial, sans-serif", fontSize: 15, fontWeight: 700, color: "#1b2533" }}>
        <span style={{ overflowWrap: "anywhere" }}>{user.email}</span>
        <span style={{ fontSize: 13, color: emailUnconfirmed ? "#9a5b00" : "#1a7f37" }}>{emailUnconfirmed ? "Not confirmed" : "Confirmed"}</span>
        {emailUnconfirmed && state !== "sent" && <button type="button" onClick={send} disabled={state === "busy"} style={{ ...btn(false), padding: "7px 14px" }}>Send link</button>}
      </div>
      {emailUnconfirmed && state === "sent" && <Note ok>We sent you a link. Click it and you&apos;re done.</Note>}
      {state === "failed" && <Note>Couldn&apos;t send it. Try again in a few minutes.</Note>}
    </Row>
  );
}

// Verified users: shown on the hover card by their name (VerifiedNameBadge.js,
// which takes a handle or a full link).
function SocialRow() {
  const { user, profile, patchProfile } = useAuth();
  const [links, setLinks] = useState({ youtube: profile?.youtube || "", x: profile?.x || "", instagram: profile?.instagram || "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const f = Object.fromEntries(Object.entries(links).map(([k, v]) => [k, v.trim()]));
    try { await setDoc(doc(db, "users", user.uid), f, { merge: true }); patchProfile(f); setMsg({ ok: true, text: "Saved." }); } catch (err) {
      console.error("Save socials error:", err); setMsg({ text: "Couldn't save. Try again." });
    }
    setBusy(false);
  };
  return (
    <Row title="Social links" note="Shown when someone hovers over your verified name. Leave any blank to hide it.">
      <form onSubmit={save} style={stack}>
        {[["youtube", "YouTube handle"], ["x", "X handle"], ["instagram", "Instagram handle"]].map(([k, l]) => (
          <input key={k} aria-label={l} placeholder={l} value={links[k]} onChange={(e) => setLinks({ ...links, [k]: e.target.value })} style={field} />
        ))}
        <button type="submit" disabled={busy} style={btn(true)}>{busy ? "Saving…" : "Save links"}</button>
      </form>
      {msg && <Note ok={msg.ok}>{msg.text}</Note>}
    </Row>
  );
}

// A form that opens in its row: Request a player, Report an issue.
function HelpRow({ title, note, open: openLabel, fields, submit, check, thanks }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const send = async (e) => {
    e.preventDefault();
    const vals = Object.fromEntries(fields.map((f) => [f.key, (v[f.key] || "").trim()]));
    const problem = Object.values(vals).some((x) => !x) ? "Please fill this in first." : check?.(vals);
    if (problem) { setMsg({ text: problem }); return; }
    setBusy(true); setMsg(null);
    try { await submit(vals); setV({}); setOpen(false); setMsg({ ok: true, text: thanks }); } catch (err) {
      console.error(title, err); setMsg({ text: "Couldn't send that. Try again." });
    }
    setBusy(false);
  };
  return (
    <Row title={title} note={note}>
      {!open ? <button type="button" onClick={() => { setOpen(true); setMsg(null); }} style={btn(false)}>{openLabel}</button> : (
        <form onSubmit={send} style={stack}>
          {fields.map((f) => {
            const props = { "aria-label": f.label, placeholder: f.label, value: v[f.key] || "", onChange: (e) => setV({ ...v, [f.key]: e.target.value }) };
            return f.long ? <textarea key={f.key} {...props} rows={4} style={{ ...field, resize: "vertical" }} /> : <input key={f.key} {...props} style={field} />;
          })}
          <div style={{ display: "flex", gap: 10 }}>
            <button type="submit" disabled={busy} style={btn(true)}>{busy ? "Sending…" : "Send"}</button>
            <button type="button" onClick={() => { setOpen(false); setMsg(null); }} style={btn(false)}>Cancel</button>
          </div>
        </form>
      )}
      {msg && <Note ok={msg.ok}>{msg.text}</Note>}
    </Row>
  );
}

export default function SettingsTab({ avatar, initial, verified, onPickPicture, onName }) {
  const { user, profile, logout } = useAuth();
  const creator = isCreator(profile);
  return (
    <div>
      <SettingsCss />
      <Section title="Your profile">
        <Row title="Picture" note="Any NFL or college team logo, or the We-Draft.com badge.">
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <UserAvatar avatar={avatar} name={initial} size={56} ring="#e2e8f0" ringWidth={2} />
            <button type="button" onClick={onPickPicture} style={btn(false)}>{avatar ? "Change" : "Choose a picture"}</button>
          </div>
        </Row>
        <NameRow onName={onName} />
        <EmailRow />
        {verified && !creator && <SocialRow />}
      </Section>
      {/* Creators: socials, color scheme and shirt. Name and picture are their
          normal ones, above (user, 2026-12-11). */}
      {creator && <Section title="Creator: socials and colors"><div style={{ padding: 24 }}><CreatorSetupForm /></div></Section>}
      <Section title="Emails and updates">
        <WeeklyEmailToggle />
        <SiteUpdatesToggle />
      </Section>
      <Section title="Help">
        <HelpRow title="Request a player" note="Can't find someone? Tell us who to add." open="Request a player"
          fields={[{ key: "playerName", label: "Player name" }, { key: "school", label: "School" }, { key: "position", label: "Position" }]}
          submit={(x) => addDoc(collection(db, "playerRequests"), { ...x, requestedBy: user.uid, email: user.email, createdAt: serverTimestamp() })}
          thanks="Request sent. We'll reply in your Messages." />
        <HelpRow title="Report an issue or suggest something" note="We read every one." open="Write to us"
          fields={[{ key: "message", label: "What's going on?", long: true }]} check={(x) => hasBannedWord(x.message) && "Your message contains inappropriate language."}
          submit={(x) => addDoc(collection(db, "userReports"), { ...x, submittedBy: user.uid, email: user.email, createdAt: serverTimestamp() })}
          thanks="Sent, thank you. We'll reply in your Messages." />
      </Section>
      <div style={{ textAlign: "center", padding: "4px 0" }}><button type="button" onClick={logout} style={{ ...btn(false), padding: "11px 34px" }}>Log out</button></div>
    </div>
  );
}
