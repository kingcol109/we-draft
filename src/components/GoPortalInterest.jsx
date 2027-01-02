// src/components/GoPortalInterest.jsx
//
// Admin → Go → Portal → Interest (user, 2027-01-02): up to five schools a
// player in the portal is known to like, for the Portal Sim and the mock
// portal (what they do: utils/portalSim/interest.js). Everyone uncommitted,
// best first, with the admin's usual Missing / Has one toggle; tap a player,
// tap his schools, Save.
import { useMemo, useState } from "react";
import { deleteField, doc, FieldPath, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { INTEREST_DOC, MAX_INTEREST } from "../utils/portalSim/interest";
import { big, BLUE, card, field, GOLD, INK, Head, norm, Note, POSITIONS, SchoolSheet, SUB, TeamLogo } from "./GoPortalParts";

const PAGE = 25;

/** One player's schools, in config/portalInterest (none: he's taken out). */
export async function saveInterest(p, slugs) {
  const ref = doc(db, ...INTEREST_DOC);
  if (!(await getDoc(ref)).exists()) await setDoc(ref, { players: {} });
  await updateDoc(ref, new FieldPath("players", String(p.id)), slugs.length ? { s: slugs.slice(0, MAX_INTEREST), n: p.name, at: Date.now() } : deleteField());
}

export default function GoPortalInterest({ d, flash }) {
  const [q, setQ] = useState("");
  const [pos, setPos] = useState("");
  const [has, setHas] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState(null); // the player being edited
  const [map, setMap] = useState(() => d.interest || {});
  const [busy, setBusy] = useState("");
  const t = norm(q);
  const inNow = useMemo(() => d.pool.players.filter((p) => p.live && !p.realTo).sort((a, b) => (b.stars || 0) - (a.stars || 0) || (b.rStars || 0) - (a.rStars || 0) || a.name.localeCompare(b.name)), [d]);
  const of = (p) => map[String(p.id)] || [];
  const withOne = inNow.filter((p) => of(p).length).length;
  const list = inNow.filter((p) => (!pos || p.pos === pos) && (t ? norm(`${p.name} ${d.schoolOf[p.team] || ""} ${of(p).map((s) => d.schoolOf[s]).join(" ")}`).includes(t) : has === of(p).length > 0));
  const save = async (p, slugs) => {
    setOpen(null);
    setBusy(p.id);
    try {
      await saveInterest(p, slugs);
      const next = { ...map };
      if (slugs.length) next[String(p.id)] = slugs; else delete next[String(p.id)];
      setMap(next);
      d.interest = next; // (this session's copy)
      flash(slugs.length ? `${p.name}: ${slugs.map((s) => d.schoolOf[s]).join(", ")}` : `${p.name}: interest cleared`);
    } catch (e) { flash(`Couldn't save: ${e.message}`); } finally { setBusy(""); }
  };
  const pill = (on) => ({ ...big(on ? BLUE : "#7a8597", on), minHeight: 42, flex: 1, fontSize: 14, padding: "0 8px" });
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <Note>Pick up to {MAX_INTEREST} schools he likes. In the sim he starts warmer on them, they consider him, and their staff recommends him. It&apos;s a nudge: he can still sign anywhere.</Note>
      <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Search a player or school" aria-label="Search a player or school" style={field} />
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" aria-pressed={!has} onClick={() => { setHas(false); setLimit(PAGE); }} style={pill(!has)}>Missing · {inNow.length - withOne}</button>
        <button type="button" aria-pressed={has} onClick={() => { setHas(true); setLimit(PAGE); }} style={pill(has)}>Has one · {withOne}</button>
        <select value={pos} onChange={(e) => { setPos(e.target.value); setLimit(PAGE); }} aria-label="Position" style={{ ...field, width: 92, padding: "0 8px" }}><option value="">All</option>{POSITIONS.map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      <Head text={`In the portal, uncommitted · ${list.length}`} />
      {!list.length && <Note>{has && !t ? "Nobody has interest schools yet." : "Nobody matches."}</Note>}
      {list.slice(0, limit).map((p) => (
        <button key={p.id} type="button" disabled={busy === p.id} onClick={() => setOpen(p)} style={{ ...card, width: "100%", textAlign: "left", cursor: "pointer", fontFamily: "inherit", gap: 8 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <TeamLogo d={d} slug={p.team} size={32} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 17, fontWeight: 900, color: INK }}>{p.name}</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: SUB }}><span style={{ color: GOLD, fontWeight: 900 }}>{p.stars}★</span> {p.sub || p.pos} · {d.schoolOf[p.team]}</span>
            </span>
            {!of(p).length && <span style={{ fontSize: 14, fontWeight: 900, color: BLUE, whiteSpace: "nowrap" }}>{busy === p.id ? "Saving…" : "+ Add"}</span>}
          </span>
          {of(p).length > 0 && <span style={{ display: "flex", alignItems: "center", gap: 10 }}>{of(p).map((s) => <TeamLogo key={s} d={d} slug={s} size={30} />)}<span style={{ marginLeft: "auto", fontSize: 14, fontWeight: 900, color: BLUE }}>{busy === p.id ? "Saving…" : "Edit"}</span></span>}
        </button>
      ))}
      {list.length > limit && <button type="button" onClick={() => setLimit((n) => n + PAGE)} style={big(BLUE, false)}>Show more</button>}
      {open && <SchoolSheet d={d} title={`${open.name} likes…`} value={of(open)} max={MAX_INTEREST} onSave={(l) => save(open, l)} onClose={() => setOpen(null)} />}
    </div>
  );
}
