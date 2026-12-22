// src/components/terminal/GraphicsMode.jsx — We-Draft+ → Creator (creators
// + admins; user, 2026-12-10/11). The Creator tab's Graphics: graphics to
// post, in the terminal's own look (st-card / st-tab / st-chip / st-seg,
// Bebas for titles only).
//   Board        the Board's own share dialog (pages/Whiteboard.js
//                ShareGraphicDialog) on their board for any class
//   Lists        a list builder: title, subtitle, color, Top 5 / Top 10,
//                players from search or a saved list, a tag per player —
//                drawn the Board graphics' way (whiteboardGraphic list
//                "custom"), previewed live
//   Evaluations  any of their evaluations → the player page's Share
//                Evaluation graphic (components/PlayerEvalGraphic.jsx, its
//                "creator" layout), previewed live
//   Mocks        any of their saved Draft Sims (users/{uid}/draftSims) →
//                the Draft Sim's report card (SimShareCards SimReportStory),
//                team colors by default
// Lists, Evaluations and Mocks each have a collapsible Options section to
// add or take things off the graphic. Classes: 2027–2029 for now. Their
// color theme (users.creatorTheme, set in the creator profile) is the
// starting colors for lists and evaluations. Drafts keep in localStorage.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { T, GradePill } from "./theme";
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "../../firebase";
import {
  BOARD_POSITIONS, BOARD_ROUNDS, boardBaseline, boardGroup, loadBoard, loadClassPlayers, roundOrder,
} from "../../utils/scoutTerminal";
import { ShareGraphicDialog } from "../../pages/Whiteboard";
import { renderGraphic, saveGraphic } from "../../utils/savedGraphics";
import { loadPhotosDoc, loadPlayerDoc, loadSchoolDoc } from "../../utils/photoDocs";
import { renderShareImage } from "../../utils/exportImages";
import { gradeDisplay } from "../boardKit";
import PlayerEvalGraphic, { quoteRoomOf, quoteTextOf } from "../PlayerEvalGraphic";
import { ShareImagePreview } from "../ShareSheet";
import { SimReportStory } from "../draftSim/SimShareCards";
import { loadHeadshot } from "../draftSim/simHeadshots";
import { loadSimSetup } from "../../utils/draftSim/data";
import { simUrl } from "../../utils/draftSim/share";
import { useAuth } from "../../context/AuthContext";
import { myCreator, saveCreator, CREATOR_THEMES } from "../../utils/creators";
import { CreatorPageView, kindLabel, mockTitle } from "../../pages/CreatorPage";
import { fetchNflBranding } from "../../utils/draftProfileData";
import { VerifiedCardBody, VERIFIED_CARD_STYLE } from "../VerifiedNameBadge";
import UserAvatar from "../UserAvatar";
import AvatarPicker from "../AvatarPicker";
import {
  MOCK_MAX, PAGE_CLASSES, PAGE_DEPTHS, SITE, SPOTLIGHT_MAX, addTake, loadCreatorMocks, editTake, loadPlayerIndex, loadPublicEvals, loadTagOptions, loadTakes, pageOf, pageUrl, removeTake, suggestTags,
} from "../../utils/creatorPage";

// The gold action buttons: Bebas, like the titles (user, 2026-12-11).
const ACTION = { fontFamily: T.head, fontSize: 19, fontWeight: 400, letterSpacing: ".05em", paddingTop: 2 };
const SECTIONS = [["board", "Board"], ["lists", "Lists"], ["evals", "Evaluations"], ["mocks", "Mocks"]];
const ACCENTS = ["#f6a21d", "#22c55e", "#ef4444", "#2dd4bf", "#a78bfa", "#60a5fa", "#f97316", "#e93d82", "#ffffff"];
// Creators get 2027–2029 for now (user, 2026-12-11).
const LIST_CLASSES = ["2027", "2028", "2029"];
const today = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }).toUpperCase();
const canCopyImage = () => typeof window !== "undefined" && !!window.ClipboardItem && !!navigator.clipboard?.write;
const download = (href, name) => { const a = document.createElement("a"); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
const fileSafe = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "list";
const readDraft = (key, blank) => { try { const x = JSON.parse(localStorage.getItem(key) || "{}"); return { ...blank, ...x, opts: { ...blank.opts, ...(x.opts || {}) } }; } catch { return blank; } };
const writeDraft = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };

