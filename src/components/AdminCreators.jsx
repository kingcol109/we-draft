// src/components/AdminCreators.jsx — Admin → Creators: the Creator program
// tracker (server/creators.js via api/creators.js, op = list/create/update/remove).
//
// The pitch links are retired (user, 2026-12-10: too over the top). Creators
// come in two ways now: Admin → Users → Creator (label anyone), or a signup
// link made here (/creators/signup/CODE — one use or reusable, shirt or no
// shirt). Everyone who's a creator is listed below: setup done or not,
// featured on /creators, and shirts: waiting on their size/address → to
// order → ordered → shipped → delivered, with tracking. (Old pitch invites
// still show, under Old invites.)
import { useEffect, useMemo, useRef, useState } from "react";
import { creatorAdmin, squareImage, SOCIAL_LINKS, SHIRT_SIZES } from "../utils/creators";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const NAVY = "#0b2545";
const BODY = "Arial, sans-serif";

const STAGES = {
  new: { label: "Not sent", color: "#64748b", bg: "#f1f5f9" },
  sent: { label: "Sent", color: "#1d4ed8", bg: "#dbeafe" },
  opened: { label: "Opened", color: "#a16207", bg: "#fef3c7" },
  accepted: { label: "Creator", color: "#15803d", bg: "#dcfce7" },
  removed: { label: "Removed", color: "#475569", bg: "#e2e8f0" },
  declined: { label: "Passed", color: "#b91c1c", bg: "#fee2e2" },
  off: { label: "Link off", color: "#475569", bg: "#e2e8f0" },
};
const SHIRT = {
  none: null,
  offered: { label: "Shirt offered", color: "#64748b", bg: "#f1f5f9" },
  needInfo: { label: "Shirt: needs size/address", color: "#a16207", bg: "#fef3c7" },
  toOrder: { label: "Shirt: ready to order", color: "#c2410c", bg: "#ffedd5" },
  ordered: { label: "Shirt ordered", color: "#1d4ed8", bg: "#dbeafe" },
  shipped: { label: "Shirt shipped", color: "#6d28d9", bg: "#ede9fe" },
  delivered: { label: "Shirt delivered", color: "#15803d", bg: "#dcfce7" },
};
const FILTERS = [
  ["accepted", "Creators", (c) => c.stage === "accepted"],
  ["setup", "Not set up", (c) => c.stage === "accepted" && !c.setupAt],
  ["shirts", "Shirts to send", (c) => c.shirtStage === "toOrder"],
  ["shirtsOut", "Shirts out", (c) => ["ordered", "shipped"].includes(c.shirtStage)],
  ["removed", "Removed", (c) => c.stage === "removed"],
  ["invites", "Old invites", (c) => c.source === "invite" && c.stage !== "accepted"],
];
const SOURCE = { label: "Labeled", link: "Signup link", invite: "Pitch invite" };

