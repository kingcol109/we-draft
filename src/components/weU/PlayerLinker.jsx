// src/components/weU/PlayerLinker.jsx
//
// Admin → We-Draft U: link players in a text block to their We-Draft pages
// (user, 2026-12-03 — "Uar Bernard" → /player/uar-bernard-2026-dl).
//   🔗 Find players — reads the text for names (First Last, with Jr./II…),
//      looks them up in `players`, and lists the matches to link (one click,
//      or Link all). Names already linked are skipped.
//   Search box — type a name, pick the player: the link goes in at the
//      cursor (or wraps the selected text).
// Links are plain [Name](/player/slug) — the same link syntax as any text.
// Unreleased classes (utils/prospectYears) are left out: their pages are admin-only.
import { useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { isUnreleasedSlug } from "../../utils/prospectYears";

const INK = "#0b1a2e";
const MUTED = "#6b7686";
const GREEN = "#127a4a";
const mini = { border: "1px solid #d5dbe4", background: "#fff", borderRadius: 5, padding: "3px 8px", fontSize: 12, fontWeight: 800, cursor: "pointer", color: INK, fontFamily: "Arial, sans-serif", whiteSpace: "nowrap" };
const input = { border: "1px solid #d5dbe4", borderRadius: 6, padding: "5px 8px", fontSize: 12.5, fontFamily: "Arial, sans-serif", boxSizing: "border-box", background: "#fff" };

const norm = (s) => String(s || "").toLowerCase().replace(/[.'’]/g, "").replace(/\s+/g, " ").trim();
const SUFFIX = "(?:\\s+(?:Jr\\.?|Sr\\.?|II|III|IV|V))?";
const NAME = new RegExp(`\\b([A-Z][a-zA-Z'’-]+)\\s+([A-Z][a-zA-Z'’-]+(?:[-\\s][A-Z][a-zA-Z'’-]+)?${SUFFIX})`, "g");

// Text spans already inside a [label](url) link.
const linkedSpans = (text) => [...String(text).matchAll(/\[[^\]]*\]\([^)]*\)/g)].map((m) => [m.index, m.index + m[0].length]);

async function playersByFirst(firsts) {
  const out = [];
  const list = [...new Set(firsts)];
  for (let i = 0; i < list.length; i += 30) {
    const snap = await getDocs(query(collection(db, "players"), where("First", "in", list.slice(i, i + 30)))); // eslint-disable-line no-await-in-loop
    out.push(...snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }
  return out.filter((p) => p.Slug && !isUnreleasedSlug(p.Slug));
}
const label = (p) => `${p.First} ${p.Last} · ${[p.Position, p.School, p.Eligible].filter(Boolean).join(" · ")}`;

export default function PlayerLinker({ text, onText, areaRef }) {
  const [found, setFound] = useState(null); // [{ name, start, end, matches: [player] }]
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState(null);
  const [note, setNote] = useState("");

  const scan = async () => {
    setBusy(true);
    setNote("");
    try {
      const spans = linkedSpans(text);
      const cands = [...String(text).matchAll(NAME)]
        .filter((m) => !spans.some(([a, b]) => m.index >= a && m.index < b))
        .map((m) => {
          // "Bain Jr." — the period belongs to the name.
          const name = /\s(Jr|Sr)$/.test(m[0]) && text[m.index + m[0].length] === "." ? `${m[0]}.` : m[0];
          return { name, first: m[1], last: m[2], start: m.index, end: m.index + name.length };
        });
      if (!cands.length) { setFound([]); return; }
      const ps = await playersByFirst(cands.map((c) => c.first));
      const seen = new Set();
      const out = [];
      for (const c of cands) {
        const matches = ps.filter((p) => norm(p.First) === norm(c.first) && (norm(p.Last) === norm(c.last) || norm(c.last).startsWith(`${norm(p.Last)} `) || norm(p.Last).startsWith(`${norm(c.last)} `)));
        if (!matches.length || seen.has(norm(c.name))) continue;
        seen.add(norm(c.name));
        // (A shorter name in the text, e.g. "Rueben Bain" for "Bain Jr": keep the text as written.)
        out.push({ ...c, matches, pick: matches[0].Slug });
      }
      setFound(out);
    } catch (e) {
      setNote(e.message);
    } finally {
      setBusy(false);
    }
  };
  // Link the first unlinked mention of a name.
  const linkOne = (src, f, slug) => {
    const spans = linkedSpans(src);
    let at = -1;
    for (let i = src.indexOf(f.name); i >= 0; i = src.indexOf(f.name, i + 1)) {
      if (!spans.some(([a, b]) => i >= a && i < b)) { at = i; break; }
    }
    if (at < 0) return src;
    return `${src.slice(0, at)}[${f.name}](/player/${slug})${src.slice(at + f.name.length)}`;
  };
  const apply = (list) => {
    let next = text;
    list.forEach((f) => { next = linkOne(next, f, f.pick); });
    onText(next);
    setFound((cur) => (cur || []).filter((f) => !list.includes(f)));
  };

  const search = async () => {
    const s = q.trim();
    if (!s) return;
    setBusy(true);
    try {
      const [first, ...rest] = s.split(/\s+/);
      const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
      const ps = await playersByFirst([cap(first), first]);
      const last = norm(rest.join(" "));
      let res = ps.filter((p) => !last || norm(p.Last).startsWith(last));
      if (!res.length && !rest.length) {
        const snap = await getDocs(query(collection(db, "players"), where("Last", "==", cap(first))));
        res = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.Slug && !isUnreleasedSlug(p.Slug));
      }
      setHits(res.slice(0, 12));
    } catch (e) {
      setNote(e.message);
    } finally {
      setBusy(false);
    }
  };
  const insert = (p) => {
    const el = areaRef?.current;
    const a = el ? el.selectionStart : text.length;
    const b = el ? el.selectionEnd : text.length;
    const sel = text.slice(a, b).trim();
    const name = sel || `${p.First} ${p.Last}`;
    onText(`${text.slice(0, a)}[${name}](/player/${p.Slug})${text.slice(b)}`);
    setHits(null);
    setQ("");
  };

  return (
    <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={mini} disabled={busy} onClick={scan}>🔗 Find players to link</button>
        <input style={{ ...input, width: 190 }} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }} placeholder="Or search a player to insert…" />
        <button type="button" style={mini} disabled={busy || !q.trim()} onClick={search}>Search</button>
        {busy && <span style={{ fontSize: 11, color: MUTED, fontWeight: 700 }}>Looking…</span>}
        {note && <span style={{ fontSize: 11, color: "#c0392b", fontWeight: 700 }}>{note}</span>}
      </div>
      {hits && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {hits.length ? hits.map((p) => <button key={p.id} type="button" style={mini} onClick={() => insert(p)} title="Inserts at the cursor — or links the selected text">{label(p)}</button>) : <span style={{ fontSize: 11.5, color: MUTED, fontWeight: 700 }}>No player found.</span>}
          <button type="button" style={{ ...mini, color: MUTED }} onClick={() => setHits(null)}>✕</button>
        </div>
      )}
      {found && (
        <div style={{ background: "#f4fbf7", border: "1px solid #cfe9db", borderRadius: 6, padding: 8, display: "grid", gap: 4 }}>
          {!found.length && <span style={{ fontSize: 12, color: MUTED, fontWeight: 700 }}>No unlinked We-Draft players found in this text.</span>}
          {found.map((f) => (
            <div key={f.name} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}>
              <span style={{ fontWeight: 900, minWidth: 130 }}>{f.name}</span>
              {f.matches.length > 1 ? (
                <select style={input} value={f.pick} onChange={(e) => setFound((cur) => cur.map((x) => (x === f ? { ...x, pick: e.target.value } : x)))}>
                  {f.matches.map((p) => <option key={p.Slug} value={p.Slug}>{label(p)}</option>)}
                </select>
              ) : <span style={{ color: MUTED }}>{label(f.matches[0])}</span>}
              <a href={`/player/${f.pick}`} target="_blank" rel="noreferrer" style={{ color: MUTED, fontSize: 11 }}>view</a>
              <button type="button" style={{ ...mini, color: GREEN }} onClick={() => apply([f])}>Link</button>
            </div>
          ))}
          {found.length > 1 && <button type="button" style={{ ...mini, justifySelf: "start", color: GREEN }} onClick={() => apply(found)}>Link all {found.length}</button>}
          <button type="button" style={{ ...mini, justifySelf: "start", color: MUTED }} onClick={() => setFound(null)}>Close</button>
        </div>
      )}
    </div>
  );
}