// ── Little terminal pieces ──
function Field({ label, children, style }) {
  return <div style={style}><div className="st-label" style={{ marginBottom: 7 }}>{label}</div>{children}</div>;
}
function Seg({ value, options, onChange }) {
  return (
    <div className="st-seg">
      {options.map(([k, l]) => <button key={k} type="button" className={value === k ? "on" : ""} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  );
}
function Toggle({ on, onClick, children, disabled }) {
  return <button type="button" className={`st-chip${on ? " st-chip-on" : ""}`} onClick={onClick} disabled={disabled}>{on ? "✓ " : "+ "}{children}</button>;
}
// Collapsible "Options", closed to start; shows how many are changed.
function Options({ changed, onReset, children }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="st-card" style={{ padding: 0 }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", border: 0, background: "transparent", color: T.text, padding: "16px 18px", textAlign: "left" }}>
        <span style={{ display: "inline-block", width: 12, color: T.dim, transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }}>▸</span>
        <span style={{ fontWeight: 650, fontSize: 14.5 }}>Options</span>
        <span style={{ color: T.faint, fontSize: 13 }}>{changed ? `${changed} changed` : "Add or take things off the graphic"}</span>
      </button>
      {open && (
        <div style={{ padding: "0 18px 18px", display: "grid", gap: 16 }}>
          {children}
          {changed > 0 && <div><button type="button" className="st-btn st-btn-ghost" onClick={onReset}>Reset options</button></div>}
        </div>
      )}
    </section>
  );
}
function Preview({ src, busy, failed, alt, children, note, isMobile }) {
  return (
    <section className="st-card" style={{ position: isMobile ? "static" : "sticky", top: "calc(var(--wd-nav-offset, 66px) + 14px)" }}>
      <div style={{ opacity: busy && src ? 0.55 : 1, transition: "opacity .15s" }}>
        <ShareImagePreview src={src} alt={alt} failed={failed} failedText="Couldn't draw the graphic. Try again." />
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>{children}</div>
      {note && <div style={{ color: T.dim, fontSize: 12.5, marginTop: 10 }}>{note}</div>}
    </section>
  );
}
// A row of swatches plus a "custom" one (the browser's color picker).
// presets: [[value, label, swatch css]]; value "" etc. allowed.
function ColorPick({ value, onChange, presets }) {
  const isPreset = presets.some(([v]) => v === value);
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : "#f6a21d";
  const ring = (on) => (on ? `0 0 0 2px ${T.bg}, 0 0 0 4px ${T.text}` : "inset 0 0 0 1px rgba(255,255,255,.18)");
  return (
    <div style={{ display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center", minHeight: 40 }}>
      {presets.map(([v, label, bg]) => (
        <button key={v || "auto"} type="button" title={label} aria-label={label} onClick={() => onChange(v)}
          style={{ width: 24, height: 24, padding: 0, borderRadius: "50%", background: bg || v, border: 0, boxShadow: ring(value === v) }} />
      ))}
      <label title="Pick any color" style={{ position: "relative", width: 24, height: 24, borderRadius: "50%", cursor: "pointer", boxShadow: ring(!isPreset),
        background: isPreset ? "conic-gradient(#ef4444, #f6a21d, #22c55e, #2dd4bf, #60a5fa, #a78bfa, #e93d82, #ef4444)" : hex }}>
        <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} aria-label="Pick any color"
          style={{ position: "absolute", inset: 0, opacity: 0, width: "100%", height: "100%", cursor: "pointer", border: 0, padding: 0 }} />
      </label>
    </div>
  );
}
const ACCENT_PRESETS = ACCENTS.map((c) => [c, c]);
const BASE_PRESETS = [
  ["", "Match the accent color", "linear-gradient(135deg, rgba(255,255,255,.35), rgba(0,0,0,.6))"],
  ["navy", "We-Draft.com navy", "#0a3a6e"], ["black", "Black", "#15171c"],
  ["#5b0f16", "#5b0f16"], ["#0b4a2c", "#0b4a2c"], ["#2f1d69", "#2f1d69"], ["#4a1d05", "#4a1d05"], ["#3b3f48", "#3b3f48"],
];
const changedCount = (opts, blank) => Object.keys(blank).filter((k) => opts[k] !== blank[k]).length;
const twoCols = (isMobile) => ({ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1fr) 420px", gap: 18, alignItems: "start" });

// rows / byKey: the terminal's player rows; myEvals: { key: eval };
// lists: their saved lists (users/{uid}/scoutLists).
// theme: their creator theme ({ base, corner } or null).
export default function GraphicsMode({ uid, owner, rows, byKey, myEvals, lists, theme = null, creator = false, isMobile }) {
  const [section, setSection] = useState(() => { try { return localStorage.getItem("wd-plus-creator-section") || "lists"; } catch { return "lists"; } });
  const pick = (k) => { setSection(k); try { localStorage.setItem("wd-plus-creator-section", k); } catch { /* private */ } };
  // Graphics, and (creators only) My Page — their public page's settings.
  const [area, setArea] = useState(() => { try { const a = localStorage.getItem("wd-plus-creator-area"); return creator && ["page", "settings"].includes(a) ? a : "graphics"; } catch { return "graphics"; } });
  const goArea = (k) => { setArea(k); try { localStorage.setItem("wd-plus-creator-area", k); } catch { /* private */ } };
  const areaBtn = (k, label) => (
    <button key={k} type="button" onClick={() => goArea(k)} aria-pressed={area === k}
      style={{ border: 0, background: "transparent", padding: "0 0 4px", fontFamily: T.head, fontSize: 34, letterSpacing: ".03em", lineHeight: 1, cursor: "pointer",
        color: area === k ? T.text : T.faint, borderBottom: `3px solid ${area === k ? T.gold : "transparent"}` }}>{label}</button>
  );
  return (
    <div style={{ maxWidth: 1180, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 22, flexWrap: "wrap" }}>
        {creator ? <>{areaBtn("graphics", "Graphics")}{areaBtn("page", "My Page")}{areaBtn("settings", "Settings")}</>
          : <span style={{ fontFamily: T.head, fontSize: 34, letterSpacing: ".03em", lineHeight: 1 }}>Graphics</span>}
        <span style={{ color: T.faint, fontSize: 13.5 }}>
          {area === "page" ? "Your page on We-Draft.com, in your colors." : area === "settings" ? "Your name, picture, socials, colors and page." : "Your board, your own lists, your evaluations and your mocks, ready to post."}
        </span>
      </div>
      {area === "page" ? <div style={{ marginTop: 20 }}><MyPage theme={theme} onSettings={() => goArea("settings")} /></div>
        : area === "settings" ? <div style={{ marginTop: 20 }}><CreatorSettings isMobile={isMobile} /></div> : (
        <>
          <div style={{ borderBottom: `1px solid ${T.line}`, margin: "10px 0 20px" }}>
            {SECTIONS.map(([k, l]) => <button key={k} type="button" className={`st-tab${section === k ? " st-tab-on" : ""}`} onClick={() => pick(k)}>{l}</button>)}
          </div>
          {section === "board" && <BoardGraphics uid={uid} owner={owner} />}
          {section === "lists" && <ListGraphics uid={uid} owner={owner} rows={rows} byKey={byKey} lists={lists} theme={theme} isMobile={isMobile} />}
          {section === "evals" && <EvalGraphics uid={uid} owner={owner} byKey={byKey} myEvals={myEvals} theme={theme} isMobile={isMobile} />}
          {section === "mocks" && <MockGraphics uid={uid} theme={theme} isMobile={isMobile} />}
        </>
      )}
    </div>
  );
}

// ── My Page ──
// Their page (/creator/{profileId}, pages/CreatorPage.jsx): what's on it,
// the Rankings (from their Whiteboard), the Spotlights, their Takes — with
// the page itself, live, below. They can work on it while it's private; it
// opens to the public from Settings. Page settings save through
// server/creators.js (save { page }); Takes write straight to
// users/{uid}/takes (firestore.rules).
function MyPage({ theme, onSettings }) {
  const { user, profile, patchProfile } = useAuth();
  const [me, setMe] = useState(null);
  const [err, setErr] = useState("");
  const [page, setPage] = useState(null);
  const [savedKey, setSavedKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [evals, setEvals] = useState(null);
  const [takesKey, setTakesKey] = useState(0);
  const [edTab, setEdTab] = useState(() => { try { return localStorage.getItem("wd-plus-creator-pagetab") || "evals"; } catch { return "evals"; } });
  const [spotQ, setSpotQ] = useState("");
  const [myMocks, setMyMocks] = useState(null);
  const [nflBrand, setNflBrand] = useState({});
  const reloadMocks = () => { if (user?.uid) { setMyMocks(null); loadCreatorMocks(user.uid, { own: true }).then(setMyMocks); } };
  useEffect(() => { reloadMocks(); fetchNflBranding().then((b) => setNflBrand(b || {})).catch(() => {}); }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickTab = (k) => { setEdTab(k); try { localStorage.setItem("wd-plus-creator-pagetab", k); } catch { /* private mode */ } };
  useEffect(() => {
    myCreator().then((m) => { setMe(m); const p = pageOf(m.page); setPage(p); setSavedKey(JSON.stringify(p)); }).catch((e) => setErr(e.message));
  }, []);
  useEffect(() => {
    if (!user?.uid) return;
    Promise.all([loadPublicEvals(user.uid), loadPlayerIndex().catch(() => new Map())]).then(([list, idx]) =>
      setEvals(list.map((e) => { const p = idx.get(e.id); return { ...e, name: p?.name || e.name || "Player", sub: p ? [p.pos, p.school].filter(Boolean).join(" · ") : "" }; })));
  }, [user?.uid]);
  if (err) return <section className="st-card" style={{ color: T.weak, fontSize: 14 }}>{err}</section>;
  if (!page) return <section className="st-card"><span className="st-live" style={{ color: T.dim, fontSize: 14 }}>Loading…</span></section>;
  const set = (patch) => { setPage((p) => ({ ...p, ...patch })); setNote(""); };
  const dirty = JSON.stringify(page) !== savedKey;
  const save = async () => {
    setBusy(true); setNote("");
    try {
      const r = await saveCreator({ page });
      if (r.profile) patchProfile(r.profile);
      setSavedKey(JSON.stringify(page));
      setNote("Saved.");
    } catch (e) { setNote(e.message); } finally { setBusy(false); }
  };
  const url = `${SITE}${pageUrl(me.profileId)}`;
  const isPublic = page.on;
  const share = async () => {
    const data = { title: `${profile?.username || "My"} on We-Draft.com`, text: "My NFL Draft evaluations, rankings, mock drafts and takes", url };
    try { if (navigator.share) { await navigator.share(data); return; } } catch { return; }
    try { await navigator.clipboard.writeText(url); setNote("Link copied. Paste it anywhere to share."); } catch { setNote(url); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(url); setNote("Link copied."); } catch { setNote(url); } };
  const spotIds = page.spotlights;
  const firstPublicMock = (myMocks || []).find((m) => !m.private)?.key || "";
  const toggleMock = (key) => set({ mockSel: page.mockSel.includes(key) ? page.mockSel.filter((x) => x !== key) : [...page.mockSel, key].slice(0, MOCK_MAX) });
  const toggleSpot = (id) => set({ spotlights: spotIds.includes(id) ? spotIds.filter((x) => x !== id) : [...spotIds, id].slice(0, SPOTLIGHT_MAX) });
  // The preview: the page as it'll look, with what's on screen (saved or not).
  const info = {
    uid: user?.uid, profileId: me.profileId, page, takesKey,
    user: { username: profile?.username || me.username || "You", avatar: profile?.avatar || null, theme: theme || null, socials: me.socials || {} },
  };
  const sq = spotQ.trim().toLowerCase();
  const spotList = (evals || []).filter((e) => !sq || e.name.toLowerCase().includes(sq) || (e.sub || "").toLowerCase().includes(sq));
  // The editor's tabs match the page's, and the preview follows along.
  const ED_TABS = [["evals", "Evaluations", "evals"], ["ranks", "Rankings", "ranks"], ["mocks", "Mock Drafts", "mocks"], ["takes", "Takes", "takes"]];
  const showToggle = (key, label) => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", paddingBottom: 12, borderBottom: `1px solid ${T.line}` }}>
      <span style={{ flex: 1, minWidth: 200, fontWeight: 650, fontSize: 15 }}>{label}</span>
      <Seg value={page[key] ? "on" : "off"} onChange={(v) => set({ [key]: v === "on" })} options={[["off", "Hidden"], ["on", "On my page"]]} />
    </div>
  );
  return (
    <div style={{ display: "grid", gap: 14 }}>
      {!isPublic && (
        <section className="st-card" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", boxShadow: `inset 3px 0 0 ${T.gold}` }}>
          <div style={{ flex: 1, minWidth: 240, fontSize: 14.5, lineHeight: 1.55 }}>
            You can work on your page without making it public. Open your page to the public in settings.
          </div>
          <button type="button" className="st-btn" onClick={onSettings}>Go to Settings</button>
        </section>
      )}

      {/* Link + Share (only once it's public) + Save. */}
      <section className="st-card" style={{ display: "grid", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ flex: 1, minWidth: 200, color: isPublic ? T.text : T.faint, fontSize: 13.5, fontWeight: 600 }}>{url.replace("https://", "")}</span>
          <button type="button" className="st-btn st-btn-gold" style={ACTION} disabled={!isPublic} title={isPublic ? "Share your page" : "Open your page to the public in Settings first"} onClick={share}>Share</button>
          <button type="button" className="st-btn" disabled={!isPublic} title={isPublic ? "Copy the link" : "Open your page to the public in Settings first"} onClick={copy}>Copy link</button>
          <a className="st-btn st-btn-ghost" href={pageUrl(me.profileId)} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>Open my page ↗</a>
        </div>
        <Field label="One line under your name (optional)">
          <input value={page.tagline} onChange={(e) => set({ tagline: e.target.value.slice(0, 140) })} placeholder="Host of the Draft Room · Big board updated weekly" style={{ width: "100%", padding: "10px 12px", fontSize: 14 }} />
        </Field>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="st-btn st-btn-gold" style={ACTION} disabled={busy || !dirty} onClick={save}>{dirty ? "Save page" : "Saved"}</button>
          {note && <span style={{ color: T.dim, fontSize: 13 }}>{note}</span>}
        </div>
      </section>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {ED_TABS.map(([k, l, key]) => (
          <button key={k} type="button" className={`st-tab${edTab === k ? " st-tab-on" : ""}`} onClick={() => pickTab(k)}
            style={{ fontFamily: T.head, fontSize: 20, fontWeight: 400, letterSpacing: ".04em", padding: "6px 16px", borderRadius: 10, border: 0, cursor: "pointer", background: edTab === k ? T.gold : T.panel, color: edTab === k ? "#111" : page[key] ? T.text : T.faint }}>
            {l}{!page[key] && <span style={{ fontFamily: "inherit", fontSize: 13, marginLeft: 6, opacity: 0.7 }}>(hidden)</span>}
          </button>
        ))}
      </div>

      {edTab === "evals" && (
        <section className="st-card" style={{ display: "grid", gap: 12 }}>
          {showToggle("evals", "Evaluations tab (+ Recent column)")}
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontWeight: 650, fontSize: 15 }}>Spotlights</span>
            <span style={{ color: T.faint, fontSize: 13 }}>{spotIds.length ? `${spotIds.length} picked (up to ${SPOTLIGHT_MAX})` : "Your top 5 (highest on your Whiteboard you've evaluated)"}</span>
            <div style={{ flex: 1 }} />
            {spotIds.length > 0 && <button type="button" className="st-btn st-btn-ghost" onClick={() => set({ spotlights: [] })}>Back to my top 5</button>}
          </div>
          <div style={{ color: T.dim, fontSize: 13.5 }}>Pick the players to feature on your Evaluations tab, in the order you tap them.</div>
          {spotIds.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {spotIds.map((id, n) => { const e = (evals || []).find((x) => x.id === id); return (
                <button key={id} type="button" className="st-chip st-chip-on" onClick={() => toggleSpot(id)} title="Remove">{n + 1}. {e?.name || "Player"} ✕</button>
              ); })}
            </div>
          )}
          <input value={spotQ} onChange={(e) => setSpotQ(e.target.value)} placeholder="Search your evaluations (name, position or school)" style={{ width: "100%", padding: "9px 12px", fontSize: 13.5 }} />
          <div className="st-scroll" style={{ display: "grid", gap: 4, maxHeight: 340 }}>
            {evals === null ? <span className="st-live" style={{ color: T.dim, fontSize: 13.5 }}>Loading your evaluations…</span>
              : !evals.length ? <span style={{ color: T.faint, fontSize: 13.5 }}>No public evaluations yet. Make one public on a player page or in Scout.</span>
              : !spotList.length ? <span style={{ color: T.faint, fontSize: 13.5 }}>No evaluations match “{spotQ}”.</span>
              : spotList.map((e) => {
                const n = spotIds.indexOf(e.id);
                return (
                  <button key={e.id} type="button" className="st-row" onClick={() => toggleSpot(e.id)}
                    style={{ display: "flex", alignItems: "center", gap: 10, border: 0, textAlign: "left", color: T.text, background: n >= 0 ? T.raised : "transparent", boxShadow: n >= 0 ? `inset 3px 0 0 ${T.gold}` : "none", borderRadius: 10, padding: "7px 12px" }}>
                    <span style={{ width: 22, textAlign: "center", fontWeight: 800, color: n >= 0 ? T.gold : T.faint }}>{n >= 0 ? n + 1 : "+"}</span>
                    <GradePill grade={e.grade} size="sm" />
                    <span style={{ flex: 1, minWidth: 0, fontWeight: 650, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.name}</span>
                    {e.sub && <span style={{ color: T.faint, fontSize: 12.5 }}>{e.sub}</span>}
                  </button>
                );
              })}
          </div>
          <div style={{ color: T.faint, fontSize: 12.5 }}>Player search for visitors is in Settings.</div>
        </section>
      )}

      {edTab === "ranks" && (
        <section className="st-card" style={{ display: "grid", gap: 14 }}>
          {showToggle("ranks", "Rankings tab")}
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 220, color: T.dim, fontSize: 13.5, lineHeight: 1.55 }}>Configure your ranks using Whiteboard. Your page shows your Whiteboard as it is: reorder players there and the page follows.</div>
            <a className="st-btn" href="/whiteboard" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>Open Whiteboard ↗</a>
          </div>
          <div style={{ display: "flex", gap: 22, flexWrap: "wrap" }}>
            <Field label="Whiteboard class"><Seg value={page.cls} onChange={(v) => set({ cls: v })} options={PAGE_CLASSES.map((c) => [c, c])} /></Field>
            <Field label="At each position"><Seg value={String(page.depth)} onChange={(v) => set({ depth: Number(v) })} options={PAGE_DEPTHS.map((n) => [String(n), n ? `Top ${n}` : "All ranked"])} /></Field>
          </div>
          <div><Toggle on={page.rankGrades} onClick={() => set({ rankGrades: !page.rankGrades })}>Show my draft grade beside each player</Toggle></div>
          <div style={{ color: T.faint, fontSize: 12.5, marginTop: -6 }}>{page.rankGrades ? "Grades from your public evaluations. " : ""}Visitors see 10 at a time, with a button for the next 10.</div>
        </section>
      )}

      {edTab === "mocks" && (
        <section className="st-card" style={{ display: "grid", gap: 12 }}>
          {showToggle("mocks", "Mock Drafts tab")}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ flex: 1, minWidth: 220, color: T.dim, fontSize: 13.5, lineHeight: 1.55 }}>Add mocks two ways: run a Draft Sim and save it public, or write one in the mock editor. A whole draft shows as a board; a team's sim shows its haul.</span>
            <a className="st-btn st-btn-gold" style={{ ...ACTION, textDecoration: "none" }} href="/draftsim" target="_blank" rel="noopener noreferrer">Draft Sim ↗</a>
            <a className="st-btn" href="/mocks/create" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>Mock editor ↗</a>
            <a className="st-btn st-btn-ghost" href="/mocks/my" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>My mocks ↗</a>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontWeight: 650, fontSize: 15 }}>On your page</span>
            <span style={{ color: T.faint, fontSize: 13 }}>{page.mockSel.length ? `${page.mockSel.length} picked (up to ${MOCK_MAX}), in this order` : "Your most recent one (pick to choose)"}</span>
            <div style={{ flex: 1 }} />
            {page.mockSel.length > 0 && <button type="button" className="st-btn st-btn-ghost" onClick={() => set({ mockSel: [] })}>Back to most recent</button>}
            <button type="button" className="st-btn st-btn-ghost" onClick={reloadMocks}>Refresh</button>
          </div>
          <div className="st-scroll" style={{ display: "grid", gap: 4, maxHeight: 380 }}>
            {myMocks === null ? <span className="st-live" style={{ color: T.dim, fontSize: 13.5 }}>Loading your mocks…</span>
              : !myMocks.length ? <span style={{ color: T.faint, fontSize: 13.5 }}>No mocks yet. Run a Draft Sim or open the mock editor above.</span>
              : myMocks.map((m) => {
                const n = page.mockSel.indexOf(m.key);
                const isDefault = !page.mockSel.length && m.key === firstPublicMock;
                return (
                  <button key={m.key} type="button" className="st-row" disabled={m.private} onClick={() => toggleMock(m.key)}
                    title={m.private ? "Private. Make it public in the mock editor to show it." : ""}
                    style={{ display: "flex", alignItems: "center", gap: 10, border: 0, textAlign: "left", color: m.private ? T.faint : T.text, background: n >= 0 || isDefault ? T.raised : "transparent", boxShadow: n >= 0 ? `inset 3px 0 0 ${T.gold}` : "none", borderRadius: 10, padding: "8px 12px", cursor: m.private ? "not-allowed" : "pointer" }}>
                    <span style={{ width: 22, textAlign: "center", fontWeight: 800, color: n >= 0 ? T.gold : T.faint }}>{n >= 0 ? n + 1 : isDefault ? "★" : "+"}</span>
                    <span style={{ flexShrink: 0, fontSize: 10.5, fontWeight: 800, letterSpacing: ".08em", color: m.kind === "sim" ? "#7dd3fc" : T.gold, width: 108, whiteSpace: "nowrap" }}>{kindLabel(m).toUpperCase()}</span>
                    <span style={{ flex: 1, minWidth: 0, fontWeight: 650, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{mockTitle(m, nflBrand)}</span>
                    <span style={{ color: T.faint, fontSize: 12.5, whiteSpace: "nowrap" }}>{m.year} · {m.full ? "full draft" : `${m.picks.length} picks`} · {new Date(m.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}{m.private ? " · private" : ""}</span>
                  </button>
                );
              })}
          </div>
        </section>
      )}

      {edTab === "takes" && (
        <>
          <section className="st-card">{showToggle("takes", "Takes tab")}<div style={{ color: T.dim, fontSize: 13.5, marginTop: 12 }}>Your blog. Posts show on your page newest first, with the players and teams you tagged linked.</div></section>
          <TakesManager uid={user?.uid} onChange={() => setTakesKey((k) => k + 1)} pin={page.pin} onPin={(id) => set({ pin: id })} />
        </>
      )}

      <section className="st-card" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 18px", borderBottom: `1px solid ${T.line}` }}>
          <span style={{ fontWeight: 650, fontSize: 14.5 }}>Preview</span>
          <span style={{ color: T.faint, fontSize: 13 }}>{isPublic ? "Public" : "Only you can see it"}{dirty ? " · unsaved changes" : ""}</span>
        </div>
        <CreatorPageView info={info} embedded tab={edTab} />
      </section>
    </div>
  );
}

