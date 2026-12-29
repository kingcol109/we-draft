// src/components/press/PressParts.jsx
//
// The writers' pages' shared pieces: copy buttons, quotes, graphics, the
// "ask us" form and the updated badge. The page frame (search, sidebar) is
// PressShell.jsx. ?ref= (one per writer) rides along in GA4's page views,
// and each copy sends a "press_copy" event with it.
import { useState } from "react";
import { useLocation } from "react-router-dom";
import { weeklyMockDate } from "../../utils/weeklyMockNews";
import { SITE, nick, quoteParts, copyRich } from "../../utils/pressData";
import { BLUE, MUTED, BODY_FONT } from "../MockDraftKit";

export const LINE = "#dbe2ec";
export const card = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 10 };
export const GREEN = "#1a7f37";
export const RED = "#b42318";

// A titled part of a page. right: its buttons.
export function Block({ id, title, children, right, note }) {
  return (
    <section id={id} style={{ marginBottom: 26 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", margin: "0 0 10px" }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: "#0f1b2d" }}>{title}</h2>
        {right}
      </div>
      {note && <p style={{ margin: "-4px 0 10px", fontSize: 14, lineHeight: 1.55, color: "#3a4352", maxWidth: 820 }}>{note}</p>}
      {children}
    </section>
  );
}

// One number: label, value, and what it means beside others.
export function Stat({ label, value, sub }) {
  return (
    <div style={{ ...card, padding: "10px 14px", minWidth: 0 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: MUTED }}>{label}</div>
      <div style={{ fontSize: 23, fontWeight: 900, lineHeight: 1.2, marginTop: 2, overflowWrap: "anywhere" }}>{value}</div>
      {sub && <div style={{ fontSize: 12, fontWeight: 700, color: "#3a4352", marginTop: 2, lineHeight: 1.45 }}>{sub}</div>}
    </div>
  );
}
export const Stats = ({ children, min = 170 }) => <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap: 8, marginBottom: 20 }}>{children}</div>;

