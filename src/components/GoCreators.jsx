// src/components/GoCreators.jsx
//
// Admin → Go → Creators (user, 2026-12-11): make a creator signup link and
// send it from the phone. Same links as desktop Admin → Creators → Signup
// links (server/creators.js linkCreate / linkUpdate via creatorAdmin).
//   Make    who it's for (only admins see it), one use or reusable, free tee
//           → the link is made, then Send opens the share sheet with the
//           message (utils/creatorInvite.js — their link filled in) and
//           the three pictures. Sending marks the link sent.
//   Open    links not used yet: Send again, copy the message or link,
//           turn one off.
import { useEffect, useState } from "react";
import { creatorAdmin } from "../utils/creators";
import { CREATOR_SHOTS, creatorMessage, shareInvite } from "../utils/creatorInvite";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const GREEN = "#15803d";
const INK = "#0b1a2e";
const BODY = "Arial, sans-serif";
const card = { background: "#fff", borderRadius: 14, border: "1px solid #e3e8ef", padding: 14, display: "grid", gap: 10 };
const big = (color, filled = true) => ({
  minHeight: 46, borderRadius: 10, border: `2px solid ${color}`, background: filled ? color : "#fff", color: filled ? "#fff" : color,
  fontFamily: BODY, fontSize: 15, fontWeight: 900, padding: "0 14px", cursor: "pointer",
});
const field = { width: "100%", boxSizing: "border-box", border: "2px solid #d5dbe4", borderRadius: 10, padding: "12px", fontSize: 16, fontFamily: BODY };
const when = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export default function GoCreators({ flash }) {
  const [links, setLinks] = useState(null);
  const [err, setErr] = useState("");
  const [who, setWho] = useState("");
  const [reusable, setReusable] = useState(false);
  const [tee, setTee] = useState(false);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(null); // the link just made, waiting to be sent
  const [peek, setPeek] = useState(false);

  useEffect(() => { creatorAdmin("links").then((d) => setLinks(d.links || [])).catch((e) => setErr(e.message)); }, []);

  const keep = (l) => setLinks((ls) => [l, ...(ls || []).filter((x) => x.code !== l.code)]);
  const markSent = async (l) => {
    if (l.sentAt) return;
    try { const r = await creatorAdmin("linkUpdate", { code: l.code, patch: { sent: true } }); keep(r.link); if (made?.code === l.code) setMade(r.link); } catch { /* the send still happened */ }
  };
  const make = async () => {
    setBusy(true);
    try {
      const r = await creatorAdmin("linkCreate", { label: who.trim(), maxUses: reusable ? 0 : 1, shirtOffered: tee });
      keep(r.link);
      setMade(r.link);
      setWho("");
    } catch (e) { flash(e.message); } finally { setBusy(false); }
  };
  const send = async (l) => {
    const text = creatorMessage(l.url, { shirt: l.shirtOffered });
    const r = await shareInvite(text);
    if (r === "shared" || r === "text") {
      flash(r === "shared" ? "Sent" : "Sent — the app took the message only; add the pictures");
      markSent(l);
    } else if (r === "none") {
      flash((await copyText(text)) ? "No share sheet here — message copied" : "Couldn't share or copy");
    }
  };
  const copyMsg = async (l) => {
    if (await copyText(creatorMessage(l.url, { shirt: l.shirtOffered }))) { flash("Message copied"); markSent(l); } else flash("Couldn't copy");
  };
  const turnOff = async (l) => {
    if (!window.confirm(`Turn off the link${l.label ? ` for ${l.label}` : ""}? It stops working.`)) return;
    try { const r = await creatorAdmin("linkUpdate", { code: l.code, patch: { active: false } }); keep(r.link); if (made?.code === l.code) setMade(null); flash("Link turned off"); } catch (e) { flash(e.message); }
  };

  const rename = async (l) => {
    const name = window.prompt("Who is this link for? (only admins see this)", l.label || "");
    if (name == null || name.trim() === (l.label || "")) return;
    try { const r = await creatorAdmin("linkUpdate", { code: l.code, patch: { label: name.trim() } }); keep(r.link); if (made?.code === l.code) setMade(r.link); flash(name.trim() ? `Named ${name.trim()}` : "Name cleared"); } catch (e) { flash(e.message); }
  };

  const spent = (l) => l.maxUses > 0 && l.uses >= l.maxUses;
  const open = (links || []).filter((l) => l.active && !spent(l) && l.code !== made?.code);

  return (
    <div style={{ display: "grid", gap: 12, fontFamily: BODY }}>
      <div style={card}>
        <div style={{ fontSize: 17, fontWeight: 900, color: INK }}>Invite a creator</div>
        <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a" }}>Free We-Draft+, the verified badge, their own creator page and the Creator Sim. Whoever signs up with the link becomes a creator.</div>
        <input style={field} value={who} onChange={(e) => setWho(e.target.value)} placeholder="Who it's for (only admins see this)" />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {[[reusable, setReusable, "Reusable", "One use"], [tee, setTee, "Free tee", "No tee"]].map(([v, setV, onL, offL]) => (
            <button key={onL} type="button" onClick={() => setV(!v)} style={{ ...big(v ? BLUE : "#94a3b8", v), fontSize: 14 }}>{v ? `✓ ${onL}` : offL}</button>
          ))}
        </div>
        <button type="button" style={big(GOLD)} disabled={busy} onClick={make}>{busy ? "Making…" : "Make invite link"}</button>
        <button type="button" onClick={() => setPeek((v) => !v)} style={{ border: 0, background: "none", color: BLUE, fontWeight: 900, fontSize: 13, padding: 0, justifySelf: "start", cursor: "pointer", fontFamily: BODY }}>
          {peek ? "Hide what they get ▴" : "See what they get ▾"}
        </button>
        {peek && (
          <div style={{ display: "grid", gap: 8 }}>
            <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: BODY, fontSize: 13, lineHeight: 1.5, color: "#1e293b", background: "#f8fafc", borderRadius: 10, padding: 10 }}>{creatorMessage("we-draft.com/creators/signup/…", { shirt: tee })}</pre>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
              {CREATOR_SHOTS.map((sh) => <img key={sh.src} src={sh.src} alt={sh.label} style={{ width: "100%", aspectRatio: "16 / 10", objectFit: "cover", borderRadius: 8, border: "1px solid #e2e8f0" }} />)}
            </div>
          </div>
        )}
      </div>

      {made && (
        <div style={{ ...card, border: `2px solid ${GREEN}` }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: GREEN }}>
            Link ready{made.label ? ` for ${made.label}` : ""}
            <button type="button" onClick={() => rename(made)} style={{ border: 0, background: "none", color: BLUE, fontWeight: 900, fontSize: 13, padding: "0 0 0 8px", cursor: "pointer", fontFamily: BODY }}>{made.label ? "✎ Rename" : "✎ Name it"}</button>
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: "#5f6b7a", wordBreak: "break-all" }}>{made.url}</div>
          <button type="button" style={big(GREEN)} onClick={() => send(made)}>{made.sentAt ? "Send again" : "Send"} — message + 3 pictures</button>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="button" style={big(BLUE, false)} onClick={() => copyMsg(made)}>Copy message</button>
            <button type="button" style={big(BLUE, false)} onClick={async () => flash((await copyText(made.url)) ? "Link copied" : "Couldn't copy")}>Copy link</button>
          </div>
        </div>
      )}

      <div style={{ fontSize: 13, fontWeight: 900, color: "#5f6b7a", letterSpacing: ".06em", margin: "4px 2px 0" }}>OPEN LINKS</div>
      {err && <div style={{ ...card, color: "#b91c1c", fontWeight: 800 }}>{err}</div>}
      {links === null && !err && <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Loading…</div>}
      {links && !open.length && <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>No open links.</div>}
      {open.map((l) => (
        <div key={l.code} style={card}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 900, color: INK }}>
              {l.label || "Creator link"}{l.shirtOffered ? " · tee" : ""}{!l.maxUses ? " · reusable" : ""}
              <button type="button" onClick={() => rename(l)} style={{ border: 0, background: "none", color: BLUE, fontWeight: 900, fontSize: 13, padding: "0 0 0 8px", cursor: "pointer", fontFamily: BODY }}>{l.label ? "✎ Rename" : "✎ Name it"}</button>
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#5f6b7a" }}>
              {l.sentAt ? `Sent ${when(l.sentAt)}` : "Not sent yet"} · {l.opens ? `opened ${l.opens}×` : "not opened"}{l.maxUses ? "" : ` · ${l.uses} joined`}{l.createdAt ? ` · made ${when(l.createdAt)}` : ""}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 8 }}>
            <button type="button" style={big(BLUE)} onClick={() => send(l)}>{l.sentAt ? "Send again" : "Send"}</button>
            <button type="button" style={{ ...big(BLUE, false), fontSize: 13 }} onClick={() => copyMsg(l)}>Copy</button>
            <button type="button" style={{ ...big("#b91c1c", false), fontSize: 13 }} onClick={() => turnOff(l)}>Off</button>
          </div>
        </div>
      ))}
    </div>
  );
}
