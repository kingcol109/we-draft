// src/hoops/HoopsPlayer.jsx — /hoops/player/{slug}: his facts, the community's
// scouting report, stats, your evaluation and everyone's public ones.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import confetti from "canvas-confetti";
import { fetchNames, hoopsApi, myEvaluation, removeEvaluation, saveEvaluation, useHoops } from "./lib/data";
import { BLANK_EVAL, GRADES, GROUP_NAMES, MAIN_CLASS, NBA_TEAMS, POTENTIALS, ageOf, groupsOf, heightText, mainGroup, matchesPosition, positionText } from "./lib/constants";
import { hasBlockedWords } from "../utils/chatFilter.mjs";
import LoadingSpinner from "../components/LoadingSpinner";
import PlayerHero from "./PlayerHero";
import { BLUE, Empty, GradeBadge, HEAD, Notice, ORANGE, Page, PlayerLink, PotentialBadge, TeamLogo, deep, useIsMobile } from "./kit";

const dayText = (ms) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");
const seasonText = (y) => (y ? `${y - 1}-${String(y).slice(2)}` : "");

export default function HoopsPlayer() {
  const { slug } = useParams();
  const h = useHoops();
  const { hash } = useLocation();
  const narrow = useIsMobile(1023);
  const p = h.all.find((x) => x.Slug === slug);
  const board = useMemo(() => (p ? h.boardFor(p.Eligible) : []), [p, h]);
  const evalRef = useRef(null);
  useEffect(() => { if (hash === "#evaluate") evalRef.current?.scrollIntoView(); else window.scrollTo(0, 0); }, [slug, hash]);
  if (!p) return <Page><div className="hp-card"><Empty title="Player not found"><Link to={`/hoops/board/${MAIN_CLASS}`}>Back to the board</Link></Empty></div></Page>;

  const ranked = board.find((x) => x.id === p.id);
  const group = mainGroup(p);
  const peers = board.filter((x) => matchesPosition(x, group));
  const age = ageOf(p.Birthday);
  const evals = h.evalsByPlayer[p.id] || [];
  const facts = [
    ["Position", positionText(p)], ["Age", age], ["Wingspan", p.Wingspan && heightText(p.Wingspan)], [p.International ? "Team" : "School", p.School && `${p.School}${p.Class ? ` · ${p.Class}` : ""}`], ["League", p.International && p.League],
    ["Hometown", p.Hometown], ["Country", (p.International || (p.Country && p.Country !== "USA")) && p.Country], ["High school", p.HighSchool],
    ["Recruiting", p.RecruitStars && `${p.RecruitStars}-star${p.RecruitRank ? ` · No. ${p.RecruitRank} in ${p.RecruitYear}` : ""}`], ["Draft class", p.Eligible],
  ].filter(([, v]) => v);

  const quick = (
    <section className="hp-card">
      <div className="hp-cardhead"><h2 style={{ font: "inherit" }}>Quick Facts</h2></div>
      <dl style={{ margin: 0, padding: "4px 14px 10px" }}>{facts.map(([l, v]) => <div key={l} className="hp-row" style={{ padding: "8px 0" }}><dt style={{ fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>{l}</dt><dd style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 700 }}>{v}</dd></div>)}</dl>
    </section>
  );
  const classList = group && (
    <section className="hp-card">
      <div className="hp-cardhead"><h2 style={{ font: "inherit" }}>{p.Eligible} {GROUP_NAMES[group]}</h2></div>
      {peers.slice(0, 15).map((x) => (
        <div key={x.id} className="hp-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: x.id === p.id ? "#fff4ec" : undefined }}>
          <GradeBadge grade={x.com.grade} size="sm" /><span style={{ minWidth: 0 }}><PlayerLink p={x} style={{ fontSize: 14 }} /><span style={{ display: "block", fontSize: 12, color: "#5b6b84" }}>{x.School}</span></span>
        </div>
      ))}
      <Link to={`/hoops/board/${p.Eligible}/${group.toLowerCase()}`} style={{ display: "block", textAlign: "center", padding: 11, fontSize: 13, fontWeight: 800, color: BLUE }}>All {p.Eligible} {GROUP_NAMES[group].toLowerCase()}</Link>
    </section>
  );

  return (
    <Page max={1240}>
      <Helmet><title>{`${p.First} ${p.Last} · We-Draft Hoops`}</title></Helmet>
      <PlayerHero key={p.id} p={p} ranked={ranked} group={group} groupSize={peers.length} classSize={board.length} narrow={narrow} />
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "minmax(0, 1fr)" : "250px minmax(0, 1fr)", gap: 16, alignItems: "start" }}>
        {!narrow && <aside style={{ display: "grid", gap: 16 }}>{quick}{classList}</aside>}
        <main style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <Report p={p} narrow={narrow} />
          {narrow && quick}
          <Stats p={p} />
          <div ref={evalRef} id="evaluate" style={{ scrollMarginTop: 80 }}><EvaluationForm key={p.id} p={p} narrow={narrow} /></div>
          <PublicEvaluations evals={evals.filter((e) => e.visibility === "public" && !hasBlockedWords(e.evaluation))} narrow={narrow} />
          {narrow && classList}
        </main>
      </div>
    </Page>
  );
}

