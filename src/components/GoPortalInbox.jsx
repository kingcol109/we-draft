// src/components/GoPortalInbox.jsx
//
// Admin → Go → Portal → Inbox (user, 2027-01-02: keep the portal current):
// portal news waiting on a yes.
//   CFBD says    a move it has for a We-Draft player whose own record doesn't
//                (Player Data → Transfer Portal's recommendations): Apply, or
//                Not now (dismissed there too)
//   Fans say     "Missing someone?" on the team pages (api/portal-report.js →
//                portalReports): Add, or Dismiss
// usePortalInbox(players) loads both, for the Portal button's count as well.
import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, doc, documentId, FieldPath, getDoc, getDocs, query, updateDoc, where } from "firebase/firestore";
import { db } from "../firebase";
import { activePortalSeason } from "../utils/eligibility";
import { applyMove, enterPortal, resolvePortal } from "../utils/portalMoves";
import { saveMany } from "../utils/portalManualStore";
import { portalTeamSlug } from "../utils/portalTeams";
import { portalMovePages, recachePages } from "../utils/recachePage";
import { recommend } from "./AdminTransferPortal";
import { big, BLUE, card, entryFor, field, GREEN, Head, INK, markMoved, norm, Note, POSITIONS, RED, SchoolSheet, SUB, TeamLogo } from "./GoPortalParts";

const nameOf = (p) => `${p.First || ""} ${p.Last || ""}`.trim();

export function usePortalInbox(players) {
  const [cfbd, setCfbd] = useState(null); // { entries: Map, matches, dismissed }
  const [reports, setReports] = useState(null); // [] | false (can't read them)
  const year = activePortalSeason();
  const load = useCallback(async () => {
    const m = (await getDoc(doc(db, "transferPortal", String(year)))).data() || {};
    const ids = Array.from({ length: m.chunks || 0 }, (_, n) => `${year}_${n}`);
    const snap = ids.length ? await getDocs(query(collection(db, "transferPortal"), where(documentId(), "in", ids.slice(0, 30)))) : { docs: [] };
    const keys = new Set((m.matches || []).map((x) => x.key));
    setCfbd({ entries: new Map(snap.docs.flatMap((d) => d.data().entries || []).filter((e) => keys.has(e.key)).map((e) => [e.key, e])), matches: m.matches || [], dismissed: m.dismissed || {} });
  }, [year]);
  useEffect(() => {
    load().catch((e) => { console.error("Portal inbox:", e); setCfbd({ entries: new Map(), matches: [], dismissed: {} }); });
    getDocs(query(collection(db, "portalReports"), where("state", "==", "open")))
      .then((s) => setReports(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.count || 1) - (a.count || 1) || (b.lastAt?.toMillis?.() || 0) - (a.lastAt?.toMillis?.() || 0))))
      .catch((e) => { console.warn("Portal reports:", e.code || e.message); setReports(false); });
  }, [load]);
  const moves = useMemo(() => {
    if (!cfbd || !players) return [];
    const byId = new Map(players.map((p) => [p.id, p]));
    return cfbd.matches.flatMap((m) => {
      const entry = cfbd.entries.get(m.key);
      return !entry ? [] : m.playerIds.map((id) => byId.get(id)).filter((p) => p && !cfbd.dismissed[`${m.key}#${p.id}`])
        .map((p) => ({ key: `${m.key}#${p.id}`, entry, p, rec: recommend(entry, p, year), two: m.playerIds.length > 1 })).filter((r) => !r.rec.done);
    }).sort((a, b) => String(b.entry.date || "").localeCompare(String(a.entry.date || "")));
  }, [cfbd, players, year]);
  return {
    moves, reports, n: cfbd && reports !== null ? moves.length + (reports || []).length : null,
    drop: (key) => setCfbd((c) => ({ ...c, dismissed: { ...c.dismissed, [key]: true } })),
    answered: (id) => setReports((l) => (l || []).filter((r) => r.id !== id)),
  };
}

