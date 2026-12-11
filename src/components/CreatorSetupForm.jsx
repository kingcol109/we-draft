// src/components/CreatorSetupForm.jsx — a creator's own profile (user,
// 2026-12-10): display name, creator name, picture, socials, and the shirt
// when theirs comes with one. The same form is the setup prompt after they
// join (setup: saves done → users.creatorSetupAt) and Profile → Creator
// profile any time after. Saves through server/creators.js saveOwnProfile,
// which keeps /creators and their name's hover card in step.
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { myCreator, saveCreator, squareImage, primeCreatorProfile, SOCIAL_LINKS, SHIRT_SIZES } from "../utils/creators";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const NAVY = "#0b2545";
const BODY = "Arial, sans-serif";
const input = { width: "100%", boxSizing: "border-box", border: "2px solid #e2e8f0", borderRadius: 10, padding: "9px 11px", fontSize: 14, fontFamily: BODY, fontWeight: 700, outline: "none", color: "#0f1b2d", background: "#fff" };
const label = { fontSize: 11, fontWeight: 900, letterSpacing: ".08em", color: "#526077", textTransform: "uppercase", marginBottom: 4, fontFamily: BODY };
const hint = { fontSize: 12, color: "#64748b", fontFamily: BODY, fontWeight: 700, marginTop: 4 };
const btn = (primary) => ({
  border: primary ? "none" : `2px solid ${BLUE}`, background: primary ? BLUE : "#fff", color: primary ? "#fff" : BLUE,
  borderRadius: 999, padding: "10px 18px", fontWeight: 900, fontSize: 13, letterSpacing: ".04em", cursor: "pointer", fontFamily: BODY,
});

export default function CreatorSetupForm({ setup = false, onDone, onLater, showUsername = true }) {
  const { patchProfile } = useAuth();
  const [me, setMe] = useState(null);
  const [err, setErr] = useState("");
  const [form, setForm] = useState(null);
  const [photo, setPhoto] = useState(undefined); // undefined = unchanged
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    myCreator().then((m) => {
      setMe(m);
      setForm({ username: m.username, name: m.name || m.username, socials: { ...m.socials }, shirt: m.shirt ? { size: "", name: "", line1: "", line2: "", city: "", state: "", zip: "", ...m.shirt } : null });
    }).catch((e) => setErr(e.message));
  }, []);

  if (err && !me) return <div style={{ color: "#b91c1c", fontFamily: BODY, fontWeight: 700 }}>{err}</div>;
  if (!me || !form) return <div style={{ color: "#94a3b8", fontFamily: BODY, fontWeight: 700 }}>Loading…</div>;

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const shownPhoto = photo === undefined ? me.photo : photo;
  const shirtLocked = me.shirt && ["shipped", "delivered"].includes(me.shirt.status);

  const pick = async (f) => { try { setPhoto(await squareImage(f)); setErr(""); } catch (e) { setErr(e.message); } };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(""); setSaved("");
    try {
      const body = { ...(showUsername ? { username: form.username } : {}), name: form.name, socials: form.socials, ...(photo !== undefined ? { photo } : {}), ...(form.shirt && !shirtLocked ? { shirt: form.shirt } : {}), ...(setup ? { done: true } : {}) };
      const r = await saveCreator(body);
      if (r.profile) patchProfile(r.profile);
      if (photo !== undefined) primeCreatorProfile(me.profileId, { photo, name: form.name });
      setMe((m) => ({ ...m, photo: shownPhoto, name: form.name, username: form.username }));
      setPhoto(undefined);
      setSaved("Saved.");
      if (onDone) onDone();
    } catch (er) { setErr(er.message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ width: 76, height: 76, borderRadius: "50%", overflow: "hidden", flexShrink: 0, border: `3px solid ${GOLD}`, background: shownPhoto ? "#fff" : NAVY, display: "flex", alignItems: "center", justifyContent: "center" }}>
          {shownPhoto ? <img src={shownPhoto} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ color: GOLD, fontWeight: 900, fontSize: 30, fontFamily: BODY }}>{(form.name || "?")[0]}</span>}
        </div>
        <div>
          <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => pick(e.target.files?.[0])} />
          <button type="button" style={btn(false)} onClick={() => fileRef.current?.click()}>{shownPhoto ? "Change picture" : "Add your picture"}</button>
          <div style={hint}>Your channel logo or a photo — your profile picture across We-Draft.com.</div>
        </div>
      </div>

      {showUsername && <div>
        <div style={label}>Display name</div>
        <input style={input} value={form.username} onChange={(e) => set("username", e.target.value)} placeholder="How your name shows on evaluations, boards and comments" maxLength={40} />
      </div>}
      <div>
        <div style={label}>Creator name</div>
        <input style={input} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Your channel or brand" maxLength={80} />
        <div style={hint}>Shown on the <a href="/creators" target="_blank" rel="noreferrer" style={{ color: BLUE }}>Draft Creators</a> page.</div>
      </div>
      <div>
        <div style={label}>Socials (handle or link)</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
          {SOCIAL_LINKS.map((s) => (
            <input key={s.key} style={input} value={form.socials[s.key] || ""} onChange={(e) => set("socials", { ...form.socials, [s.key]: e.target.value })} placeholder={s.label} />
          ))}
        </div>
        <div style={hint}>Shown on a card wherever your verified name appears.</div>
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
        <button type="submit" style={btn(true)} disabled={busy}>{busy ? "Saving…" : setup ? "Save and finish" : "Save creator profile"}</button>
        {onLater && <button type="button" style={btn(false)} onClick={onLater}>Later</button>}
      </div>
    </form>
  );
}