// What evaluators say, once somebody has.
function Report({ p, narrow }) {
  const c = p.com;
  if (!c.strengths.length && !c.weaknesses.length && !c.fits.length) return null;
  const bars = (title, list, color, line) => (
    <div style={{ padding: 18, borderLeft: line && !narrow ? "1px solid #eef1f5" : 0, borderTop: line && narrow ? "1px solid #eef1f5" : 0 }}>
      <h2 className="hp-eyebrow">{title}</h2>
      {list.length ? list.map((s) => (
        <div key={s.term} style={{ marginBottom: 11 }}><div style={{ fontSize: 14, fontWeight: 800 }}>{s.term}</div>
          <div style={{ height: 4, background: "#edf0f4", borderRadius: 4, marginTop: 5 }}><div style={{ width: `${Math.min(100, s.pct)}%`, height: "100%", background: color, borderRadius: 4 }} /></div></div>
      )) : <p style={{ margin: 0, fontSize: 14, color: "#5b6b84" }}>None yet</p>}
    </div>
  );
  return (
    <section className="hp-card">
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1fr" }}>{bars("Top Strengths", c.strengths, "#1f9d4d")}{bars("Top Weaknesses", c.weaknesses, "#d33a31", true)}</div>
      {!!c.fits.length && <div style={{ borderTop: "1px solid #eef1f5", padding: 18 }}><h2 className="hp-eyebrow">NBA Fits</h2><div style={{ display: "flex", gap: 18 }}>{c.fits.map((t) => <TeamLogo key={t} abbr={t} size={54} />)}</div></div>}
    </section>
  );
}

const STAT_COLS = [["pts", "PTS"], ["reb", "REB"], ["ast", "AST"], ["stl", "STL"], ["blk", "BLK"], ["to", "TO"], ["min", "MIN"]];
const RATE_COLS = [["fg", "FG%"], ["tp", "3P%"], ["ft", "FT%"], ["efg", "eFG%"], ["ts", "TS%"], ["usg", "USG%"], ["ortg", "ORtg"], ["drtg", "DRtg"], ["pir", "PIR"]];
function Stats({ p }) {
  const { patchPlayer } = useHoops();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const s = p.Stats;
  const hasSource = (p.Source === "ncaa" && p.EspnId) || p.EuroCode;
  const refresh = async () => {
    setBusy(true); setNote("");
    try {
      const r = await hoopsApi("stats", { ids: [p.id] });
      if (r.stats[p.id]) patchPlayer(p.id, { Stats: r.stats[p.id], StatsAt: r.at }); else setNote(r.failed[0] || "No games on record this season.");
    } catch (e) { setNote(e.message); }
    setBusy(false);
  };
  const grid = (cols) => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(68px, 1fr))", gap: 8 }}>
      {cols.filter(([k]) => s[k] != null).map(([k, l]) => <div key={k} style={{ background: "var(--soft)", borderRadius: 8, padding: "10px 4px", textAlign: "center" }}><div style={{ font: `900 19px ${HEAD}`, color: BLUE }}>{Number(s[k]).toFixed(1)}</div><div style={{ fontSize: 11, fontWeight: 800, color: "#5b6b84", marginTop: 2 }}>{l}</div></div>)}
    </div>
  );
  return (
    <section className="hp-card">
      <div className="hp-cardhead"><h2 style={{ font: "inherit" }}>{s ? `${seasonText(s.season)} ${s.league} Stats` : "Season Stats"}</h2>
        {hasSource && <button type="button" onClick={refresh} disabled={busy} style={{ background: "none", border: 0, color: "#fff", textDecoration: "underline", cursor: "pointer", fontWeight: 700 }}>{busy ? "Updating…" : "Update"}</button>}</div>
      {s ? <div style={{ padding: 14, display: "grid", gap: 8 }}>{grid(STAT_COLS)}{grid(RATE_COLS)}<div style={{ fontSize: 12, color: "#5b6b84" }}>Per game over {s.games} {s.games === 1 ? "game" : "games"}{p.StatsAt ? ` · updated ${dayText(Date.parse(p.StatsAt))}` : ""}</div></div>
        : <p style={{ margin: 0, padding: 16, fontSize: 14, color: "#5b6b84" }}>{hasSource ? "Not loaded yet. Press Update to pull this season." : "There's no stats feed for this player's league."}</p>}
      {note && <div style={{ padding: "0 14px 12px" }}><Notice>{note}</Notice></div>}
    </section>
  );
}

