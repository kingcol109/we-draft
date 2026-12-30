// src/hoops/admin/AdminTodo.jsx — what you still have to do, best players
// first: grades and positions set right in the row, the rest one tap away.
// The job and class live in the address, so Back returns to the same list.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { fetchMyEvaluations, myEvaluation, savePlayer, saveEvaluation, useHoops } from "../lib/data";
import { BLANK_EVAL, CLASSES, GRADES, MAIN_CLASS, POTENTIALS } from "../lib/constants";
import { traitNames, withTraitNames } from "../lib/traits";
import { JOBS as jobs, leftFor, missingInfo } from "../lib/todo";
import LoadingSpinner from "../../components/LoadingSpinner";
import { Empty, HEAD, NAVY, Notice, ORANGE, PlayerLink, SchoolLogo } from "../kit";
import { PositionPicker } from "./PlayerForm";

export default function AdminTodo() {
  const { uid, traits, boardFor, patchPlayer, putEval } = useHoops();
  const [params, setParams] = useSearchParams();
  const [stored, setMine] = useState(null);
  // A deleted trait doesn't count as a strength or weakness.
  const mine = useMemo(() => { const names = traitNames(traits); return stored && Object.fromEntries(Object.entries(stored).map(([id, e]) => [id, withTraitNames(e, names)])); }, [stored, traits]);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState({});
  // Finished in this visit: they stay put, so a grade doesn't whisk the row
  // away before its potential is picked.
  const [touched, setTouched] = useState({});
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    let live = true;
    fetchMyEvaluations(uid).then((m) => { if (live) setMine(m); }).catch((e) => { console.error(e); if (live) setFailed(true); });
    return () => { live = false; };
  }, [uid]);

  const job = jobs.find((j) => j.key === params.get("job")) || jobs[0];
  const year = CLASSES.includes(params.get("class")) ? params.get("class") : MAIN_CLASS;
  const showDone = params.get("show") === "done";
  const players = useMemo(() => boardFor(year), [boardFor, year]);
  const go = (over) => {
    const next = { job: job.key, class: year, show: showDone ? "done" : "", ...over };
    setTouched({}); setError("");
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)), { replace: true });
  };
  if (failed) return <div className="hp-card"><Empty title="Your list didn't load">Reload the page to try again.</Empty></div>;
  if (!mine) return <div className="hp-card" style={{ padding: 40 }}><LoadingSpinner size={36} /></div>;

  const evalJobs = jobs.filter((j) => !["position", "info"].includes(j.key));
  const finished = players.filter((p) => evalJobs.every((j) => j.done(p, mine[p.id]))).length;
  const graded = players.length - leftFor(jobs[0], players, mine);
  const left = leftFor(job, players, mine);
  const list = players.filter((p) => touched[p.id] || job.done(p, mine[p.id]) === showDone);

  // One save at a time, each from the stored copy: a write-up saved in another
  // tab, or the pick made a moment ago, is never written over.
  const setEval = (p, key, value) => {
    const before = mine[p.id];
    setError(""); setTouched((t) => ({ ...t, [p.id]: true }));
    setMine((m) => ({ ...m, [p.id]: { ...m[p.id], [key]: value } }));
    setSaving((s) => ({ ...s, [p.id]: (s[p.id] || 0) + 1 }));
    queue.current = queue.current.then(async () => {
      try {
        const prev = await myEvaluation(uid, p.id);
        const fields = Object.fromEntries(Object.keys(BLANK_EVAL).map((k) => [k, prev?.[k] ?? BLANK_EVAL[k]]));
        const r = await saveEvaluation(uid, p.id, { ...fields, [key]: value }, prev);
        putEval(r.shared);
      } catch (e) {
        console.error(e);
        setMine((m) => ({ ...m, [p.id]: { ...m[p.id], [key]: before?.[key] || "" } }));
        setError(`${p.First} ${p.Last}'s ${key} didn't save. Try again.`);
      }
      setSaving((s) => ({ ...s, [p.id]: s[p.id] - 1 }));
    });
  };
  const setPositions = async (p, Positions) => {
    setError(""); setTouched((t) => ({ ...t, [p.id]: true })); patchPlayer(p.id, { Positions });
    try { await savePlayer(p.id, { Positions }); }
    catch (e) { console.error(e); patchPlayer(p.id, { Positions: p.Positions || [] }); setError(`${p.First} ${p.Last}'s position didn't save. Try again.`); }
  };

  const action = (p) => {
    const e = mine[p.id];
    if (job.key === "position") return <PositionPicker value={p.Positions || []} label={`${p.First} ${p.Last} positions`} onChange={(v) => setPositions(p, v)} />;
    if (job.key === "info") return <Link className="hp-pill" to={`/hoops/admin/players?edit=${p.id}&from=todo&class=${year}`}>{missingInfo(p).length ? "Add info" : "Edit"}</Link>;
    return (
      <>
        {["grade", "potential"].includes(job.key) && [["grade", "Grade", ["Watchlist", ...GRADES], 158], ["potential", "Potential", POTENTIALS, 112]].map(([k, label, options, width]) => (
          <select key={k} className="hp-input" style={{ width, flexShrink: 0 }} aria-label={`${label} for ${p.First} ${p.Last}`} value={e?.[k] || ""} onChange={(x) => setEval(p, k, x.target.value)}>
            <option value="" disabled={!!e?.[k]}>{label}</option>{options.map((o) => <option key={o}>{o}</option>)}
          </select>
        ))}
        <Link className="hp-pill" to={`/hoops/player/${p.Slug}#evaluate`}>{e?.evaluation?.trim() ? "Edit evaluation" : "Evaluate"}</Link>
      </>
    );
  };
  const status = (p) => {
    if (saving[p.id] > 0) return "Saving…";
    if (job.key === "info" && missingInfo(p).length) return `Needs ${missingInfo(p).join(", ")}`;
    if (job.key === "position" && !p.Positions?.length) return `Listed as ${p.PosGroup || "no position"}`;
    return touched[p.id] && job.done(p, mine[p.id]) ? "✓ Saved" : "";
  };

  return (
    <>
      <section className="hp-card" style={{ padding: 18, marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ fontSize: 20, color: NAVY }}>You've graded {graded} of {players.length}</h2>
            <p style={{ margin: "6px 0 0", fontSize: 14, color: "#5b6b84" }}>{finished} {finished === 1 ? "player has" : "players have"} a complete evaluation from you.</p>
          </div>
          <select className="hp-input" style={{ width: "auto" }} value={year} onChange={(e) => go({ class: e.target.value })} aria-label="Draft class">{CLASSES.map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        <div role="progressbar" aria-label="Players graded" aria-valuemin={0} aria-valuemax={players.length} aria-valuenow={graded} style={{ height: 10, borderRadius: 10, background: "#e9eef5", marginTop: 14, overflow: "hidden" }}><div style={{ width: `${players.length ? (graded / players.length) * 100 : 0}%`, height: "100%", background: ORANGE }} /></div>
      </section>
      <div role="group" aria-label="What to work on" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        {jobs.map((j) => { const n = leftFor(j, players, mine); return <button type="button" key={j.key} className={`hp-pill${j === job ? " on" : ""}`} aria-pressed={j === job} onClick={() => go({ job: j.key, show: "" })}>{j.label} <span style={{ fontFamily: HEAD }}>{n || "✓"}</span></button>; })}
      </div>
      <Notice>{error}</Notice>
      <section className="hp-card">
        <div className="hp-cardhead"><h2 style={{ font: "inherit" }}>{job.label}</h2>
          <span role="group" aria-label="Show" style={{ display: "flex", gap: 14 }}>{[["", `Needed (${left})`], ["done", `Done (${players.length - left})`]].map(([k, l]) => <button type="button" key={l} aria-pressed={showDone === !!k} onClick={() => go({ show: k })} style={{ background: "none", border: 0, borderBottom: `2px solid ${showDone === !!k ? ORANGE : "transparent"}`, color: "#fff", font: "800 12px Arial, sans-serif", padding: "3px 0", cursor: "pointer" }}>{l}</button>)}</span>
        </div>
        {list.map((p) => {
          const s = status(p);
          return (
            <div key={p.id} className="hp-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", flexWrap: "wrap" }}>
              <span style={{ width: 26, font: `900 14px ${HEAD}`, color: "#5b6b84", flexShrink: 0 }}>{p.rank}</span><SchoolLogo p={p} size={30} />
              <span style={{ flex: "1 1 190px", minWidth: 0 }}><PlayerLink p={p} style={{ fontSize: 15 }} /><span style={{ display: "block", fontSize: 12, color: "#5b6b84", marginTop: 2 }}>{p.School || "No team"}{s && <span role="status" style={{ fontWeight: 800, color: s.startsWith("✓") ? "#1a6b34" : "#5b6b84" }}> · {s}</span>}</span></span>
              <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>{action(p)}</span>
            </div>
          );
        })}
        {!list.length && <Empty title={!players.length ? `No ${year} players yet` : showDone ? "Nothing here yet" : "All done"}>{!players.length ? <Link to="/hoops/admin/add">Add the first ones</Link> : showDone ? "Players show up here as you finish them." : "Every player on this board has this."}</Empty>}
      </section>
    </>
  );
}