export default function GoPortalInbox({ d, inbox, update, flash }) {
  const [busy, setBusy] = useState("");
  const [picking, setPicking] = useState(null); // a report without its other school
  const [fix, setFix] = useState({}); // report id → { pos, other }
  const run = async (key, fn) => { setBusy(key); try { await fn(); } catch (e) { flash(`Couldn't save: ${e.message}`); } finally { setBusy(""); } };

  const apply = (r) => {
    const move = r.rec.action === "enter" ? enterPortal(r.p) : resolvePortal(r.p, r.rec.newSchool);
    const says = r.rec.action === "enter" ? `into the portal (from ${r.p.School})` : `to ${r.rec.newSchool}`;
    if (!window.confirm(`Move ${nameOf(r.p)} ${says}?`)) return;
    run(r.key, async () => {
      await updateDoc(doc(db, "players", r.p.id), move.write);
      update(r.p.id, (x) => applyMove(x, move));
      flash(`${nameOf(r.p)}: ${move.message}`);
      recachePages(portalMovePages({ from: r.p.PortalOriginalSchool || r.p.School, to: r.rec.newSchool || "", pos: r.p.Position, news: true }));
    });
  };
  const notNow = (r) => run(r.key, async () => {
    await updateDoc(doc(db, "transferPortal", String(activePortalSeason())), new FieldPath("dismissed", r.key), true);
    inbox.drop(r.key);
  });

  // A report → the player it's about and what it says.
  const readReport = (r) => {
    const team = portalTeamSlug(r.team);
    const other = fix[r.id]?.other || (d.schoolOf[portalTeamSlug(r.other || "")] ? portalTeamSlug(r.other) : "");
    const from = r.status === "to" ? other : team;
    const to = r.status === "to" ? team : r.status === "left" ? other : "";
    const same = d.pool.players.filter((p) => norm(p.name) === norm(r.name));
    const p = same.find((x) => x.team === from) || (r.status === "to" && same.length === 1 ? same[0] : null);
    return { p, from: p?.team || from, to, st: { in: "u", to: "c", left: "c", stay: "w" }[r.status] || "u", pos: fix[r.id]?.pos || p?.pos || "" };
  };
  const answer = async (r, state) => { await updateDoc(doc(db, "portalReports", r.id), { state }); inbox.answered(r.id); };
  const approve = (r) => run(r.id, async () => {
    const x = readReport(r);
    const e = entryFor(d, { p: x.p, hand: { n: r.name.trim(), pos: x.pos, from: d.schoolOf[x.from] }, st: x.st, to: d.schoolOf[x.to] || "" });
    const out = await saveMany([e], { board: d.board });
    if (out.failed) { flash(out.notes.join(" ")); return; }
    out.players.forEach((p) => update(p.id, () => p));
    if (x.p) markMoved(d, x.p, x.st, x.to);
    await answer(r, "approved");
    flash(`${e.n}: added`);
    recachePages(portalMovePages({ from: e.from, to: e.st === "c" ? e.to : "", pos: e.pos, news: !!e.wd }));
  });
  const SAYS = { in: (r) => `Entered the portal from ${r.team}`, to: (r) => `Committed to ${r.team}${r.other ? ` from ${r.other}` : ""}`, left: (r) => `Left ${r.team}${r.other ? ` for ${r.other}` : ""}`, stay: (r) => `Withdrew, staying at ${r.team}` };

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <Head text={`CFBD says · ${inbox.moves.length}`} />
      {!inbox.moves.length && <Note>Nothing waiting. New moves for We-Draft players show up here.</Note>}
      {inbox.moves.map((r) => (
        <div key={r.key} style={card}>
          <div>
            <div style={{ fontSize: 17, fontWeight: 900, color: INK }}>{nameOf(r.p)}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: SUB }}>{r.p.Position} · {r.p.School} · {r.p.Eligible}</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: INK, marginTop: 6 }}>{r.rec.text}</div>
            {r.two && <div style={{ fontSize: 13, fontWeight: 800, color: RED, marginTop: 4 }}>Two players have this name. Check it&apos;s him.</div>}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="button" disabled={busy === r.key} onClick={() => apply(r)} style={big(GREEN)}>{busy === r.key ? "Saving…" : "Apply"}</button>
            <button type="button" disabled={busy === r.key} onClick={() => notNow(r)} style={big("#7a8597", false)}>Not now</button>
          </div>
        </div>
      ))}
      <Head text={`Fans say · ${inbox.reports ? inbox.reports.length : "…"}`} />
      {inbox.reports === false && <Note color={RED}>Reports can&apos;t be read until the new database rules are deployed.</Note>}
      {inbox.reports && !inbox.reports.length && <Note>No reports. They come from “Missing someone?” on the team pages.</Note>}
      {(inbox.reports || []).map((r) => {
        const x = readReport(r);
        const needs = (r.status === "to" && !x.from) || (r.status === "left" && !x.to);
        return (
          <div key={r.id} style={card}>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              {x.from && <TeamLogo d={d} slug={x.from} size={32} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 900, color: INK, overflowWrap: "anywhere" }}>{r.name}</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: SUB }}>{x.p ? `${x.p.stars}★ ${x.p.sub || x.p.pos} · ${d.schoolOf[x.p.team]}` : "Not on a roster we have"}</div>
              </div>
              {(r.count || 1) > 1 && <span style={{ fontSize: 13, fontWeight: 900, color: BLUE }}>{r.count} reports</span>}
            </div>
            <div style={{ fontSize: 14, fontWeight: 800, color: INK }}>{(SAYS[r.status] || SAYS.in)(r)}</div>
            {r.link && <a href={r.link} target="_blank" rel="noopener noreferrer nofollow" style={{ fontSize: 13, fontWeight: 800, color: BLUE, overflowWrap: "anywhere" }}>{r.link} ↗</a>}
            {!x.p && <select value={x.pos} aria-label={`${r.name}'s position`} onChange={(e) => setFix((f) => ({ ...f, [r.id]: { ...f[r.id], pos: e.target.value } }))} style={field}><option value="">His position…</option>{POSITIONS.map((v) => <option key={v}>{v}</option>)}</select>}
            {needs && <button type="button" onClick={() => setPicking(r)} style={big(BLUE, false)}>{r.status === "to" ? "From which school?" : "To which school?"}</button>}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button type="button" disabled={busy === r.id || needs || !x.pos || !x.from} onClick={() => approve(r)} style={{ ...big(GREEN), opacity: needs || !x.pos || !x.from ? 0.45 : 1 }}>{busy === r.id ? "Saving…" : "Add"}</button>
              <button type="button" disabled={busy === r.id} onClick={() => run(r.id, () => answer(r, "dismissed"))} style={big("#7a8597", false)}>Dismiss</button>
            </div>
          </div>
        );
      })}
      {picking && <SchoolSheet d={d} title={`${picking.name}: ${picking.status === "to" ? "from" : "to"} which school?`} onClose={() => setPicking(null)} onSave={([slug]) => { const r = picking; setPicking(null); setFix((f) => ({ ...f, [r.id]: { ...f[r.id], other: slug } })); }} />}
    </div>
  );
}