function EvaluationForm({ p, narrow }) {
  const { uid, traits, putEval, dropEval } = useHoops();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const text = useRef(null);
  useEffect(() => {
    let live = true;
    myEvaluation(uid, p.id).then((e) => { if (live) { setSaved(e); setForm({ ...BLANK_EVAL, ...e }); } })
      .catch(() => { if (live) setNote({ kind: "error", text: "Your evaluation didn't load. Reload the page before editing it." }); });
    return () => { live = false; };
  }, [uid, p.id]);
  if (!form) return <section className="hp-card" style={{ padding: 20 }}>{note ? <Notice>{note.text}</Notice> : <LoadingSpinner size={32} />}</section>;
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async (over = {}) => {
    const next = { ...form, ...over };
    if (next.visibility === "public" && hasBlockedWords([next.evaluation, ...next.gameNotes.map((n) => n.note)].join(" "))) { setNote({ kind: "error", text: "Your evaluation has language that can't be posted publicly." }); return; }
    setBusy(true); setNote(null);
    try {
      const fields = Object.fromEntries(Object.keys(BLANK_EVAL).map((k) => [k, next[k]]));
      const r = await saveEvaluation(uid, p.id, fields, saved);
      setSaved(r.mine); setForm({ ...BLANK_EVAL, ...r.mine }); putEval(r.shared);
      setNote({ kind: "ok", text: "Evaluation saved." });
      if (!over.gameNotes) confetti({ particleCount: 120, spread: 75, origin: { y: 0.65 }, colors: [ORANGE, deep(p.Color1), "#ffffff"] });
    } catch (e) { console.error(e); setNote({ kind: "error", text: "Your evaluation didn't save. Try again." }); }
    setBusy(false);
  };
  const remove = async () => {
    if (!window.confirm(`Remove your evaluation of ${p.First} ${p.Last}?`)) return;
    setBusy(true);
    try { dropEval(await removeEvaluation(uid, p.id)); setSaved(null); setForm(BLANK_EVAL); setNote({ kind: "ok", text: "Evaluation removed." }); }
    catch { setNote({ kind: "error", text: "It didn't get removed. Try again." }); }
    setBusy(false);
  };
  const bullet = () => {
    const at = text.current?.selectionStart ?? form.evaluation.length;
    const before = form.evaluation.slice(0, at);
    const add = `${before && !before.endsWith("\n") ? "\n" : ""}• `;
    set("evaluation")(before + add + form.evaluation.slice(at));
    requestAnimationFrame(() => { text.current?.focus(); text.current?.setSelectionRange(at + add.length, at + add.length); });
  };
  const groups = groupsOf(p);
  const options = traits.filter((g) => !g.positions?.length || g.positions.some((x) => groups.includes(x)));
  const two = { display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1fr", gap: 16, marginBottom: 16 };
  return (
    <section className="hp-card">
      <div className="hp-cardhead"><h2 style={{ font: "inherit" }}>My Evaluation</h2>{saved && <span style={{ fontSize: 12 }}>Saved {dayText(saved.updatedMs)}</span>}</div>
      <div style={{ padding: narrow ? 14 : 22 }}>
        <div style={{ ...two, gridTemplateColumns: narrow ? "1fr" : "1fr 1fr 1fr" }}>
          <Pick label="Grade" value={form.grade} onChange={set("grade")} empty="Select a grade" options={["Watchlist", ...GRADES]} />
          <Pick label="Potential" value={form.potential} onChange={set("potential")} empty="Select A+ to F" options={POTENTIALS} />
          <Pick label="Visibility" value={form.visibility} onChange={set("visibility")} options={[["public", "Public"], ["private", "Private"]]} />
        </div>
        <div style={two}>
          <Traits label="Strengths" value={form.strengths} other={form.weaknesses} options={options} onChange={set("strengths")} />
          <Traits label="Weaknesses" value={form.weaknesses} other={form.strengths} options={options} onChange={set("weaknesses")} />
        </div>
        <div style={{ marginBottom: 16 }}><Pick label="NBA fit" value={form.nbaFit} onChange={set("nbaFit")} empty="Select an NBA team" options={NBA_TEAMS.map((t) => [t.abbr, t.full])} /></div>
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 6 }}><label className="hp-label" htmlFor="hp-eval" style={{ margin: 0 }}>Evaluation</label><button type="button" className="hp-pill" style={{ padding: "4px 12px" }} onClick={bullet}>• Add bullet</button></div>
          <textarea id="hp-eval" ref={text} className="hp-input" rows={7} value={form.evaluation} onChange={(e) => set("evaluation")(e.target.value)} placeholder="Write your evaluation" />
        </div>
        <GameNotes p={p} notes={form.gameNotes} busy={busy} onSave={(gameNotes) => save({ gameNotes })} />
        {note && <Notice kind={note.kind}>{note.text}</Notice>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
          <button type="button" className="hp-btn orange" disabled={busy} onClick={() => save()}>{busy ? "Saving…" : "Save evaluation"}</button>
          {saved && <button type="button" className="hp-btn danger" disabled={busy} onClick={remove}>Remove</button>}
        </div>
      </div>
    </section>
  );
}
function Pick({ label, value, onChange, options, empty }) {
  return (
    <label style={{ display: "block" }}><span className="hp-label">{label}</span>
      <select className="hp-input" value={value} onChange={(e) => onChange(e.target.value)}>{empty && <option value="">{empty}</option>}{options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{l}</option>; })}</select></label>
  );
}
const MAX_TRAITS = 5;
function Traits({ label, value, other, options, onChange }) {
  return (
    <div>
      <span className="hp-label">{label} (up to {MAX_TRAITS})</span>
      <details className="hp-input" style={{ padding: 0 }}>
        <summary style={{ padding: "10px 12px", cursor: "pointer", color: value.length ? "var(--ink)" : "#5b6b84" }}>{value.length ? value.join(", ") : `Select ${label.toLowerCase()}`}</summary>
        <div style={{ padding: "4px 12px 12px", maxHeight: 320, overflowY: "auto" }}>
          {options.length ? options.map((g) => (
            <fieldset key={g.name} style={{ border: 0, padding: 0, margin: "8px 0 0" }}><legend style={{ font: `900 11px ${HEAD}`, color: BLUE, padding: 0, letterSpacing: ".06em" }}>{g.name}</legend>
              {g.traits.map((t) => <label key={t} style={{ display: "block", padding: "4px 0", fontSize: 14, fontWeight: 600 }}><input type="checkbox" checked={value.includes(t)} disabled={other.includes(t) || (!value.includes(t) && value.length >= MAX_TRAITS)} onChange={() => onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t])} style={{ marginRight: 8, accentColor: ORANGE }} />{t}</label>)}
            </fieldset>
          )) : <p style={{ margin: "6px 0 0", fontSize: 13, color: "#5b6b84" }}>No traits set up yet. Admins add them in Admin → Traits.</p>}
        </div>
      </details>
    </div>
  );
}