const when = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");
const ago = (ms) => {
  if (!ms) return "";
  const d = Math.floor((Date.now() - ms) / 86400000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d}d ago`;
};
const pill = (s) => s && (
  <span style={{ display: "inline-block", fontSize: 11, fontWeight: 900, letterSpacing: ".04em", padding: "3px 9px", borderRadius: 999, color: s.color, background: s.bg, whiteSpace: "nowrap" }}>{s.label}</span>
);
const input = { width: "100%", boxSizing: "border-box", border: "2px solid #e2e8f0", borderRadius: 10, padding: "8px 10px", fontSize: 13, fontFamily: BODY, fontWeight: 700, outline: "none" };
const btn = (kind = "ghost") => ({
  border: kind === "primary" ? "none" : `2px solid ${BLUE}`, background: kind === "primary" ? BLUE : kind === "gold" ? GOLD : "#fff",
  color: kind === "primary" ? "#fff" : kind === "gold" ? NAVY : BLUE, borderColor: kind === "gold" ? GOLD : undefined,
  borderRadius: 999, padding: "7px 14px", fontWeight: 900, fontSize: 12, letterSpacing: ".04em", cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
});
const label = { fontSize: 11, fontWeight: 900, letterSpacing: ".08em", color: "#526077", textTransform: "uppercase", marginBottom: 4 };

function addressText(s) {
  if (!s) return "";
  return [s.name, s.line1, s.line2, `${s.city}, ${s.state} ${s.zip}`].filter(Boolean).join("\n");
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export default function AdminCreators() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("accepted");
  const [openCode, setOpenCode] = useState(null);
  const [toast, setToast] = useState("");

  const load = () => creatorAdmin("list").then((d) => { setData(d); setErr(""); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const flash = (t) => { setToast(t); setTimeout(() => setToast(""), 2200); };
  const replace = (c) => setData((d) => ({ ...d, creators: d.creators.map((x) => (x.code === c.code ? { ...x, ...c } : x)) }));

  const rows = useMemo(() => data?.creators || [], [data]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k, , f]) => [k, rows.filter(f).length])), [rows]);
  const shown = rows.filter(FILTERS.find(([k]) => k === filter)[2]);
  const funnel = [
    ["Creators", counts.accepted || 0],
    ["Set up", (counts.accepted || 0) - (counts.setup || 0)],
    ["Not set up", counts.setup || 0],
  ];

  const copyLink = async (c) => {
    await copy(c.url);
    flash("Link copied");
    if (!c.sentAt) {
      try { const r = await creatorAdmin("update", { code: c.code, patch: { sent: true } }); replace(r.creator); } catch { /* ignore */ }
    }
  };

  return (
    <div style={{ fontFamily: "'Arial Black', Arial, sans-serif", color: "#0f1b2d" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 22, fontWeight: 900, color: NAVY }}>Creators</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", fontFamily: BODY }}>
            A creator gets We-Draft+ through July 31, 2027, the verified badge, their socials and picture, and a spot on <a href="/creators" target="_blank" rel="noreferrer">/creators</a>. Make anyone a creator in Admin → Users (Creator), or send a signup link below.
          </div>
        </div>
      </div>

      <SignupLinks flash={flash} creators={rows} />

      {/* Funnel */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8, marginBottom: 14 }}>
        {funnel.map(([k, v], i) => (
          <div key={k} style={{ background: i === 0 ? "#f0fdf4" : "#fff", border: `1px solid ${i === 0 ? "#86efac" : "#e6ebf2"}`, borderRadius: 12, padding: "10px 12px" }}>
            <div style={{ fontSize: 26, fontWeight: 900, color: i === 0 ? "#15803d" : NAVY, lineHeight: 1 }}>{v}</div>
            <div style={{ fontSize: 11, fontWeight: 900, color: "#64748b", letterSpacing: ".06em", textTransform: "uppercase", marginTop: 4 }}>{k}</div>
          </div>
        ))}
        <div style={{ background: counts.shirts ? "#fff7ed" : "#fff", border: `1px solid ${counts.shirts ? "#fdba74" : "#e6ebf2"}`, borderRadius: 12, padding: "10px 12px" }}>
          <div style={{ fontSize: 26, fontWeight: 900, color: counts.shirts ? "#c2410c" : NAVY, lineHeight: 1 }}>{counts.shirts || 0}</div>
          <div style={{ fontSize: 11, fontWeight: 900, color: "#64748b", letterSpacing: ".06em", textTransform: "uppercase", marginTop: 4 }}>Shirts to send</div>
        </div>
      </div>


      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        {FILTERS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setFilter(k)}
            style={{ ...btn(filter === k ? "primary" : "ghost"), padding: "6px 12px", fontSize: 11 }}>
            {l} <span style={{ opacity: 0.7 }}>{counts[k] || 0}</span>
          </button>
        ))}
      </div>

      {err && <div style={{ color: "#b91c1c", fontWeight: 700, fontFamily: BODY, marginBottom: 10 }}>{err}</div>}
      {!data && !err && <div style={{ color: "#94a3b8", fontFamily: BODY }}>Loading…</div>}
      {data && shown.length === 0 && <div style={{ color: "#94a3b8", fontFamily: BODY, padding: 20, textAlign: "center" }}>{rows.length ? "Nobody here." : "No creators yet — make one in Admin → Users, or send a signup link."}</div>}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {shown.map((c) => (
          <CreatorRow key={c.code} c={c} open={openCode === c.code} onToggle={() => setOpenCode(openCode === c.code ? null : c.code)}
            onCopy={() => copyLink(c)} onChange={replace} flash={flash}
            onRemove={async () => {
              if (!window.confirm(`Delete ${c.name}'s invite? Their link stops working.`)) return;
              try { await creatorAdmin("remove", { code: c.code }); setData((d) => ({ ...d, creators: d.creators.filter((x) => x.code !== c.code) })); } catch (e) { flash(e.message); }
            }} />
        ))}
      </div>

      {toast && <div role="status" style={{ position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", background: NAVY, color: "#fff", padding: "10px 18px", borderRadius: 999, fontWeight: 900, fontSize: 13, zIndex: 2000, boxShadow: "0 10px 30px rgba(0,0,0,.25)" }}>{toast}</div>}
    </div>
  );
}

function Photo({ src, name, size = 48 }) {
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", overflow: "hidden", flexShrink: 0, border: `2px solid ${GOLD}`, background: src ? "#fff" : NAVY, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {src ? <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ color: GOLD, fontWeight: 900, fontSize: size * 0.4 }}>{(name || "?")[0]}</span>}
    </div>
  );
}