// ── Takes: their blog posts, with players and college teams tagged ──
// Tagging: search any player or school, or tap a suggestion — names it
// finds in what they wrote.
// pin / onPin: the Take pinned to the top of their page (page.pin — saved
// with the page's Save).
function TakesManager({ uid, onChange, pin = "", onPin }) {
  const [takes, setTakes] = useState(null);
  const [options, setOptions] = useState([]);
  const [text, setText] = useState("");
  const [tags, setTags] = useState([]);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(""); // take id
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const reload = () => loadTakes(uid).then(setTakes);
  useEffect(() => { if (uid) reload(); loadTagOptions().then(setOptions); }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps
  const qq = q.trim().toLowerCase();
  // Exact name first, then names that start with it, then the rest.
  const rankHit = (o) => { const n = o.name.toLowerCase(); return n === qq ? 0 : n.startsWith(qq) ? 1 : 2; };
  const hits = qq.length >= 2 ? options.filter((o) => o.name.toLowerCase().includes(qq) && !tags.some((t) => t.kind === o.kind && t.id === o.id)).sort((a, b) => rankHit(a) - rankHit(b)).slice(0, 8) : [];
  const sugg = useMemo(() => suggestTags(text, options, tags), [text, options, tags]);
  const addTag = (o) => { setTags((t) => (t.length >= 12 ? t : [...t, o])); setQ(""); };
  const reset = () => { setText(""); setTags([]); setEditing(""); setQ(""); };
  const post = async () => {
    if (!text.trim()) return;
    setBusy(true); setNote("");
    try {
      if (editing) await editTake(uid, editing, text, tags); else await addTake(uid, text, tags);
      reset(); await reload(); onChange?.();
      setNote(editing ? "Updated." : "Posted.");
    } catch (e) { setNote(e.message || "Couldn't post it. Try again."); } finally { setBusy(false); }
  };
  const del = async (k) => {
    if (!window.confirm("Delete this take?")) return;
    await removeTake(uid, k.id).catch(() => {}); if (editing === k.id) reset(); await reload(); onChange?.();
  };
  const chip = (o, onClick) => (
    <button key={`${o.kind}${o.id}`} type="button" className="st-chip" onClick={onClick} title={o.sub}>{o.kind === "team" ? "🏈" : "@"} {o.name}</button>
  );
  return (
    <section className="st-card" style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        <span style={{ fontWeight: 650, fontSize: 15 }}>Takes</span>
        <span style={{ color: T.faint, fontSize: 13 }}>Your blog on your page. Tag the players and teams you're talking about.</span>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 3000))} rows={5} placeholder="What's your take? e.g. Jeremiah Smith is the best receiver prospect since Ja'Marr Chase…"
        style={{ width: "100%", padding: "11px 13px", fontSize: 14.5 }} />
      {sugg.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ color: T.faint, fontSize: 12.5 }}>Tag:</span>
          {sugg.map((o) => chip(o, () => addTag(o)))}
        </div>
      )}
      <div style={{ position: "relative" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tag a player or college team" style={{ width: "100%", padding: "9px 12px", fontSize: 13.5 }} />
        {hits.length > 0 && (
          <div style={{ position: "absolute", left: 0, right: 0, top: "calc(100% + 4px)", zIndex: 30, background: T.raised, borderRadius: 12, boxShadow: "0 18px 50px rgba(0,0,0,.55)", padding: 6, maxHeight: 300, overflowY: "auto" }}>
            {hits.map((o) => (
              <button key={`${o.kind}${o.id}`} type="button" className="st-row" onClick={() => addTag(o)}
                style={{ display: "block", width: "100%", textAlign: "left", border: 0, background: "transparent", color: T.text, borderRadius: 8, padding: "8px 10px" }}>
                <span style={{ fontWeight: 650, fontSize: 14 }}>{o.kind === "team" ? "🏈 " : ""}{o.name}</span>
                <span style={{ color: T.faint, fontSize: 12.5 }}> · {o.sub}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {tags.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {tags.map((o) => <button key={`${o.kind}${o.id}`} type="button" className="st-chip st-chip-on" onClick={() => setTags((t) => t.filter((x) => !(x.kind === o.kind && x.id === o.id)))} title="Remove">{o.kind === "team" ? "🏈" : "@"} {o.name} ✕</button>)}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" className="st-btn st-btn-gold" style={ACTION} disabled={busy || !text.trim()} onClick={post}>{editing ? "Update take" : "Post take"}</button>
        {editing && <button type="button" className="st-btn st-btn-ghost" onClick={reset}>Cancel</button>}
        <span style={{ color: T.faint, fontSize: 12.5 }}>{text.length}/3000</span>
        {note && <span style={{ color: T.dim, fontSize: 13 }}>{note}</span>}
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        {takes === null ? <span className="st-live" style={{ color: T.dim, fontSize: 13.5 }}>Loading…</span>
          : !takes.length ? <span style={{ color: T.faint, fontSize: 13.5 }}>No takes yet.</span>
          : takes.map((k) => (
            <div key={k.id} className="st-row" style={{ display: "flex", gap: 10, alignItems: "flex-start", background: T.panel2, borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: T.faint, fontSize: 12 }}>{new Date(k.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}{k.edited ? " · edited" : ""}{k.tags?.length ? ` · ${k.tags.map((g) => g.name).join(", ")}` : ""}</div>
                <div style={{ fontSize: 14, lineHeight: 1.5, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{k.text}</div>
              </div>
              {onPin && <button type="button" className={`st-btn ${pin === k.id ? "st-btn-gold" : "st-btn-ghost"}`} style={{ minHeight: 28, padding: "0 8px" }} title={pin === k.id ? "Unpin it (then Save)" : "Pin it to the top of your page (then Save)"} onClick={() => onPin(pin === k.id ? "" : k.id)}>{pin === k.id ? "📌 Pinned" : "Pin"}</button>}
              <button type="button" className="st-btn st-btn-ghost" style={{ minHeight: 28, padding: "0 8px" }} onClick={() => { setEditing(k.id); setText(k.text); setTags(k.tags || []); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit</button>
              <button type="button" className="st-btn st-btn-danger" style={{ minHeight: 28, padding: "0 8px" }} onClick={() => del(k)}>Delete</button>
            </div>
          ))}
      </div>
    </section>
  );
}

// ── Settings ──
// Their display name, profile picture, socials, colors, and whether their
// page is open to the public (user, 2026-12-11). The same save as the
// creator setup form (server/creators.js saveOwnProfile).
const SOCIAL_FIELDS = [["youtube", "YouTube"], ["x", "X"], ["instagram", "Instagram"], ["tiktok", "TikTok"], ["twitch", "Twitch"]];
function CreatorSettings({ isMobile }) {
  const { profile, patchProfile } = useAuth();
  const [me, setMe] = useState(null);
  const [err, setErr] = useState("");
  const [form, setForm] = useState(null);
  const [savedKey, setSavedKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [picker, setPicker] = useState(false);
  const [asking, setAsking] = useState(false); // "Are you sure?" before going public
  const [avatar, setAvatar] = useState(profile?.avatar || null);
  useEffect(() => {
    myCreator().then((m) => {
      setMe(m);
      const pg = pageOf(m.page);
      const f = { username: m.username || "", socials: { ...m.socials }, theme: m.theme || null, on: pg.on, search: pg.search };
      setForm(f); setSavedKey(JSON.stringify(f));
    }).catch((e) => setErr(e.message));
  }, []);
  if (err) return <section className="st-card" style={{ color: T.weak, fontSize: 14 }}>{err}</section>;
  if (!form) return <section className="st-card"><span className="st-live" style={{ color: T.dim, fontSize: 14 }}>Loading…</span></section>;
  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setNote(""); };
  const dirty = JSON.stringify(form) !== savedKey;
  const t = form.theme;
  const save = async () => {
    setBusy(true); setNote("");
    try {
      const r = await saveCreator({ username: form.username.trim(), socials: form.socials, theme: form.theme, page: { ...pageOf(me.page), on: form.on, search: form.search } });
      if (r.profile) patchProfile(r.profile);
      setMe((m) => ({ ...m, page: { ...pageOf(m.page), on: form.on, search: form.search } }));
      setSavedKey(JSON.stringify(form));
      setNote(form.on ? "Saved. Your page is public." : "Saved.");
    } catch (e) { setNote(e.message); } finally { setBusy(false); }
  };
  const swatch = (bg, on) => ({ width: 30, height: 30, borderRadius: "50%", border: 0, padding: 0, cursor: "pointer", background: bg, boxShadow: on ? `0 0 0 2px ${T.bg}, 0 0 0 4px ${T.text}` : "inset 0 0 0 1px rgba(255,255,255,.18)" });
  const name = form.username.trim() || "You";
  return (
    <div style={twoCols(isMobile)}>
      <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
        <section className="st-card" style={{ display: "grid", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <UserAvatar avatar={avatar} name={name} size={64} ring={T.gold} ringWidth={3} />
            <div>
              <button type="button" className="st-btn" onClick={() => setPicker(true)}>Change picture</button>
              <div style={{ color: T.faint, fontSize: 12.5, marginTop: 6 }}>A logo, or upload your own (your channel logo or a photo).</div>
            </div>
          </div>
          <AvatarPicker open={picker} onClose={() => setPicker(false)} current={avatar} name={name} onSaved={setAvatar} isMobile={isMobile} />
          <Field label="Display name">
            <input value={form.username} onChange={(e) => set({ username: e.target.value.slice(0, 40) })} placeholder="How your name shows across We-Draft.com" style={{ width: "100%", padding: "10px 12px", fontSize: 15 }} />
          </Field>
          <Field label="Socials (handle or link)">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
              {SOCIAL_FIELDS.map(([k, l]) => (
                <input key={k} value={form.socials[k] || ""} onChange={(e) => set({ socials: { ...form.socials, [k]: e.target.value } })} placeholder={l} style={{ padding: "9px 12px", fontSize: 13.5 }} />
              ))}
            </div>
          </Field>
        </section>

        <section className="st-card" style={{ display: "grid", gap: 14 }}>
          <Field label="Your colors (your card, your page, the start of your graphics)">
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button type="button" title="None (We-Draft.com default)" onClick={() => set({ theme: null })} style={{ ...swatch("transparent", !t), color: T.faint, fontWeight: 800 }}>∅</button>
              {CREATOR_THEMES.map((p) => (
                <button key={p.label} type="button" title={p.label} aria-label={p.label} onClick={() => set({ theme: { base: p.base, corner: p.corner } })}
                  style={swatch(`radial-gradient(circle at 78% 22%, ${p.corner} 0 32%, ${p.base} 34%)`, t && t.base === p.base && t.corner === p.corner)} />
              ))}
            </div>
          </Field>
          <div style={{ display: "flex", gap: 28, flexWrap: "wrap" }}>
            <Field label="Base color"><ColorPick value={t?.base || ""} onChange={(v) => set({ theme: { base: v || "#0a3a6e", corner: t?.corner || "#f6a21d" } })} presets={EVAL_BASES} /></Field>
            <Field label="Accent color"><ColorPick value={t?.corner || ""} onChange={(v) => set({ theme: { base: t?.base || "#0a3a6e", corner: v || "#f6a21d" } })} presets={ACCENT_PRESETS} /></Field>
          </div>
        </section>

        <section className="st-card" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontWeight: 650, fontSize: 15 }}>Player search on your page</div>
            <div style={{ color: T.dim, fontSize: 13.5, lineHeight: 1.55, marginTop: 4 }}>A search bar on your Evaluations tab: visitors look up any player you've graded and see your grade and evaluation (public evaluations only).</div>
          </div>
          <Seg value={form.search ? "on" : "off"} onChange={(v) => set({ search: v === "on" })} options={[["off", "Off"], ["on", "On"]]} />
        </section>

        <section className="st-card" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontWeight: 650, fontSize: 15 }}>Public page</div>
            <div style={{ color: T.dim, fontSize: 13.5, lineHeight: 1.55, marginTop: 4 }}>
              {form.on ? "Anyone can see your page, and it's linked from the card on your name." : "Off: only you can see your page. Work on it in My Page, then open it here."}
            </div>
          </div>
          <Seg value={form.on || asking ? "on" : "off"} onChange={(v) => { if (v === "on" && !form.on) setAsking(true); else { setAsking(false); set({ on: v === "on" }); } }} options={[["off", "Private"], ["on", "Public"]]} />
          {asking && (
            <div role="alertdialog" aria-label="Make your page public?" style={{ flexBasis: "100%", background: T.goldSoft, borderRadius: 12, padding: "14px 16px", display: "grid", gap: 10 }}>
              <div style={{ fontSize: 14.5, lineHeight: 1.55, fontWeight: 600 }}>Are you sure? This page will be viewable to the public and active on Google search.</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="st-btn st-btn-gold" onClick={() => { setAsking(false); set({ on: true }); }}>Yes, make it public</button>
                <button type="button" className="st-btn st-btn-ghost" onClick={() => setAsking(false)}>Cancel</button>
              </div>
            </div>
          )}
        </section>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="st-btn st-btn-gold" style={ACTION} disabled={busy || !dirty} onClick={save}>{busy ? "Saving…" : dirty ? "Save settings" : "Saved"}</button>
          {note && <span style={{ color: T.dim, fontSize: 13 }}>{note}</span>}
        </div>
      </div>

      {/* Their card, live. */}
      <section className="st-card" style={{ position: isMobile ? "static" : "sticky", top: "calc(var(--wd-nav-offset, 66px) + 14px)" }}>
        <div className="st-label" style={{ marginBottom: 10 }}>Your card</div>
        <div style={{ background: "#eef2f7", borderRadius: 12, padding: 16, display: "flex", justifyContent: "center" }}>
          <div style={{ ...VERIFIED_CARD_STYLE, maxWidth: "100%" }}>
            <VerifiedCardBody name={name}
              socials={{ ...form.socials, avatar, username: name, creator: true, theme: form.theme, page: form.on ? pageUrl(me.profileId) : "" }} />
          </div>
        </div>
        <div style={{ color: T.faint, fontSize: 12.5, marginTop: 10 }}>What people see when they hover or tap your name.</div>
      </section>
    </div>
  );
}

// ── Board ──
function BoardGraphics({ uid, owner }) {
  const [cls, setCls] = useState(LIST_CLASSES[0]);
  const [data, setData] = useState(null); // { board, players } for cls
  const [pos, setPos] = useState(null);
  useEffect(() => {
    let live = true;
    setData(null);
    Promise.all([loadBoard(uid, cls), loadClassPlayers(cls).catch(() => [])])
      .then(([board, players]) => live && setData({ board, players }))
      .catch(() => live && setData({ board: null, players: [] }));
    return () => { live = false; };
  }, [uid, cls]);

  // What the share dialog reads, in /whiteboard's shapes (as BoardMode.jsx builds it).
  const share = useMemo(() => {
    if (!data?.board) return null;
    const { board, players } = data;
    const byKey = new Map(players.map((p) => [p.key, p]));
    Object.entries(board.prospects || {}).forEach(([k, x]) => { if (!byKey.has(k)) byKey.set(k, { key: k, first: x.First || "", last: x.Last || "", pos: x.Position || "", school: x.School || "" }); });
    const known = (id) => byKey.has(id);
    const playerById = new Map([...byKey].map(([k, p]) => [k, { id: k, First: p.first, Last: p.last, School: p.school, Position: boardGroup(p.pos) }]));
    const bigLists = Object.fromEntries(BOARD_ROUNDS.map((r) => [r, roundOrder(board, r).filter(known)]));
    const placedByPos = Object.fromEntries(BOARD_POSITIONS.map((p) => [p, BOARD_ROUNDS.reduce((n, r) => n + board.board[r][p].filter(known).length, 0)]));
    const placed = Object.values(placedByPos).reduce((a, b) => a + b, 0);
    return { playerById, bigLists, placedByPos, placed, baseline: boardBaseline(board) };
  }, [data]);

  return (
    <section className="st-card" style={{ display: "grid", gap: 18 }}>
      <Field label="Class"><Seg value={cls} onChange={setCls} options={LIST_CLASSES.map((c) => [c, c])} /></Field>
      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 240, color: T.dim, fontSize: 14, lineHeight: 1.55 }}>
          {!data ? <span className="st-live">Loading your board…</span>
            : !share?.placed ? `Your ${cls} board is empty. Rank players in Board first, then make graphics of it here.`
            : `${share.placed} players on your ${cls} board. Top 5, Top 10 or the full list, of the whole board or one position, plus Risers, Fallers, Sleepers and more.`}
        </div>
        <button type="button" className="st-btn st-btn-gold" disabled={!share?.placed} onClick={() => setPos("ALL")} style={{ ...ACTION, minHeight: 42, padding: "2px 20px 0" }}>Make a board graphic</button>
      </div>
      {pos && share && (
        <ShareGraphicDialog pos={pos} onPos={setPos} onClose={() => setPos(null)}
          board={data.board.board} markers={data.board.markers} playerById={share.playerById} placedByPos={share.placedByPos}
          bigLists={share.bigLists} shortOf={{}} classYear={cls} owner={owner} uid={uid} baseline={share.baseline} />
      )}
    </section>
  );
}

// ── Lists ──
// Their theme (if they set one) is the starting base and corner colors.
const listOpts = (theme) => ({ photos: "headshot", pos: true, school: true, year: true, date: true, owner: true, grid: true, base: theme?.base || "" });
const listBlank = (theme) => ({ headline: "", sub: "", accent: theme?.corner || ACCENTS[0], mode: "top10", classYear: LIST_CLASSES[0], ids: [], tags: {}, opts: listOpts(theme) });
function ListGraphics({ uid, owner, rows, byKey, lists, theme, isMobile }) {
  const key = `wd-plus-listgfx-${uid}`;
  const LIST_OPTS = listOpts(theme);
  const [d, setD] = useState(() => {
    const x = readDraft(key, listBlank(theme));
    if (!LIST_CLASSES.includes(x.classYear)) x.classYear = LIST_CLASSES[0];
    if ("cta" in x.opts) { x.opts = { ...x.opts }; delete x.opts.cta; } // "Build yours" always shows now
    // The old Look switch → Base color.
    if (x.opts.look) { x.opts = { ...x.opts, base: x.opts.base || (x.opts.look === "navy" ? "navy" : "") }; delete x.opts.look; }
    return x;
  });
  const set = (patch) => setD((x) => { const n = { ...x, ...patch }; writeDraft(key, n); return n; });
  const setOpt = (patch) => set({ opts: { ...d.opts, ...patch } });
  const o = d.opts;
  const max = d.mode === "top5" ? 5 : 10;
  const ids = d.ids.slice(0, max);
  const [q, setQ] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState("");
  const blob = useRef(null);

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2 || !rows) return [];
    return rows.filter((r) => `${r.first} ${r.last} ${r.school}`.toLowerCase().includes(t)).slice(0, 12);
  }, [q, rows]);

  const players = useMemo(() => ids.map((id) => {
    const r = byKey.get(id);
    const tag = String(d.tags?.[id] || "").trim().toUpperCase();
    return r ? { id, First: r.first, Last: r.last, School: r.school, posLabel: boardGroup(r.pos) || r.pos, pills: tag ? [{ text: tag }] : [] } : null;
  }).filter(Boolean), [ids, byKey, d.tags]);
  const spec = useMemo(() => ({
    owner, pos: "ALL", color: d.accent, accent: d.accent, classYear: d.classYear, mode: d.mode, players, list: "custom",
    headline: (d.headline.trim() || "MY LIST").toUpperCase(), sub: d.sub.trim().toUpperCase(), date: today(), opts: { ...o, kicker: "" },
  }), [owner, d.accent, d.classYear, d.mode, players, d.headline, d.sub, o]);
  const specKey = JSON.stringify(spec);

  // Draw it (a beat after the last change).
  useEffect(() => {
    let live = true;
    setBusy(true);
    const t = setTimeout(() => {
      renderGraphic(spec)
        .then((b) => { if (!live) return; blob.current = b; setFailed(false); setUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(b); }); })
        .catch(() => live && setFailed(true))
        .finally(() => live && setBusy(false));
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [specKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (id) => { if (!d.ids.includes(id) && ids.length < max) set({ ids: [...ids, id] }); setQ(""); };
  const move = (i, dir) => { const n = [...ids]; const j = i + dir; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; set({ ids: n }); };
  const fromList = (id) => { const l = (lists || []).find((x) => x.id === id); if (!l) return; set({ ids: l.items.filter((k) => byKey.has(k)).slice(0, max), headline: d.headline || l.name }); };
  const ready = !busy && !!url && players.length > 0;
  const name = `we-draft-${fileSafe(d.headline || "my-list")}.png`;
  const copy = async () => {
    try { await navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob.current })]); setNote("Copied. Paste it into a post."); }
    catch { setNote("This browser can't copy images. Use Save image."); }
  };
  const keep = async () => {
    try { await saveGraphic(uid, spec, d.headline.trim() || "My list"); setSaved(specKey); setNote("Saved to your account. Find it in Profile → Boards."); }
    catch { setNote("Couldn't save it. Try again."); }
  };
  const flip = (k) => setOpt({ [k]: !o[k] });

  return (
    <div style={twoCols(isMobile)}>
      <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
        <section className="st-card" style={{ display: "grid", gap: 16 }}>
          <Field label="Title">
            <input value={d.headline} onChange={(e) => set({ headline: e.target.value.slice(0, 32) })} placeholder="Top WR Sleepers" style={{ width: "100%", padding: "10px 12px", fontSize: 15 }} />
          </Field>
          <Field label="Subtitle (optional)">
            <input value={d.sub} onChange={(e) => set({ sub: e.target.value.slice(0, 44) })} placeholder="Guys I'm higher on than everyone" style={{ width: "100%", padding: "10px 12px", fontSize: 14 }} />
          </Field>
          <div style={{ display: "flex", gap: 22, flexWrap: "wrap", alignItems: "flex-end" }}>
            <Field label="Size"><Seg value={d.mode} onChange={(v) => set({ mode: v })} options={[["top5", "Top 5"], ["top10", "Top 10"]]} /></Field>
            <Field label="Class"><Seg value={d.classYear} onChange={(v) => set({ classYear: v })} options={LIST_CLASSES.map((c) => [c, c])} /></Field>
          </div>
          <div style={{ display: "flex", gap: 28, flexWrap: "wrap" }}>
            <Field label="Base color"><ColorPick value={o.base} onChange={(v) => setOpt({ base: v })} presets={BASE_PRESETS} /></Field>
            <Field label="Accent color (and the numbers)"><ColorPick value={d.accent} onChange={(v) => set({ accent: v })} presets={ACCENT_PRESETS} /></Field>
          </div>
          {theme && (o.base !== theme.base || d.accent !== theme.corner) && (
            <div><button type="button" className="st-btn st-btn-ghost" onClick={() => set({ accent: theme.corner, opts: { ...o, base: theme.base } })}>Use my colors</button></div>
          )}
        </section>

        <section className="st-card">
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
            <span style={{ fontWeight: 650, fontSize: 14.5 }}>Players</span>
            <span style={{ color: T.faint, fontSize: 13 }}>{ids.length} of {max}</span>
            <div style={{ flex: 1 }} />
            {lists?.length > 0 && (
              <select value="" onChange={(e) => fromList(e.target.value)} style={{ padding: "7px 10px", fontSize: 13 }}>
                <option value="">Start from a saved list…</option>
                {lists.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.items.length})</option>)}
              </select>
            )}
            {ids.length > 0 && <button type="button" className="st-btn st-btn-ghost" onClick={() => set({ ids: [] })}>Clear</button>}
          </div>
          <div style={{ position: "relative" }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} disabled={ids.length >= max} placeholder={ids.length >= max ? `That's ${max}. Remove one to add another.` : rows ? "Add a player: search any name or school" : "Loading players…"}
              style={{ width: "100%", padding: "10px 12px", fontSize: 14 }} />
            {results.length > 0 && (
              <div style={{ position: "absolute", left: 0, right: 0, top: "calc(100% + 4px)", zIndex: 30, background: T.raised, borderRadius: 12, boxShadow: "0 18px 50px rgba(0,0,0,.55)", padding: 6, maxHeight: 320, overflowY: "auto" }}>
                {results.map((r) => (
                  <button key={r.key} type="button" className="st-row" onClick={() => add(r.key)} disabled={ids.includes(r.key)}
                    style={{ display: "block", width: "100%", textAlign: "left", border: 0, background: "transparent", color: T.text, borderRadius: 8, padding: "8px 10px" }}>
                    <span style={{ fontWeight: 650, fontSize: 14 }}>{r.first} {r.last}</span>
                    <span style={{ color: T.faint, fontSize: 12.5 }}> · {[r.pos, r.school, r.cls].filter(Boolean).join(" · ")}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
            {players.map((p, i) => (
              <div key={p.id} className="st-row" style={{ display: "flex", alignItems: "center", gap: 10, background: T.panel2, borderRadius: 10, padding: "6px 8px 6px 12px" }}>
                <span style={{ width: 20, textAlign: "right", color: T.dim, fontWeight: 700, fontSize: 13 }}>{i + 1}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  <span style={{ fontWeight: 650, fontSize: 14 }}>{p.First} {p.Last}</span>
                  <span style={{ color: T.faint, fontSize: 12.5 }}> · {p.posLabel} · {p.School}</span>
                </span>
                <input value={d.tags?.[p.id] || ""} onChange={(e) => set({ tags: { ...d.tags, [p.id]: e.target.value.slice(0, 14) } })} placeholder="Tag" title="A short tag on his row, like SLEEPER or RISING"
                  style={{ width: 96, padding: "5px 9px", fontSize: 12.5 }} />
                <button type="button" className="st-btn st-btn-ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} style={{ minHeight: 28, padding: "0 8px" }}>↑</button>
                <button type="button" className="st-btn st-btn-ghost" aria-label="Move down" disabled={i === players.length - 1} onClick={() => move(i, 1)} style={{ minHeight: 28, padding: "0 8px" }}>↓</button>
                <button type="button" className="st-btn st-btn-ghost" aria-label="Remove" onClick={() => set({ ids: ids.filter((x) => x !== p.id) })} style={{ minHeight: 28, padding: "0 8px" }}>✕</button>
              </div>
            ))}
            {!players.length && <div style={{ color: T.faint, fontSize: 13.5, padding: "4px 2px" }}>Search above to add players, or start from one of your saved lists.</div>}
          </div>
        </section>

        <Options changed={changedCount(o, LIST_OPTS)} onReset={() => set({ opts: LIST_OPTS })}>
          <Field label="Pictures"><Seg value={o.photos} onChange={(v) => setOpt({ photos: v })} options={[["headshot", "Headshots"], ["logo", "School logos"], ["none", "None"]]} /></Field>
          <Field label="Under each name">
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Toggle on={o.pos} onClick={() => flip("pos")}>Position</Toggle>
              <Toggle on={o.school} onClick={() => flip("school")}>School</Toggle>
            </div>
          </Field>
          <Field label="Header">
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Toggle on={o.year} onClick={() => flip("year")}>Class year</Toggle>
              <Toggle on={o.date} disabled={!o.year} onClick={() => flip("date")}>Date</Toggle>
              <Toggle on={o.owner} onClick={() => flip("owner")}>{owner ? `${owner}'s` : "Your name"}</Toggle>
            </div>
          </Field>
          <Field label="Look">
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <Toggle on={o.grid} onClick={() => flip("grid")}>Grid lines</Toggle>
            </div>
          </Field>
        </Options>
      </div>

      <Preview src={url} busy={busy} failed={failed} alt="Your list graphic" note={note} isMobile={isMobile}>
        <button type="button" className="st-btn st-btn-gold" style={ACTION} disabled={!ready} onClick={() => download(url, name)}>Save image</button>
        {canCopyImage() && <button type="button" className="st-btn" disabled={!ready} onClick={copy}>Copy image</button>}
        <button type="button" className="st-btn" disabled={!ready || saved === specKey} onClick={keep}>{saved === specKey ? "Saved to account" : "Save to account"}</button>
      </Preview>
    </div>
  );
}

// ── Evaluations ──
// Colors: base + corner like the lists, always starting on the school's
// ("" = the school's), with a way back (user, 2026-12-11). Written
// evaluation: theirs, a short one just for this graphic, or none.
const EVAL_OPTS = { headshot: true, logo: true, size: true, grade: true, by: true, strengths: true, weaknesses: true, badge: "" };
const EVAL_BLANK = { key: "", c1: "", c2: "", text: "", say: "mine", short: "", opts: EVAL_OPTS };
const TEXT_PRESETS = [["", "Automatic (from the colors)", "linear-gradient(135deg, rgba(255,255,255,.35), rgba(0,0,0,.6))"], ["#ffffff", "White"], ["#f6a21d", "Gold"], ["#7ee28b", "Green"], ["#60a5fa", "Blue"], ["#e93d82", "Pink"]];
const WD_COLORS = { color1: "#0a3a6e", color2: "#f6a21d" };
const EVAL_BASES = ["#0a3a6e", "#15171c", "#7f1d1d", "#14532d", "#3b1d6e", "#7c2d12", "#334155", "#0f766e"].map((c) => [c, c]);
const SCHOOL_SWATCH = "linear-gradient(135deg, rgba(255,255,255,.35), rgba(0,0,0,.6))";
function EvalGraphics({ uid, owner, byKey, myEvals, theme, isMobile }) {
  const draftKey = `wd-plus-evalgfx-${uid}`;
  const [d, setD] = useState(() => {
    const x = readDraft(draftKey, EVAL_BLANK);
    const o = { ...x.opts };
    // Older drafts kept colors and the quote in Options. "My colors" was
    // only ever the automatic start, so it goes back to the school's.
    if ("colors" in o) {
      const c = o.colors === "wd" ? WD_COLORS : o.colors === "custom" ? { color1: o.c1 || "", color2: o.c2 || "" } : null;
      x.c1 = c?.color1 || ""; x.c2 = c?.color2 || "";
    }
    if ("quote" in o) { x.say = !o.quote ? "none" : String(o.quoteText || "").trim() ? "short" : "mine"; x.short = o.quoteText || ""; }
    if (o.text !== undefined && !x.text) x.text = o.text;
    ["colors", "c1", "c2", "quote", "quoteText", "text"].forEach((k) => delete o[k]);
    return { ...x, opts: o };
  });
  const set = (patch) => setD((x) => { const n = { ...x, ...patch }; writeDraft(draftKey, n); return n; });
  const o = d.opts;
  const setOpt = (patch) => set({ opts: { ...o, ...patch } });
  const flip = (k) => setOpt({ [k]: !o[k] });
  const [q, setQ] = useState("");
  const mine = useMemo(() => Object.entries(myEvals || {})
    .map(([k, ev]) => ({ k, ev, r: byKey.get(k) }))
    .filter((x) => x.r && (x.ev.grade || x.ev.evaluation || x.ev.strengths?.length))
    .sort((a, b) => `${a.r.last}${a.r.first}`.localeCompare(`${b.r.last}${b.r.first}`)), [myEvals, byKey]);
  const shown = mine.filter((x) => !q.trim() || `${x.r.first} ${x.r.last} ${x.r.school} ${x.r.pos}`.toLowerCase().includes(q.trim().toLowerCase()));
  const sel = mine.find((x) => x.k === d.key) || mine[0] || null;

  // His player doc, school and headshot, once per player.
  const [base, setBase] = useState(null);
  useEffect(() => {
    if (!sel) return undefined;
    let live = true;
    setBase(null);
    const row = sel.r;
    (async () => {
      const p = row.wd ? await loadPlayerDoc(row.key).catch(() => null) : null;
      const player = { First: p?.First || row.first, Last: p?.Last || row.last, Position: p?.Position || row.pos, School: p?.School || row.school };
      const [sch, ph] = await Promise.all([loadSchoolDoc(player.School).catch(() => null), row.wd ? loadPhotosDoc(row.key).catch(() => null) : null]);
      const wt = p?.Weight ? (/^\d+$/.test(String(p.Weight).trim()) ? `${String(p.Weight).trim()} lbs` : String(p.Weight)) : "";
      if (live) setBase({
        key: row.key, player, cls: String(p?.Eligible || row.cls || ""),
        size: [p?.Height || "", wt].filter(Boolean).join(" · "),
        color1: sch?.Color1 || "#0055a5", color2: sch?.Color2 || "#f6a21d", logo: sch?.LogoDark || sch?.Logo1 || "",
        headshot: ph?.headshot?.url || "", site: (p?.Slug ? `we-draft.com/player/${p.Slug}` : "we-draft.com").toUpperCase(),
      });
    })().catch(() => live && setBase({ key: row.key, failed: true }));
    return () => { live = false; };
  }, [sel?.k]); // eslint-disable-line react-hooks/exhaustive-deps

  // The graphic's props: his report with the options applied.
  const props = useMemo(() => {
    if (!sel || !base || base.key !== sel.k || base.failed) return null;
    const ev = sel.ev;
    return {
      player: base.player,
      facts: [base.player.Position, base.player.School, base.cls].filter(Boolean).join(" · "),
      size: o.size ? base.size : "",
      color1: d.c1 || base.color1, color2: d.c2 || base.color2,
      logo: o.logo ? base.logo : "", headshot: o.headshot ? base.headshot : "", site: base.site,
      badge: (o.badge || "").trim().toUpperCase() || "MY SCOUTING REPORT",
      grade: o.grade && ev.grade ? gradeDisplay(ev.grade) : null, gradeLabel: o.grade ? ev.grade || "" : "", by: o.by ? owner : "",
      strengths: o.strengths ? ev.strengths || [] : [], weaknesses: o.weaknesses ? ev.weaknesses || [] : [],
      evaluation: d.say === "none" ? "" : d.say === "short" ? String(d.short || "").trim() : ev.evaluation || "",
      layout: "creator", textColor: d.text || "",
    };
  }, [sel, base, o, owner, d.c1, d.c2, d.text, d.say, d.short]);
  // How much writing fits under the rest of the card.
  const room = props ? quoteRoomOf(props) : null;
  const fullText = quoteTextOf(sel?.ev?.evaluation);

  const ref = useRef(null);
  const [img, setImg] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState("");
  const propsKey = props ? JSON.stringify(props) : "";
  useEffect(() => {
    if (!props) return undefined;
    let live = true;
    setBusy(true);
    const t = setTimeout(() => {
      if (!ref.current) return;
      renderShareImage(ref.current, { pixelRatio: 1.5, backgroundColor: "#06162c" })
        .then((u) => { if (live) { setImg(u); setFailed(false); } })
        .catch(() => live && setFailed(true))
        .finally(() => live && setBusy(false));
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [propsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (base?.failed) setFailed(true); }, [base]);

  if (!mine.length) {
    return <section className="st-card" style={{ color: T.dim, fontSize: 14 }}>No evaluations yet. Grade a player in Scout and you can make his graphic here.</section>;
  }
  const name = sel ? `WeDraft_${sel.r.first}${sel.r.last}_ScoutingReport.png`.replace(/[^\w.-]/g, "") : "";
  const ready = !!img && !busy && !!props;
  const copy = async () => {
    try { const b = await (await fetch(img)).blob(); await navigator.clipboard.write([new window.ClipboardItem({ "image/png": b })]); setNote("Copied. Paste it into a post."); }
    catch { setNote("This browser can't copy images. Use Save image."); }
  };
  const ev = sel?.ev || {};

  return (
    <div style={twoCols(isMobile)}>
      <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
        <section className="st-card">
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
            <span style={{ fontWeight: 650, fontSize: 14.5 }}>Your evaluations</span>
            <span style={{ color: T.faint, fontSize: 13 }}>{mine.length}</span>
            <div style={{ flex: 1 }} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a player" style={{ width: 220, padding: "8px 12px", fontSize: 13 }} />
          </div>
          <div className="st-scroll" style={{ display: "grid", gap: 4, maxHeight: 360 }}>
            {shown.map(({ k, ev: e, r }) => {
              const on = sel?.k === k;
              return (
                <button key={k} type="button" className="st-row" onClick={() => { set({ key: k }); setNote(""); }}
                  style={{ display: "flex", alignItems: "center", gap: 12, border: 0, textAlign: "left", color: T.text, background: on ? T.raised : "transparent", boxShadow: on ? `inset 3px 0 0 ${T.gold}` : "none", borderRadius: 10, padding: "8px 12px" }}>
                  <GradePill grade={e.grade} size="sm" />
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <span style={{ fontWeight: 650, fontSize: 14 }}>{r.first} {r.last}</span>
                    <span style={{ color: T.faint, fontSize: 12.5 }}> · {[r.pos, r.school, r.cls].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              );
            })}
            {!shown.length && <div style={{ color: T.faint, fontSize: 13.5, padding: 4 }}>Nobody matches that.</div>}
          </div>
        </section>

        <section className="st-card" style={{ display: "grid", gap: 14 }}>
          <Field label="Written evaluation">
            <Seg value={d.say} onChange={(v) => set({ say: v })} options={[["mine", "My evaluation"], ["short", "A short one for this graphic"], ["none", "None"]]} />
          </Field>
          {d.say === "mine" && room && (
            !fullText ? (
              <div style={{ color: T.dim, fontSize: 13.5, lineHeight: 1.55 }}>
                You haven't written an evaluation for him yet. <button type="button" className="st-btn st-btn-ghost" onClick={() => set({ say: "short" })} style={{ minHeight: 28, padding: "0 8px", color: T.gold }}>Write a short one</button>
              </div>
            ) : fullText.length > room.chars ? (
              <div style={{ color: T.dim, fontSize: 13.5, lineHeight: 1.55 }}>
                Yours is {fullText.length} characters and about {room.chars} fit, so the card cuts it off with "…".{" "}
                <button type="button" className="st-btn st-btn-ghost" onClick={() => set({ say: "short", short: d.short || "" })} style={{ minHeight: 28, padding: "0 8px", color: T.gold }}>Write a short one for this graphic</button>
              </div>
            ) : <div style={{ color: T.faint, fontSize: 13 }}>All of it fits on the card.</div>
          )}
          {d.say === "short" && (
            <div>
              <textarea value={d.short} onChange={(e) => set({ short: e.target.value.slice(0, 600) })} rows={4} autoFocus={!d.short}
                placeholder="A few lines just for this graphic. Your evaluation on the site doesn't change."
                style={{ width: "100%", padding: "10px 12px", fontSize: 14 }} />
              <div style={{ display: "flex", gap: 10, marginTop: 6, fontSize: 12.5, color: room && d.short.trim().length > room.chars ? T.weak : T.faint }}>
                <span>{d.short.trim().length}{room ? ` of about ${room.chars} that fit` : ""}</span>
                <div style={{ flex: 1 }} />
                {fullText && !d.short && <button type="button" className="st-btn st-btn-ghost" onClick={() => set({ short: fullText.slice(0, room?.chars || 300) })} style={{ minHeight: 26, padding: "0 8px", fontSize: 12.5 }}>Start from mine</button>}
              </div>
            </div>
          )}
        </section>

        <section className="st-card" style={{ display: "grid", gap: 16 }}>
          <div style={{ display: "flex", gap: 28, flexWrap: "wrap" }}>
            <Field label="Base color">
              <ColorPick value={d.c1} onChange={(v) => set({ c1: v })} presets={[["", "School color", base?.color1 || SCHOOL_SWATCH], ...EVAL_BASES]} />
            </Field>
            <Field label="Accent color (stripes, label and lines)">
              <ColorPick value={d.c2} onChange={(v) => set({ c2: v })} presets={[["", "School color", base?.color2 || SCHOOL_SWATCH], ...ACCENT_PRESETS]} />
            </Field>
          </div>
          <Field label="Text color (school line, quote mark, your name)"><ColorPick value={d.text} onChange={(v) => set({ text: v })} presets={TEXT_PRESETS} /></Field>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {(d.c1 || d.c2) ? <button type="button" className="st-btn" onClick={() => set({ c1: "", c2: "" })}>Back to school colors</button>
              : <span style={{ color: T.faint, fontSize: 13 }}>School colors{sel ? ` (${sel.r.school})` : ""}</span>}
            {theme && (d.c1 !== theme.base || d.c2 !== theme.corner) && <button type="button" className="st-btn st-btn-ghost" onClick={() => set({ c1: theme.base, c2: theme.corner })}>Use my colors</button>}
            {(d.c1 !== WD_COLORS.color1 || d.c2 !== WD_COLORS.color2) && <button type="button" className="st-btn st-btn-ghost" onClick={() => set({ c1: WD_COLORS.color1, c2: WD_COLORS.color2 })}>We-Draft.com colors</button>}
          </div>
        </section>

        <Options changed={changedCount(o, EVAL_OPTS)} onReset={() => set({ opts: EVAL_OPTS })}>
          <Field label="Top of the card">
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Toggle on={o.headshot} disabled={!!base && !base.headshot} onClick={() => flip("headshot")}>Headshot</Toggle>
              <Toggle on={o.logo} onClick={() => flip("logo")}>School logo</Toggle>
              <Toggle on={o.size} onClick={() => flip("size")}>Height &amp; weight</Toggle>
            </div>
          </Field>
          <Field label="Your report">
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Toggle on={o.grade} disabled={!ev.grade} onClick={() => flip("grade")}>Grade</Toggle>
              <Toggle on={o.by} onClick={() => flip("by")}>Scouted by {owner || "you"}</Toggle>
              <Toggle on={o.strengths} disabled={!ev.strengths?.length} onClick={() => flip("strengths")}>Strengths</Toggle>
              <Toggle on={o.weaknesses} disabled={!ev.weaknesses?.length} onClick={() => flip("weaknesses")}>Weaknesses</Toggle>
            </div>
          </Field>
          <Field label="Label at the top">
            <input value={o.badge} onChange={(e) => setOpt({ badge: e.target.value.slice(0, 24) })} placeholder="MY SCOUTING REPORT" style={{ width: 230, padding: "9px 12px", fontSize: 13.5 }} />
          </Field>
        </Options>
      </div>

      <Preview src={img} busy={busy || (!!sel && !props && !failed)} failed={failed} alt={sel ? `${sel.r.first} ${sel.r.last} scouting report` : ""} note={note} isMobile={isMobile}>
        <button type="button" className="st-btn st-btn-gold" style={ACTION} disabled={!ready} onClick={() => download(img, name)}>Save image</button>
        {canCopyImage() && <button type="button" className="st-btn" disabled={!ready} onClick={copy}>Copy image</button>}
      </Preview>
      {props && createPortal(<div style={{ position: "absolute", left: -9999, top: 0 }} aria-hidden="true"><PlayerEvalGraphic ref={ref} {...props} /></div>, document.body)}
    </div>
  );
}

// ── Mocks ──
// Their saved Draft Sims → the Draft Sim's own report card. A saved team
// ({ team, grade, picks } — share.js haulRecords) back into the card's haul
// shape; school logos from the schools, headshots when they're turned on.
const MOCK_OPTS = { colors: "team", c1: "", c2: "", grades: true, photos: false };
const teamName = (b, abbr) => (b?.Team ? `${b.City || ""} ${b.Team}`.trim() : abbr);
const whenOf = (ts) => { const d = ts?.toDate ? ts.toDate() : null; return d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""; };
function MockGraphics({ uid, theme, isMobile }) {
  const draftKey = `wd-plus-mockgfx-${uid}`;
  const [d, setD] = useState(() => readDraft(draftKey, { id: "", year: "", team: "all", opts: MOCK_OPTS }));
  const set = (patch) => setD((x) => { const n = { ...x, ...patch }; writeDraft(draftKey, n); return n; });
  const o = d.opts;
  const setOpt = (patch) => set({ opts: { ...o, ...patch } });
  const [sims, setSims] = useState(null);
  const [brands, setBrands] = useState({}); // year → branding
  useEffect(() => {
    let live = true;
    getDocs(query(collection(db, "users", uid, "draftSims"), orderBy("createdAt", "desc"), limit(40)))
      .then((snap) => live && setSims(snap.docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => (x.teams || []).some((t) => (t.picks || []).length))))
      .catch(() => live && setSims([]));
    return () => { live = false; };
  }, [uid]);
  const sim = (sims || []).find((x) => x.id === d.id) || (sims || [])[0] || null;
  // A carried-over sim has a second year under next.
  const years = sim ? [String(sim.year), ...(sim.next ? [String(sim.next.year)] : [])] : [];
  const year = years.includes(d.year) ? d.year : years[0] || "";
  const part = sim && sim.next && year === String(sim.next.year) ? sim.next : sim;
  const saved = (part?.teams || []).filter((t) => (t.picks || []).length);
  const team = saved.some((t) => t.team === d.team) ? d.team : "all";
  const shownTeams = team === "all" ? saved : saved.filter((t) => t.team === team);

  // Every year's branding the list needs (its logos), once each.
  useEffect(() => {
    const need = [...new Set((sims || []).flatMap((x) => [String(x.year), ...(x.next ? [String(x.next.year)] : [])]))].filter((y) => !brands[y]);
    if (!need.length) return;
    need.forEach((y) => loadSimSetup(y).then((st) => setBrands((b) => ({ ...b, [y]: st?.branding || {} }))).catch(() => setBrands((b) => ({ ...b, [y]: {} }))));
  }, [sims]); // eslint-disable-line react-hooks/exhaustive-deps
  const branding = brands[year] || null;

  // The card's teams: school logos (and headshots) in.
  const [cardTeams, setCardTeams] = useState(null);
  const pickKey = shownTeams.map((t) => t.team).join(",");
  useEffect(() => {
    if (!sim || !branding || !shownTeams.length) { setCardTeams(null); return undefined; }
    let live = true;
    setCardTeams(null);
    (async () => {
      const picks = shownTeams.flatMap((t) => t.picks);
      const schools = [...new Set(picks.map((p) => p.school).filter(Boolean))];
      const logos = Object.fromEntries(await Promise.all(schools.map((sc) => loadSchoolDoc(sc).then((x) => [sc, x?.LogoDark || x?.Logo1 || ""]).catch(() => [sc, ""]))));
      const heads = o.photos ? Object.fromEntries(await Promise.all(picks.map((p) => loadHeadshot(p.id).then((u) => [p.id, u || ""]).catch(() => [p.id, ""])))) : null;
      const colors = o.colors === "wd" ? WD_COLORS
        : o.colors === "mine" && theme ? { color1: theme.base, color2: theme.corner }
        : o.colors === "custom" ? { color1: o.c1, color2: o.c2 } : null;
      const out = shownTeams.map((t) => {
        const b = branding[t.team] || {};
        return {
          brand: colors ? { ...b, Color1: colors.color1 || b.Color1, Color2: colors.color2 || b.Color2 } : b,
          name: teamName(b, t.team),
          haul: {
            team: t.team, letter: t.grade || "",
            rows: t.picks.map((p) => ({
              pick: { overall: p.overall, round: p.round, via: p.via || null }, letter: p.grade || "",
              prospect: { id: p.id, First: p.first, Last: p.last, Position: p.pos, School: p.school, logoDark: logos[p.school] || "" },
            })),
          },
        };
      });
      if (live) setCardTeams({ teams: out, headshots: heads });
    })().catch(() => live && setCardTeams({ teams: [], headshots: null }));
    return () => { live = false; };
  }, [sim?.id, year, pickKey, branding, o.photos, o.colors, o.c1, o.c2, theme]); // eslint-disable-line react-hooks/exhaustive-deps

  const ref = useRef(null);
  const [img, setImg] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState("");
  const drawKey = cardTeams ? JSON.stringify([sim?.id, year, pickKey, o]) : "";
  useEffect(() => {
    if (!cardTeams?.teams.length) return undefined;
    let live = true;
    setBusy(true);
    const t = setTimeout(() => {
      if (!ref.current) return;
      renderShareImage(ref.current, { pixelRatio: 1.5, backgroundColor: "#06162c" })
        .then((u) => { if (live) { setImg(u); setFailed(false); } })
        .catch(() => live && setFailed(true))
        .finally(() => live && setBusy(false));
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [drawKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (sims === null) return <section className="st-card st-live" style={{ color: T.dim, fontSize: 14 }}>Loading your mocks…</section>;
  if (!sims.length) {
    return (
      <section className="st-card" style={{ color: T.dim, fontSize: 14, lineHeight: 1.6 }}>
        No saved mocks yet. Run one in the <a href="/draftsim" style={{ color: T.gold }}>Draft Sim</a>, hit Save at the end, and it shows up here.
      </section>
    );
  }
  const ready = !!img && !busy && !!cardTeams?.teams.length;
  const copy = async () => {
    try { const b = await (await fetch(img)).blob(); await navigator.clipboard.write([new window.ClipboardItem({ "image/png": b })]); setNote("Copied. Paste it into a post."); }
    catch { setNote("This browser can't copy images. Use Save image."); }
  };
  const solo = shownTeams.length === 1;
  const logoOf = (yr, abbr) => { const b = brands[yr]?.[abbr]; return b?.LogoDark || b?.Logo1 || ""; };

  return (
    <div style={twoCols(isMobile)}>
      <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
        <section className="st-card">
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <span style={{ fontWeight: 650, fontSize: 14.5 }}>Your saved mocks</span>
            <span style={{ color: T.faint, fontSize: 13 }}>{sims.length}</span>
          </div>
          <div className="st-scroll" style={{ display: "grid", gap: 4, maxHeight: 340 }}>
            {sims.map((x) => {
              const on = sim?.id === x.id;
              const ts = (x.teams || []).filter((t) => (t.picks || []).length);
              const yr = String(x.year);
              return (
                <button key={x.id} type="button" className="st-row" onClick={() => { set({ id: x.id, year: "", team: "all" }); setNote(""); }}
                  style={{ display: "flex", alignItems: "center", gap: 12, border: 0, textAlign: "left", color: T.text, background: on ? T.raised : "transparent", boxShadow: on ? `inset 3px 0 0 ${T.gold}` : "none", borderRadius: 10, padding: "9px 12px" }}>
                  <span style={{ display: "flex", gap: 2, flexShrink: 0, minWidth: 30 }}>
                    {ts.slice(0, 3).map((t) => logoOf(yr, t.team) ? <img key={t.team} src={logoOf(yr, t.team)} alt="" style={{ width: 26, height: 26, objectFit: "contain" }} /> : <span key={t.team} style={{ fontSize: 12, fontWeight: 700, color: T.dim }}>{t.team}</span>)}
                  </span>
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <span style={{ fontWeight: 650, fontSize: 14 }}>{ts.length === 1 ? teamName(brands[yr]?.[ts[0].team], ts[0].team) : `${ts.length} teams`}</span>
                    <span style={{ color: T.faint, fontSize: 12.5 }}> · {yr}{x.next ? ` + ${x.next.year}` : ""} · {ts.reduce((n, t) => n + t.picks.length, 0)} picks{whenOf(x.createdAt) ? ` · ${whenOf(x.createdAt)}` : ""}</span>
                  </span>
                  {ts.length === 1 && ts[0].grade && <span style={{ fontWeight: 800, fontSize: 14, color: T.dim }}>{ts[0].grade}</span>}
                </button>
              );
            })}
          </div>
        </section>

        {(years.length > 1 || saved.length > 1) && (
          <section className="st-card" style={{ display: "flex", gap: 22, flexWrap: "wrap" }}>
            {years.length > 1 && <Field label="Draft"><Seg value={year} onChange={(v) => set({ year: v, team: "all" })} options={years.map((y) => [y, y])} /></Field>}
            {saved.length > 1 && (
              <Field label="Team">
                <Seg value={team} onChange={(v) => set({ team: v })} options={[["all", saved.length > 3 ? "First 3" : "All"], ...saved.map((t) => [t.team, t.team])]} />
              </Field>
            )}
          </section>
        )}

        <Options changed={changedCount(o, MOCK_OPTS)} onReset={() => set({ opts: MOCK_OPTS })}>
          <Field label="On the card">
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Toggle on={o.grades} onClick={() => setOpt({ grades: !o.grades })}>Grades</Toggle>
              <Toggle on={o.photos} onClick={() => setOpt({ photos: !o.photos })}>Headshots</Toggle>
            </div>
          </Field>
          <Field label={solo ? "Colors" : "Colors (one team at a time — pick a team above)"}>
            <Seg value={o.colors} options={[["team", "Team colors"], ...(theme ? [["mine", "My colors"]] : []), ["wd", "We-Draft.com"], ["custom", "Custom"]]}
              onChange={(v) => { if (v === "custom") { const b = branding?.[shownTeams[0]?.team] || {}; setOpt({ colors: v, c1: o.c1 || b.Color1 || WD_COLORS.color1, c2: o.c2 || b.Color2 || WD_COLORS.color2 }); } else setOpt({ colors: v }); }} />
          </Field>
          {o.colors === "custom" && (
            <div style={{ display: "flex", gap: 28, flexWrap: "wrap" }}>
              <Field label="Base color"><ColorPick value={o.c1} onChange={(v) => setOpt({ c1: v })} presets={EVAL_BASES} /></Field>
              <Field label="Accent color"><ColorPick value={o.c2} onChange={(v) => setOpt({ c2: v })} presets={ACCENT_PRESETS} /></Field>
            </div>
          )}
        </Options>
      </div>

      <Preview src={img} busy={busy || !cardTeams} failed={failed} alt="Your mock draft graphic" note={note} isMobile={isMobile}>
        <button type="button" className="st-btn st-btn-gold" style={ACTION} disabled={!ready} onClick={() => download(img, `WeDraft_Mock_${year}_${team === "all" ? "draft" : team}.png`)}>Save image</button>
        {canCopyImage() && <button type="button" className="st-btn" disabled={!ready} onClick={copy}>Copy image</button>}
      </Preview>
      {cardTeams?.teams.length > 0 && createPortal(
        <div style={{ position: "absolute", left: -9999, top: 0 }} aria-hidden="true">
          <SimReportStory ref={ref} year={year} site={simUrl(year).toUpperCase()} teams={cardTeams.teams} grades={o.grades} headshots={cardTeams.headshots} />
        </div>, document.body)}
    </div>
  );
}