const TAGS = ["Excellent", "Good", "Average", "Poor"];
const WORDS = 50;
function GameNotes({ p, notes, busy, onSave }) {
  const [open, setOpen] = useState(false);
  const [games, setGames] = useState(null);
  const [form, setForm] = useState({ game: "", tag: "", note: "" });
  const [error, setError] = useState("");
  const league = p.Source === "ncaa" || p.Source === "nbl" ? p.Source : null;
  useEffect(() => {
    if (!open || games || !league) return;
    hoopsApi("games", { source: league, team: p.TeamId }).then((r) => setGames(r.games)).catch((e) => { setGames([]); setError(e.message); });
  }, [open, games, league, p.TeamId]);
  if (!league) return null;
  const left = (games || []).filter((g) => !notes.some((n) => n.gameId === g.id));
  const add = () => {
    const g = left.find((x) => x.id === form.game);
    if (!g) return;
    if (form.note.trim().split(/\s+/).length > WORDS) { setError(`Keep the note to ${WORDS} words.`); return; }
    setError(""); setForm({ game: "", tag: "", note: "" });
    onSave([...notes, { gameId: g.id, opponent: g.opponent, dateMs: g.dateMs, tag: form.tag, note: form.note.trim() }]);
  };
  return (
    <div style={{ border: "1px solid #cfd8e4", borderRadius: 10 }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} style={{ width: "100%", display: "flex", justifyContent: "space-between", background: "none", border: 0, padding: "11px 14px", font: `900 13px ${HEAD}`, color: BLUE, cursor: "pointer" }}><span>Game Notes{notes.length ? ` (${notes.length})` : ""}</span><span aria-hidden="true">{open ? "▴" : "▾"}</span></button>
      {open && <div style={{ padding: "0 14px 14px" }}>
        {[...notes].sort((a, b) => b.dateMs - a.dateMs).map((n) => (
          <div key={n.gameId} className="hp-row" style={{ padding: "8px 0", fontSize: 14 }}><div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><b>vs {n.opponent}, {dayText(n.dateMs)}{n.tag ? ` · ${n.tag}` : ""}</b><button type="button" disabled={busy} onClick={() => onSave(notes.filter((x) => x.gameId !== n.gameId))} style={{ background: "none", border: 0, color: "#b3261e", textDecoration: "underline", cursor: "pointer" }}>Remove</button></div>{n.note && <div style={{ marginTop: 3, color: "#33415a" }}>{n.note}</div>}</div>
        ))}
        {!games ? <LoadingSpinner size={24} /> : left.length ? (
          <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
            <select className="hp-input" aria-label="Game" value={form.game} onChange={(e) => setForm({ ...form, game: e.target.value })}><option value="">Select a game</option>{left.map((g) => <option key={g.id} value={g.id}>vs {g.opponent}, {dayText(g.dateMs)}</option>)}</select>
            <select className="hp-input" aria-label="How he played" value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value })}><option value="">How did he play? (optional)</option>{TAGS.map((t) => <option key={t}>{t}</option>)}</select>
            <textarea className="hp-input" rows={2} aria-label="Note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder={`Note (optional, ${WORDS} words)`} />
            <button type="button" className="hp-btn ghost" disabled={!form.game || busy} onClick={add}>{form.note.trim() || form.tag ? "Add game note" : "Mark watched"}</button>
          </div>
        ) : <p style={{ margin: "8px 0 0", fontSize: 13, color: "#5b6b84" }}>No more finished games to note.</p>}
        <Notice>{error}</Notice>
      </div>}
    </div>
  );
}