function CreatorRow({ c, open, onToggle, onCopy, onChange, onRemove, flash }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tracking, setTracking] = useState(c.tracking || "");
  useEffect(() => setTracking(c.tracking || ""), [c.tracking]);
  const patch = async (p, msg) => {
    setBusy(true);
    try { const r = await creatorAdmin("update", { code: c.code, patch: p }); onChange(r.creator); if (msg) flash(msg); }
    catch (e) { flash(e.message); } finally { setBusy(false); }
  };
  const invite = c.source === "invite";
  const timeline = [
    !invite && SOURCE[c.source],
    !invite && (c.setupAt ? `Set up ${when(c.setupAt)}` : c.stage === "accepted" ? "Not set up yet" : ""),
    invite && c.createdAt && `Added ${when(c.createdAt)}`,
    c.sentAt && `Sent ${when(c.sentAt)}`,
    c.firstOpenedAt && `Opened ${ago(c.lastOpenedAt || c.firstOpenedAt)}${c.views > 1 ? ` · ${c.views} views` : ""}`,
    c.acceptedAt && `${invite ? "Committed" : "Joined"} ${when(c.acceptedAt)}`,
    c.removedAt && `Removed ${when(c.removedAt)}`,
    c.declinedAt && !c.acceptedAt && `Passed ${when(c.declinedAt)}`,
  ].filter(Boolean).join("  ·  ");
  const socials = SOCIAL_LINKS.filter((s) => c.socials?.[s.key]);

  return (
    <div style={{ background: "#fff", border: `1px solid ${open ? BLUE : "#e6ebf2"}`, borderRadius: 14, boxShadow: "0 2px 10px rgba(15,27,45,.05)" }}>
      <div onClick={onToggle} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", cursor: "pointer", flexWrap: "wrap" }}>
        <Photo src={c.photo} name={c.name} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 16, fontWeight: 900, color: NAVY }}>{c.name}</span>
            {pill(STAGES[c.stage])}
            {pill(SHIRT[c.shirtStage])}
            {c.stage === "accepted" && !c.featured && pill({ label: "Not featured", color: "#64748b", bg: "#f1f5f9" })}
          </div>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: "#64748b", fontFamily: BODY, marginTop: 3 }}>
            {timeline}{c.username ? `  ·  @${c.username}` : ""}
          </div>
          {socials.length > 0 && (
            <div style={{ fontSize: 11.5, fontFamily: BODY, color: "#526077", marginTop: 2 }}>
              {socials.map((s) => <a key={s.key} href={s.href(c.socials[s.key])} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} style={{ marginRight: 10, color: BLUE, fontWeight: 700 }}>{s.label}</a>)}
            </div>
          )}
        </div>
        {invite && c.stage !== "accepted" && (
          <div style={{ display: "flex", gap: 6 }} onClick={(e) => e.stopPropagation()}>
            <button type="button" style={btn(c.sentAt ? "ghost" : "gold")} onClick={onCopy}>{c.sentAt ? "Copy link" : "Copy link → sent"}</button>
            <a href={`/creators/join/${c.code}?preview=1`} target="_blank" rel="noreferrer" style={{ ...btn(), textDecoration: "none" }}>Preview</a>
          </div>
        )}
      </div>

      {open && (
        <div style={{ borderTop: "1px solid #eef2f6", padding: 14, display: "flex", flexDirection: "column", gap: 14 }}>
          {c.url && <div style={{ fontFamily: BODY, fontSize: 12, color: "#526077", wordBreak: "break-all" }}><b>Link:</b> {c.url}</div>}
          {c.note && <div style={{ fontFamily: BODY, fontSize: 13, background: "#f8fafc", borderRadius: 10, padding: "8px 10px" }}><b>Note:</b> {c.note}</div>}
          {c.declineReason && <div style={{ fontFamily: BODY, fontSize: 13, background: "#fef2f2", borderRadius: 10, padding: "8px 10px" }}><b>Why they passed:</b> {c.declineReason}</div>}

          {/* Shirt */}
          {c.shirtOffered && (
            <div style={{ border: "1px solid #fde68a", background: "#fffbeb", borderRadius: 12, padding: 12 }}>
              <div style={{ ...label, color: "#a16207" }}>T-shirt</div>
              {c.shirt?.size ? (
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
                  <div style={{ fontFamily: BODY, fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-line", minWidth: 180 }}>
                    <b style={{ fontSize: 15 }}>Size {c.shirt.size}</b>{"\n"}{addressText(c.shirt)}
                    <div style={{ fontSize: 11, color: "#64748b" }}>Sent in {when(c.shirtAt)}</div>
                  </div>
                  <button type="button" style={btn()} onClick={async () => { await copy(`${addressText(c.shirt)}\nSize: ${c.shirt.size}`); flash("Address copied"); }}>Copy address</button>
                </div>
              ) : (
                <div style={{ fontFamily: BODY, fontSize: 13, color: "#a16207", fontWeight: 700 }}>{c.stage === "accepted" ? "Committed — waiting on their size and address." : "They'll give a size and address after they commit."}</div>
              )}
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
                {[["", "Not ordered"], ["ordered", "Ordered"], ["shipped", "Shipped"], ["delivered", "Delivered"]].map(([v, l]) => (
                  <button key={v || "none"} type="button" disabled={busy} onClick={() => patch({ shirtStatus: v }, `Shirt: ${l}`)}
                    style={{ ...btn(c.shirtStatus === v ? "primary" : "ghost"), padding: "5px 11px", fontSize: 11 }}>{l}</button>
                ))}
                <input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Tracking number" style={{ ...input, width: 200 }} />
                {tracking !== (c.tracking || "") && <button type="button" style={btn("primary")} disabled={busy} onClick={() => patch({ tracking }, "Tracking saved")}>Save</button>}
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" style={btn()} onClick={() => setEditing((v) => !v)}>{editing ? "Close edit" : "Edit"}</button>
            <button type="button" style={btn()} disabled={busy} onClick={() => patch({ shirtOffered: !c.shirtOffered }, c.shirtOffered ? "Shirt removed from offer" : "Shirt added to offer")}>{c.shirtOffered ? "Remove shirt" : "Offer a shirt"}</button>
            {invite && c.sentAt && <button type="button" style={btn()} disabled={busy} onClick={() => patch({ sent: false }, "Marked not sent")}>Mark not sent</button>}
            {invite && !c.sentAt && <button type="button" style={btn()} disabled={busy} onClick={() => patch({ sent: true }, "Marked sent")}>Mark sent (no copy)</button>}
            {c.stage === "accepted" && <button type="button" style={btn()} disabled={busy} onClick={() => patch({ featured: !c.featured }, c.featured ? "Hidden from /creators" : "Featured on /creators")}>{c.featured ? "Un-feature" : "Feature"}</button>}
            {invite && <button type="button" style={btn()} disabled={busy} onClick={() => patch({ active: !c.active }, c.active ? "Link turned off" : "Link turned on")}>{c.active ? "Turn link off" : "Turn link on"}</button>}
            {invite && c.stage !== "accepted" && <button type="button" style={{ ...btn(), color: "#b91c1c", borderColor: "#fca5a5" }} onClick={onRemove}>Delete</button>}
          </div>
          {editing && (
            <CreatorForm initial={c} onCancel={() => setEditing(false)}
              onSave={async (v) => { const r = await creatorAdmin("update", { code: c.code, patch: v }); onChange(r.creator); setEditing(false); flash("Saved"); }} />
          )}
        </div>
      )}
    </div>
  );
}

function CreatorForm({ initial, onSave, onCancel }) {
  const [name, setName] = useState(initial?.name || "");
  const [socials, setSocials] = useState(initial?.socials || {});
  const [photo, setPhoto] = useState(initial?.photo || null);
  const [message, setMessage] = useState(initial?.message || "");
  const [note, setNote] = useState(initial?.note || "");
  const [shirtOffered, setShirtOffered] = useState(!!initial?.shirtOffered);
  const [shirt, setShirt] = useState(initial?.shirt || null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const fileRef = useRef(null);

  const pickPhoto = async (f) => {
    try { setPhoto(await squareImage(f)); } catch (e) { setMsg(e.message); }
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      await onSave({ name, socials, photo, message, note, shirtOffered, ...(initial && shirt ? { shirt } : {}) });
    } catch (er) { setMsg(er.message); setBusy(false); }
  };

  return (
    <form onSubmit={submit} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 14, padding: 14, marginBottom: initial ? 0 : 14, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <Photo src={photo} name={name} size={72} />
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => pickPhoto(e.target.files?.[0])} />
          <button type="button" style={btn()} onClick={() => fileRef.current?.click()}>{photo ? "Change picture" : "Add picture"}</button>
          {photo && <button type="button" style={btn()} onClick={() => setPhoto(null)}>Remove</button>}
        </div>
        <div style={{ fontFamily: BODY, fontSize: 11.5, color: "#64748b", flex: 1, minWidth: 160 }}>Their channel logo or photo — shown big on their pitch page and used as their profile picture when they commit.</div>
      </div>
      <div>
        <div style={label}>Name</div>
        <input style={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Channel or creator name" required />
      </div>
      <div>
        <div style={label}>Socials (handle or link)</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
          {SOCIAL_LINKS.map((s) => (
            <input key={s.key} style={input} value={socials[s.key] || ""} onChange={(e) => setSocials((p) => ({ ...p, [s.key]: e.target.value }))} placeholder={s.label} />
          ))}
        </div>
      </div>
      <div>
        <div style={label}>Personal note on their page (optional)</div>
        <textarea style={{ ...input, minHeight: 80, resize: "vertical" }} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Been watching your big board videos all fall — we built something we think you'll love…" />
      </div>
      <div>
        <div style={label}>Private note (admins only)</div>
        <input style={input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Where we found them, who reached out, etc." />
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", fontSize: 13, fontWeight: 900, color: NAVY }}>
        <input type="checkbox" checked={shirtOffered} onChange={(e) => setShirtOffered(e.target.checked)} style={{ width: 18, height: 18 }} />
        Offer a free T-shirt
      </label>
      {initial && shirtOffered && (
        <div>
          <div style={label}>Shirt details (fix their size / address if needed)</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
            <select style={input} value={shirt?.size || ""} onChange={(e) => setShirt((p) => ({ ...(p || {}), size: e.target.value }))}>
              <option value="">Size</option>
              {SHIRT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            {[["name", "Name"], ["line1", "Street"], ["line2", "Apt"], ["city", "City"], ["state", "State"], ["zip", "ZIP"]].map(([k, l]) => (
              <input key={k} style={input} value={shirt?.[k] || ""} onChange={(e) => setShirt((p) => ({ ...(p || {}), [k]: e.target.value }))} placeholder={l} />
            ))}
          </div>
        </div>
      )}
      {msg && <div style={{ color: "#b91c1c", fontFamily: BODY, fontWeight: 700, fontSize: 13 }}>{msg}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="submit" style={btn("primary")} disabled={busy}>{busy ? "Saving…" : initial ? "Save" : "Add creator"}</button>
        <button type="button" style={btn()} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

// Signup links (user, 2026-12-10): send one, and whoever signs up (or logs
// in) with it becomes a creator. One use by default — the free Plus is real
// money — or reusable for a group. Turn one off any time.
// The message to send a creator with their signup link (user, 2026-12-10):
// a light intro to the site, what they get, the link — plus the Creator Sim
// screenshot (public/creators/creator-sim.jpg: Jeremiah Smith going No. 1),
// copied as an image to paste in after it.
export const CREATOR_SHOT = "/creators/creator-sim.jpg";
export function creatorMessage(url, { shirt = false } = {}) {
  return [
    "Hey! I run the draft website We-Draft.com and we would love to have you as a featured creator.",
    "On the site you can:",
    "• Run a full NFL Draft simulator built to stream on YouTube",
    "• Create your own prospect evaluations for the public to view",
    "• Follow every step of the road to the draft",
    "",
    "I'd love to have you as one of our featured creators. Signing up through your link gets you:",
    "• Free We-Draft+",
    "• A verified badge which prioritizes your public evaluations to page viewers (we get thousands a day)",
    "• Creator Sim: a camera-ready Draft Sim for recording or streaming your mocks, with your name on screen (pic below)",
    ...(shirt ? ["• A free We-Draft.com tee"] : []),
    `Your link: ${url}`,
    "No strings attached. Use it however you like, and if you have any questions just reply here.",
  ].join("\n");
}
// The screenshot onto the clipboard (as a PNG — what clipboards take).
async function copyShot() {
  const png = fetch(CREATOR_SHOT).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((bmp) => {
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext("2d").drawImage(bmp, 0, 0);
    return new Promise((res) => c.toBlob(res, "image/png"));
  });
  try { await navigator.clipboard.write([new window.ClipboardItem({ "image/png": png })]); return true; } catch { return false; }
}

function SignupLinks({ flash, creators = [] }) {
  const [showMsg, setShowMsg] = useState(false);
  const [links, setLinks] = useState(null);
  const [err, setErr] = useState("");
  const [labelText, setLabelText] = useState("");
  const [reusable, setReusable] = useState(false);
  const [shirt, setShirt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showOff, setShowOff] = useState(false);
  useEffect(() => { creatorAdmin("links").then((d) => setLinks(d.links)).catch((e) => setErr(e.message)); }, []);
  const create = async () => {
    setBusy(true);
    try {
      const r = await creatorAdmin("linkCreate", { label: labelText, maxUses: reusable ? 0 : 1, shirtOffered: shirt });
      setLinks((l) => [r.link, ...(l || [])]);
      setLabelText("");
      await copy(r.link.url);
      flash("Link made and copied");
    } catch (e) { flash(e.message); } finally { setBusy(false); }
  };
  const patch = async (l, p, msg) => {
    try { const r = await creatorAdmin("linkUpdate", { code: l.code, patch: p }); setLinks((ls) => ls.map((x) => (x.code === l.code ? r.link : x))); if (msg) flash(msg); }
    catch (e) { flash(e.message); }
  };
  const spent = (l) => l.maxUses > 0 && l.uses >= l.maxUses;
  const shown = (links || []).filter((l) => showOff || (l.active && !spent(l)));
  const hidden = (links || []).length - shown.length;
  return (
    <div style={{ background: "#fff", border: "1px solid #e6ebf2", borderRadius: 14, padding: 14, marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <div style={{ ...label, marginBottom: 0, flex: 1 }}>Signup links</div>
        <button type="button" style={{ ...btn(), padding: "5px 11px", fontSize: 11 }} onClick={() => setShowMsg((v) => !v)}>{showMsg ? "Hide the message" : "See the message + screenshot"}</button>
      </div>
      {showMsg && (
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-start", background: "#f8fafc", border: "1px solid #e6ebf2", borderRadius: 12, padding: 12, marginBottom: 12 }}>
          <pre style={{ flex: "1 1 340px", margin: 0, whiteSpace: "pre-wrap", fontFamily: BODY, fontSize: 12.5, lineHeight: 1.5, color: "#1e293b" }}>{creatorMessage("we-draft.com/creators/signup/…")}</pre>
          <div style={{ flex: "1 1 320px", maxWidth: 480 }}>
            <img src={CREATOR_SHOT} alt="Creator Sim with Jeremiah Smith going No. 1" style={{ width: "100%", borderRadius: 10, display: "block", border: "1px solid #e2e8f0" }} />
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button type="button" style={btn()} onClick={async () => flash((await copyShot()) ? "Screenshot copied" : "Couldn't copy — use Download")}>Copy image</button>
              <a href={CREATOR_SHOT} download="we-draft-creator-sim.jpg" style={{ ...btn(), textDecoration: "none" }}>Download</a>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 700, fontFamily: BODY, marginTop: 6 }}>Each link's Copy message fills in its own link (and the tee line when it offers one) and marks it sent.</div>
          </div>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input style={{ ...input, flex: 1, minWidth: 180 }} value={labelText} onChange={(e) => setLabelText(e.target.value)} placeholder="Who it's for (only you see this)" />
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 900, color: NAVY, cursor: "pointer" }}>
          <input type="checkbox" checked={reusable} onChange={(e) => setReusable(e.target.checked)} /> Reusable
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 900, color: NAVY, cursor: "pointer" }}>
          <input type="checkbox" checked={shirt} onChange={(e) => setShirt(e.target.checked)} /> Free tee
        </label>
        <button type="button" style={btn("primary")} disabled={busy} onClick={create}>{busy ? "…" : "+ Make link (copies it)"}</button>
      </div>
      {err && <div style={{ color: "#b91c1c", fontWeight: 700, fontFamily: BODY, marginTop: 8 }}>{err}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
        {shown.map((l) => (
          <div key={l.code} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "8px 10px", borderRadius: 10, background: l.active && !spent(l) ? "#f8fafc" : "#f1f5f9", opacity: l.active && !spent(l) ? 1 : 0.7 }}>
            <div style={{ flex: 1, minWidth: 200, fontFamily: BODY }}>
              <div style={{ fontWeight: 900, fontSize: 13, color: NAVY }}>{l.label || "Creator link"} {pill(!l.active ? { label: "Off", color: "#475569", bg: "#e2e8f0" } : spent(l) ? { label: "Used", color: "#15803d", bg: "#dcfce7" } : { label: "Open", color: "#1d4ed8", bg: "#dbeafe" })} {l.shirtOffered && pill({ label: "Tee", color: "#a16207", bg: "#fef3c7" })}</div>
              <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 700, wordBreak: "break-all" }}>{l.url} · {l.maxUses ? `${l.uses}/${l.maxUses} used` : `${l.uses} joined · reusable`}{l.createdAt ? ` · made ${when(l.createdAt)}` : ""}</div>
              <LinkTrack l={l} joined={creators.filter((c) => c.linkCode === l.code)} />
            </div>
            <button type="button" style={btn("primary")} onClick={async () => {
              await copy(creatorMessage(l.url, { shirt: l.shirtOffered }));
              flash("Message copied — paste it, then Copy image");
              if (!l.sentAt) patch(l, { sent: true });
            }}>Copy message</button>
            <button type="button" style={btn()} onClick={async () => flash((await copyShot()) ? "Screenshot copied" : "Couldn't copy — use Download")}>Copy image</button>
            <button type="button" style={btn()} onClick={async () => { await copy(l.url); flash("Link copied"); }}>Copy link</button>
            <button type="button" style={btn()} onClick={() => patch(l, { active: !l.active }, l.active ? "Link turned off" : "Link turned on")}>{l.active ? "Turn off" : "Turn on"}</button>
          </div>
        ))}
        {links && !links.length && <div style={{ color: "#94a3b8", fontFamily: BODY, fontSize: 13 }}>No links yet.</div>}
        {hidden > 0 && <button type="button" style={{ ...btn(), alignSelf: "flex-start", padding: "5px 11px", fontSize: 11 }} onClick={() => setShowOff((v) => !v)}>{showOff ? "Hide used / off" : `Show used / off (${hidden})`}</button>}
      </div>
    </div>
  );
}

// A link's trail: sent, opened, and who joined through it (their creator
// records carry the link's code) — set up or not yet.
function LinkTrack({ l, joined }) {
  const bits = [
    l.sentAt ? `Sent ${when(l.sentAt)}` : "Not sent yet",
    l.opens ? `Opened ${l.opens}×${l.lastOpenedAt ? ` (last ${when(l.lastOpenedAt)})` : ""}` : "Not opened",
  ];
  return (
    <div style={{ marginTop: 4, fontSize: 11.5, fontWeight: 700, fontFamily: BODY, color: "#475569" }}>
      <span>{bits.join(" · ")}</span>
      {joined.length > 0 ? (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
          {joined.map((c) => (
            <span key={c.code} style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "2px 8px", borderRadius: 999, background: c.setupAt ? "#dcfce7" : "#fef3c7", color: c.setupAt ? "#15803d" : "#a16207", fontWeight: 900 }}>
              {c.name || "Creator"} · {c.setupAt ? "set up" : "not set up"}{c.acceptedAt ? ` · joined ${when(c.acceptedAt)}` : ""}
            </span>
          ))}
        </div>
      ) : <span> · Nobody's joined yet</span>}
    </div>
  );
}