// A plain table. cols: [{ k, label, num (right-aligned), title }]; rows:
// [{ key, on (marked), cells: { [k]: node } }]; sort: { by, desc, set(k) }.
export function Table({ cols, rows, sort = null, empty = "Nothing here yet." }) {
  const cell = { padding: "8px 12px", borderTop: `1px solid #eaeef4`, fontSize: 14, verticalAlign: "middle" };
  return (
    <div style={{ ...card, overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontVariantNumeric: "tabular-nums" }}>
        <thead>
          <tr style={{ background: "#f3f6fa" }}>
            {cols.map((c) => {
              const on = sort?.by === c.k;
              const style = { padding: "8px 12px", fontSize: 12, fontWeight: 900, color: on ? BLUE : "#3a4352", textAlign: c.num ? "right" : "left", whiteSpace: "nowrap" };
              return (
                <th key={c.k} scope="col" title={c.title} aria-sort={on ? (sort.desc ? "descending" : "ascending") : undefined} style={style}>
                  {sort && c.sort !== false ? <button type="button" onClick={() => sort.set(c.k)} style={{ border: "none", background: "none", padding: 0, font: "inherit", color: "inherit", cursor: "pointer" }}>{c.label}{on ? (sort.desc ? " ▼" : " ▲") : ""}</button> : c.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => <tr key={r.key} style={r.on ? { background: "#fff6e2" } : undefined}>{cols.map((c) => <td key={c.k} style={{ ...cell, textAlign: c.num ? "right" : "left", ...(c.strong ? { fontWeight: 900 } : {}), ...(c.nowrap || c.num ? { whiteSpace: "nowrap" } : {}) }}>{r.cells[c.k]}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={cols.length} style={{ ...cell, color: MUTED }}>{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
export const chip = (on) => ({ border: `1px solid ${on ? BLUE : LINE}`, background: on ? BLUE : "#fff", color: on ? "#fff" : BLUE, borderRadius: 8, padding: "7px 13px", fontWeight: 900, fontSize: 13, fontFamily: BODY_FONT, cursor: "pointer", whiteSpace: "nowrap" });
export const selectStyle = { border: `1px solid #b9c4d4`, borderRadius: 8, padding: "8px 10px", fontSize: 14, fontWeight: 700, fontFamily: BODY_FONT, background: "#fff", color: "#0f1b2d", maxWidth: "100%" };
export const Loading = () => <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Loading…</div>;
export const Logo = ({ src, size = 24 }) => (src ? <img src={src} alt="" loading="lazy" style={{ width: size, height: size, objectFit: "contain", flexShrink: 0, display: "block" }} /> : <span style={{ width: size, flexShrink: 0 }} />);

// The graphics' art version: week images are cached for good, so a redesign
// needs a new URL. Up it when pickCard.js changes its look.
const ART = "&a=2";
// npm start draws them itself (setupProxy.js); the live site otherwise.
export const LOCAL = typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
export const artUrl = (url) => `${LOCAL ? url.replace(SITE, "") : url}${ART}`;

export function track(kind, team) {
  try {
    const ref = new URLSearchParams(window.location.search).get("ref") || "";
    window.gtag?.("event", "press_copy", { kind, team, ref });
  } catch { /* analytics only */ }
}

// html: the same with its links in (pastes as links into a CMS, doc or email).
export function CopyButton({ text, html = "", label = "Copy", kind, team, light = false }) {
  const [done, setDone] = useState(false);
  const copy = () => {
    copyRich(text, html).then(() => { setDone(true); setTimeout(() => setDone(false), 1800); track(kind, team); }, () => {});
  };
  return (
    <button onClick={copy} style={{
      border: `2px solid ${light ? "rgba(255,255,255,0.5)" : "#d8dee8"}`, background: done ? "#1a7f37" : light ? "rgba(255,255,255,0.12)" : "#fff",
      color: done ? "#fff" : light ? "#fff" : BLUE, borderRadius: 8, padding: "5px 12px", fontWeight: 900, fontSize: 12, fontFamily: BODY_FONT, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0,
    }}>{done ? "Copied" : label}</button>
  );
}

// "Updated Dec 22" at the top of every press page: when this week's mock
// (and its fan numbers) went up, and when the next one does.
export function UpdatedBadge({ at, light = false }) {
  const when = at ? weeklyMockDate(at) : "";
  if (!when) return null;
  const days = Math.floor((Date.now() - (at?.toDate ? at.toDate() : new Date(at)).getTime()) / 86400000);
  const fresh = days < 2;
  return (
    <span title="The mock and fan numbers here update every Tuesday" style={{
      display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 900, borderRadius: 999, padding: "4px 10px",
      background: light ? "rgba(255,255,255,0.14)" : fresh ? "#e7f6ec" : "#eef2f8", color: light ? "#fff" : fresh ? "#1a7f37" : "#3a4352",
    }}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      Updated {when}{fresh ? " · new this week" : ""} · next update Tuesday
    </span>
  );
}

// Ready-to-quote lines: [[kind, text, link?]] (text may end in its source
// line, which the page hides). Each copies as plain text with its source and
// link written out, and as HTML with "We-Draft.com" linked.
// A 4th part, when there, is its label (what kind of quote it is).
// flat: inside a card already.
export function QuoteList({ quotes, team, kindPrefix = "quote", note = true, flat = false }) {
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {quotes.map(([kind, text, link, label]) => {
          const q = quoteParts(text, link);
          return (
            <div key={kind} style={{ display: "flex", alignItems: "flex-start", gap: 12, borderRadius: 10, padding: "10px 14px", ...(flat ? { background: "#f3f6fa" } : { background: "#fff", border: `1px solid ${LINE}` }) }}>
              <p style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 14, lineHeight: 1.6 }}>
                {label && <span style={{ display: "block", fontSize: 11, fontWeight: 900, color: BLUE }}>{label}</span>}
                {q.shown}
              </p>
              <CopyButton text={q.plain} html={q.html} kind={`${kindPrefix}-${kind}`} team={team} />
            </div>
          );
        })}
      </div>
      {note && <p style={{ margin: "8px 2px 0", fontSize: 12, color: MUTED }}>Copied quotes keep their link: paste into an article or email and &ldquo;We-Draft.com&rdquo; arrives linked (plain-text spots get the source and link written out).</p>}
    </>
  );
}

// One graphic: the image (opens full size), then its caption and alt text
// to copy. url(small): its address; cap: captionOf / playerCaptionOf. A graphic that won't load
// takes its tile with it.
export function GraphicTile({ team, cap, url, width = "100%" }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  const full = artUrl(url(false));
  return (
    <div style={{ width, fontSize: 13 }}>
      <a href={full} target="_blank" rel="noopener noreferrer" onClick={() => track("graphic", team)} style={{ display: "block", textDecoration: "none", color: BLUE, fontWeight: 900 }}>
        <img src={artUrl(url(true))} alt={cap.alt} loading="lazy" onError={() => setGone(true)} style={{ width: "100%", borderRadius: 12, border: `1px solid ${LINE}`, display: "block" }} />
        <div style={{ marginTop: 6 }}>Open full size (1080 × 1350) ›</div>
      </a>
      <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
        <CopyButton text={cap.plain} html={cap.html} label="Copy caption" kind="graphic-caption" team={team} />
        <CopyButton text={cap.alt} label="Copy alt text" kind="graphic-alt" team={team} />
      </div>
    </div>
  );
}

// "Need a number we don't show?" → api/press-request.js → Admin → Content → Press.
export function Ask({ team = "", isMobile }) {
  const { pathname, search } = useLocation();
  const [x, setX] = useState({ name: "", outlet: "", email: "", question: "", website: "" });
  const [status, setStatus] = useState(""); // "" | sending | sent | an error to show
  const set = (k) => (e) => setX((o) => ({ ...o, [k]: e.target.value }));
  const send = async (e) => {
    e.preventDefault();
    setStatus("sending");
    try {
      const r = await fetch("/api/press-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...x, team, page: pathname, ref: new URLSearchParams(search).get("ref") || "" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "");
      setStatus("sent");
      track("request", team);
    } catch (err) { setStatus(err.message && err.message !== "Failed to fetch" ? err.message : "It didn't send. Please try again."); }
  };
  const input = { width: "100%", boxSizing: "border-box", border: "2px solid #d8dee8", borderRadius: 10, padding: "10px 12px", fontSize: 16, fontFamily: BODY_FONT, marginTop: 4 };
  const label = { display: "block", fontSize: 13, fontWeight: 800 };
  return (
    <Block title="Need a number we don't show?">
      {status === "sent" ? <div role="status" style={{ background: "#e7f6ec", color: "#14532d", borderRadius: 12, padding: "14px 16px", fontWeight: 800 }}>Got it. We&apos;ll reply by email.</div> : (
        <form onSubmit={send} style={{ background: "#fff", borderRadius: 12, border: `1px solid ${LINE}`, padding: isMobile ? 14 : 18, display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))", gap: 12 }}>
          <p style={{ gridColumn: "1 / -1", margin: 0, fontSize: 14, color: "#3a4352", lineHeight: 1.6 }}>Tell us what you&apos;re working on and we&apos;ll look it up, free. For example: how often do {team ? nick(team) : "Jets"} fans take a quarterback in the first round?</p>
          <label style={label}>Your name<input required maxLength={80} autoComplete="name" value={x.name} onChange={set("name")} style={input} /></label>
          <label style={label}>Where you write<input maxLength={120} autoComplete="organization" value={x.outlet} onChange={set("outlet")} style={input} /></label>
          <label style={label}>Email<input required type="email" maxLength={160} autoComplete="email" value={x.email} onChange={set("email")} style={input} /></label>
          <label style={{ ...label, gridColumn: "1 / -1" }}>What do you need, and by when?<textarea required maxLength={1500} rows={3} value={x.question} onChange={set("question")} style={{ ...input, resize: "vertical" }} /></label>
          {/* A trap for bots: people never see or reach it. */}
          <input tabIndex={-1} aria-hidden="true" autoComplete="off" name="website" value={x.website} onChange={set("website")} style={{ position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 }} />
          <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <button type="submit" disabled={status === "sending"} style={{ border: "none", background: BLUE, color: "#fff", borderRadius: 999, padding: "10px 22px", fontWeight: 900, fontSize: 14, fontFamily: BODY_FONT, cursor: "pointer" }}>{status === "sending" ? "Sending…" : "Send"}</button>
            {status && status !== "sending" && <span role="alert" style={{ color: "#b42318", fontWeight: 800, fontSize: 13 }}>{status}</span>}
            <span style={{ fontSize: 12, color: MUTED }}>We only use your email to answer you.</span>
          </div>
        </form>
      )}
    </Block>
  );
}