function PublicEvaluations({ evals, narrow }) {
  const [names, setNames] = useState({});
  const uids = evals.map((e) => e.uid).sort().join();
  useEffect(() => { if (uids) fetchNames(uids.split(",")).then(setNames); }, [uids]);
  if (!evals.length) return null;
  const list = (title, items) => !!items?.length && <div style={{ flex: "1 1 140px" }}><h3 className="hp-eyebrow">{title}</h3>{items.map((s) => <div key={s} className="hp-row" style={{ padding: "5px 0", fontSize: 14, fontWeight: 700 }}>{s}</div>)}</div>;
  return (
    <section>
      <h2 className="hp-eyebrow" style={{ fontSize: 14 }}>Public Evaluations</h2>
      <div style={{ display: "grid", gap: 14 }}>
        {[...evals].sort((a, b) => b.updatedMs - a.updatedMs).map((e) => (
          <article key={e.id} className="hp-card">
            <div className="hp-cardhead"><span>{names[e.uid] || "…"}</span><span style={{ fontSize: 12 }}>{dayText(e.updatedMs)}</span></div>
            <div style={{ padding: narrow ? 14 : 18, display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}><GradeBadge grade={e.grade} /><PotentialBadge potential={e.potential} />{e.nbaFit && <TeamLogo abbr={e.nbaFit} size={48} />}</div>
              {list("Strengths", e.strengths)}{list("Weaknesses", e.weaknesses)}
              {e.evaluation?.trim() && <div style={{ flex: "1 1 100%", whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 15, lineHeight: 1.6 }}>{e.evaluation.trim()}</div>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
