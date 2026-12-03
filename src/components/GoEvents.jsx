// src/components/GoEvents.jsx
//
// Admin → Go → Events (user, 2026-12-03): draft-season invites from a phone —
// the Combine, the Senior Bowl, the East-West Shrine Bowl and Pro Days
// (events/{year}). Same writes as desktop Admin → Events (utils/
// eventInvites.js); Combine results stay on desktop.
//   Not invited  the class (players with Eligible = the event year), best
//                community grade first — tap Invite
//   Invited      who's in: the all-star games' team (two big buttons), a
//                pro day's school, Remove (with Undo)
//   Search       (user, 2026-12-03) every college player, not just the class:
//                We-Draft players in any class, then everyone on a CFBD
//                roster (utils/cfbdAdd.js). Someone not on We-Draft.com gets
//                a profile first — position / recruit year from his roster,
//                in the event's draft class — then the invite.
//   + by hand    someone on no roster at all (a name only, no profile)
//   Pro Days also gets its schedule (school + date) at the top.
import { useEffect, useMemo, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { gradeLabel } from "../utils/gradeScale";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { portalTeamSlug } from "../utils/portalTeams";
import { EVENT_PAGES, EVENT_POSITIONS, CURRENT_EVENT_YEAR, eventPath, participantsOf, proDaySchedule } from "../utils/events";
import { participantEntry, saveEventPatch, removeEventPath, mergeLocal, removeLocal, manualId } from "../utils/eventInvites";
import { loadCfbdPeople, cfbdRosterRow, cfbdAddDefaults, linkedPlayer, createFromCfbd } from "../utils/cfbdAdd";

const BLUE = "#0055a5";
const GREEN = "#15803d";
const RED = "#c0392b";
const INK = "#0b1a2e";
const BODY = "Arial, sans-serif";
const PAGE = 25;
const card = { background: "#fff", borderRadius: 14, border: "1px solid #e3e8ef", padding: 14, display: "grid", gap: 10 };
const big = (color, filled = true) => ({
  minHeight: 44, borderRadius: 10, border: `2px solid ${color}`, background: filled ? color : "#fff", color: filled ? "#fff" : color,
  fontFamily: BODY, fontSize: 14.5, fontWeight: 900, padding: "0 14px", cursor: "pointer",
});
const field = { width: "100%", boxSizing: "border-box", border: "2px solid #d5dbe4", borderRadius: 10, padding: "12px", fontSize: 16, fontFamily: BODY };
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const nameOf = (p) => `${p.First || ""} ${p.Last || ""}`.trim();
const EVENTS = Object.values(EVENT_PAGES).filter((e) => !e.tracker);
const WD_POS = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB", "K", "P", "LS"];

export default function GoEvents({ players, grades, flash }) {
  const year = CURRENT_EVENT_YEAR;
  const [slug, setSlug] = useState("senior-bowl");
  const [data, setData] = useState(null);
  const [view, setView] = useState("out"); // out | in
  const [q, setQ] = useState("");
  const [pos, setPos] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState("");
  const [schools, setSchools] = useState([]);
  const [cfbd, setCfbd] = useState(null); // every CFBD roster player (loaded on the first search)
  const [created, setCreated] = useState([]); // profiles made here this session
  const ev = EVENT_PAGES[slug];

  useEffect(() => {
    getDoc(doc(db, "events", String(year))).then((s) => setData(s.exists() ? s.data() : {})).catch(() => setData({}));
    getSiteSnapshot("_cfbTeams").then((s) => setSchools(Object.values(s?.teams || {}).map((t) => t.School).filter(Boolean).sort())).catch(() => {});
  }, [year]);
  useEffect(() => { setShown(PAGE); }, [slug, view, q, pos]);
  useEffect(() => {
    if (cfbd || norm(q).length < 2) return;
    loadCfbdPeople().then(setCfbd).catch(() => setCfbd([]));
  }, [q, cfbd]);

  const save = async (patch, msg, undo) => {
    await saveEventPatch(year, patch);
    setData((d) => mergeLocal(d, patch));
    if (msg) flash(msg, undo);
  };
  const remove = async (path, msg, undo) => {
    await removeEventPath(year, path);
    setData((d) => removeLocal(d, path));
    if (msg) flash(msg, undo);
  };
  const run = (id, fn) => async () => {
    setBusy(id);
    try { await fn(); } catch (e) { flash(`Couldn't save: ${e.message || e}`); }
    setBusy("");
  };

  const classPlayers = useMemo(() => (players || []).filter((p) => String(p.Eligible) === String(year)), [players, year]);
  const people = useMemo(() => participantsOf(data, slug), [data, slug]);
  const schedule = useMemo(() => proDaySchedule(data), [data]);
  const invited = useMemo(() => new Set(people.map((p) => p.id)), [people]);
  const gradeOf = (id) => (grades[id] == null ? 99 : grades[id]);
  const t = norm(q);
  const match = (name, school, position) => (!t || norm(`${name} ${school}`).includes(t)) && (!pos || position === pos);
  const outList = useMemo(() => classPlayers
    .filter((p) => !invited.has(p.id) && p.Live !== false && match(nameOf(p), p.School, p.Position))
    .sort((a, b) => gradeOf(a.id) - gradeOf(b.id) || nameOf(a).localeCompare(nameOf(b))),
  [classPlayers, invited, t, pos, grades]); // eslint-disable-line react-hooks/exhaustive-deps
  const inList = useMemo(() => people.filter((p) => match(p.name, p.school, p.position))
    .sort((a, b) => gradeOf(a.playerId) - gradeOf(b.playerId) || a.name.localeCompare(b.name)),
  [people, t, pos, grades]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = view === "out" ? outList : inList;
  // Searching: We-Draft players outside the class, then CFBD roster players
  // who aren't on We-Draft.com (name + school not already a profile).
  const searching = view === "out" && t.length >= 2;
  const allWd = useMemo(() => [...(players || []), ...created], [players, created]);
  const otherWd = useMemo(() => (!searching ? [] : allWd
    .filter((p) => String(p.Eligible) !== String(year) && !invited.has(p.id) && match(nameOf(p), p.School, p.Position))
    .slice(0, 10)), [searching, allWd, invited, t, pos, year]); // eslint-disable-line react-hooks/exhaustive-deps
  const wdKeys = useMemo(() => new Set(allWd.map((p) => norm(`${nameOf(p)} ${p.School}`))), [allWd]);
  const cfbdHits = useMemo(() => (!searching || !cfbd ? [] : cfbd
    .filter((r) => !r.onWeDraft && !wdKeys.has(norm(`${r.first} ${r.last} ${r.school}`)) && norm(`${r.first} ${r.last} ${r.school}`).includes(t))
    .slice(0, 15)), [searching, cfbd, wdKeys, t]);

  const invite = (p) => run(p.id, () => {
    const entry = participantEntry(p, ev.key, data);
    return save({ [ev.key]: { p: { [p.id]: entry } } }, `${nameOf(p)} invited to the ${ev.short}`,
      () => remove([ev.key, "p", p.id]).catch(() => {}));
  })();
  const uninvite = (p) => run(p.id, () => {
    const { id, ...entry } = p;
    return remove([ev.key, "p", id], `${p.name} removed from the ${ev.short}`,
      () => save({ [ev.key]: { p: { [id]: entry } } }).catch(() => {}));
  })();
  const patch = (p, change, msg) => run(p.id, () => save({ [ev.key]: { p: { [p.id]: change } } }, msg))();
  // A CFBD roster player: his profile (made now, unless the roster row is
  // already linked to one), then the invite.
  const createAndInvite = (r, form) => run(`c${r.cfbd}`, async () => {
    const got = await cfbdRosterRow(r.teamId, r.cfbd, r.school);
    if (!got) throw new Error("his roster row is gone — try Admin → Player Data → CFB Universe");
    let player = await linkedPlayer(got.row);
    const made = !player;
    if (!player) player = await createFromCfbd(got.row, got.roster, { pos: form.pos, eligible: year, recruitYear: form.recruitYear, live: form.live });
    setCreated((c) => [...c, player]);
    await save({ [ev.key]: { p: { [player.id]: participantEntry(player, ev.key, data) } } },
      `${nameOf(player)}${made ? ": profile created and" : ""} invited to the ${ev.short}`);
  })();

  if (!data) return <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Loading events…</div>;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {/* Events */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {EVENTS.map((e) => {
          const on = e.slug === slug;
          const n = Object.keys(data?.[e.key]?.p || {}).length;
          return (
            <button key={e.slug} type="button" onClick={() => setSlug(e.slug)} style={{
              borderRadius: 12, border: `2px solid ${on ? e.color : "#dfe5ee"}`, background: on ? e.color : "#fff", color: on ? "#fff" : INK,
              padding: "10px 8px", cursor: "pointer", fontFamily: BODY, display: "flex", alignItems: "center", gap: 8, textAlign: "left",
            }}>
              {e.logo ? <img src={e.logo} alt="" style={{ width: 28, height: 28, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ fontSize: 20 }}>🏟️</span>}
              <span style={{ display: "grid" }}>
                <span style={{ fontSize: 14, fontWeight: 900 }}>{e.short}</span>
                <span style={{ fontSize: 11, fontWeight: 800, opacity: 0.8 }}>{n} invited</span>
              </span>
            </button>
          );
        })}
      </div>

      {slug === "pro-days" && <ProDaySchedule schedule={schedule} schools={schools} people={people} busy={busy} run={run}
        onSave={(k, school, date) => save({ proDays: { s: { [k]: { school, date } } } }, `${school} pro day saved`)}
        onRemove={(d) => remove(["proDays", "s", d.key], `${d.school} pro day removed`, () => save({ proDays: { s: { [d.key]: { school: d.school, date: d.date } } } }).catch(() => {}))} />}

      {/* Not invited / Invited + search */}
      <div style={{ display: "flex", background: "#e6ebf1", borderRadius: 999, padding: 4, gap: 2 }}>
        {[["out", `Not invited (${classPlayers.filter((p) => !invited.has(p.id) && p.Live !== false).length})`], ["in", `Invited (${people.length})`]].map(([k, label]) => (
          <button key={k} type="button" onClick={() => setView(k)} style={{ flex: 1, border: "none", borderRadius: 999, padding: "10px 4px", cursor: "pointer", fontFamily: BODY,
            background: view === k ? BLUE : "transparent", color: view === k ? "#fff" : "#526077", fontWeight: 900, fontSize: 13 }}>{label}</button>
        ))}
      </div>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or school" style={field} />
      <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", paddingBottom: 2 }}>
        {["", ...EVENT_POSITIONS].map((x) => (
          <button key={x || "all"} type="button" onClick={() => setPos(x)} style={{ flexShrink: 0, borderRadius: 999, padding: "7px 13px", fontFamily: BODY, fontWeight: 900, fontSize: 12.5, cursor: "pointer",
            border: `1.5px solid ${pos === x ? BLUE : "#d9e0ea"}`, background: pos === x ? BLUE : "#fff", color: pos === x ? "#fff" : "#33415a" }}>{x || "All"}</button>
        ))}
      </div>

      {list.length === 0 && <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>{view === "out" ? "Everyone who matches is invited." : `No one at the ${ev.short} yet.`}</div>}
      {list.slice(0, shown).map((p) => view === "out" ? (
        <div key={p.id} style={{ ...card, gridTemplateColumns: "1fr auto", alignItems: "center" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 900, color: INK }}>{nameOf(p)}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#5a6475" }}>{p.Position} · {p.School}{grades[p.id] != null ? ` · ${gradeLabel(grades[p.id])}` : ""}</div>
          </div>
          <button type="button" disabled={busy === p.id} onClick={() => invite(p)} style={{ ...big(ev.color), opacity: busy === p.id ? 0.5 : 1 }}>Invite</button>
        </div>
      ) : (
        <InvitedCard key={p.id} p={p} ev={ev} schedule={schedule} busy={busy === p.id} grade={grades[p.playerId]}
          onTeam={(team) => patch(p, { team }, team ? `${p.name}: ${team} Team` : `${p.name}: team cleared`)}
          onDay={(day) => patch(p, { day }, day ? `${p.name}: ${schedule.find((d) => d.key === day)?.school} pro day` : `${p.name}: pro day TBA`)}
          onRemove={() => uninvite(p)} />
      ))}
      {list.length > shown && <button type="button" onClick={() => setShown((n) => n + PAGE)} style={big(BLUE, false)}>Show more ({list.length - shown} left)</button>}

      {searching && otherWd.length > 0 && (
        <>
          <SectionHead>On We-Draft.com, another class</SectionHead>
          {otherWd.map((p) => (
            <div key={p.id} style={{ ...card, gridTemplateColumns: "1fr auto", alignItems: "center" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 900, color: INK }}>{nameOf(p)}</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#5a6475" }}>{p.Position} · {p.School} · <b>{p.Eligible} class</b></div>
              </div>
              <button type="button" disabled={busy === p.id} onClick={() => invite(p)} style={{ ...big(ev.color), opacity: busy === p.id ? 0.5 : 1 }}>Invite</button>
            </div>
          ))}
        </>
      )}
      {searching && (
        <>
          <SectionHead>College players not on We-Draft.com</SectionHead>
          {!cfbd ? <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Searching every college roster…</div>
            : cfbdHits.length === 0 ? <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>No one else on a college roster matches.</div>
              : cfbdHits.map((r) => <CfbdCard key={r.cfbd} r={r} ev={ev} year={year} busy={busy === `c${r.cfbd}`} onCreate={(form) => createAndInvite(r, form)} />)}
        </>
      )}

      <ByHand ev={ev} onAdd={(entry) => run("hand", () => save({ [ev.key]: { p: { [manualId(entry.name, entry.school)]: entry } } }, `${entry.name} added to the ${ev.short}`))()} />
      <a href={eventPath(slug, year, "participants")} target="_blank" rel="noreferrer" style={{ textAlign: "center", fontWeight: 900, color: BLUE, fontSize: 14, padding: 6 }}>View the {ev.short} page ↗</a>
    </div>
  );
}

const SectionHead = ({ children }) => (
  <div style={{ marginTop: 6, fontSize: 12, fontWeight: 900, color: "#5a6475", letterSpacing: "0.12em", textTransform: "uppercase" }}>{children}</div>
);

// A CFBD roster player who isn't on We-Draft.com: "Create profile & invite"
// opens his defaults (from the roster row) to confirm first.
function CfbdCard({ r, ev, year, busy, onCreate }) {
  const [form, setForm] = useState(null); // { pos, recruitYear, live, row }
  const [err, setErr] = useState("");
  const open = async () => {
    setErr("");
    try {
      const got = await cfbdRosterRow(r.teamId, r.cfbd, r.school);
      if (!got) { setErr("His roster row is gone."); return; }
      const d = await cfbdAddDefaults(got.row);
      setForm({ ...d, live: true, row: got.row });
    } catch (e) { setErr(e.message || String(e)); }
  };
  const row = form?.row;
  return (
    <div style={{ ...card, opacity: busy ? 0.6 : 1 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 900, color: INK }}>{r.first} {r.last}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#5a6475" }}>{r.cfbdPos || "—"} · {r.school}{row ? ` · ${[row.yr > 1000 ? "FR" : ["", "FR", "SO", "JR", "SR"][row.yr] || (row.yr ? "GR" : ""), row.ht ? `${Math.floor(row.ht / 12)}'${row.ht % 12}"` : "", row.wt ? `${row.wt} lbs` : ""].filter(Boolean).join(" · ")}` : ""}</div>
        </div>
        {!form && <button type="button" onClick={open} style={big(ev.color, false)}>Add</button>}
      </div>
      {err && <div style={{ color: RED, fontWeight: 800, fontSize: 13 }}>{err}</div>}
      {form && (
        <>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#5a6475" }}>Not on We-Draft.com yet. This makes his profile ({year} class) from his roster, then invites him.</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 900, color: "#5a6475" }}>Position
              <select value={form.pos} onChange={(e) => setForm({ ...form, pos: e.target.value })} style={field}>
                <option value="">Pick…</option>
                {WD_POS.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 900, color: "#5a6475" }}>Recruit year
              <input inputMode="numeric" maxLength={4} value={form.recruitYear} onChange={(e) => setForm({ ...form, recruitYear: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 2022" style={field} />
            </label>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 800, color: INK }}>
            <input type="checkbox" checked={form.live} onChange={(e) => setForm({ ...form, live: e.target.checked })} style={{ width: 20, height: 20 }} />
            Live on the site
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 8 }}>
            <button type="button" onClick={() => setForm(null)} style={big("#7a8597", false)}>Cancel</button>
            <button type="button" disabled={busy || !form.pos || !/^\d{4}$/.test(form.recruitYear)} onClick={() => onCreate(form)}
              style={{ ...big(ev.color), opacity: busy || !form.pos || !/^\d{4}$/.test(form.recruitYear) ? 0.5 : 1 }}>Create profile & invite</button>
          </div>
        </>
      )}
    </div>
  );
}

function InvitedCard({ p, ev, schedule, busy, grade, onTeam, onDay, onRemove }) {
  return (
    <div style={{ ...card, opacity: busy ? 0.6 : 1 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 900, color: INK }}>{p.name}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#5a6475" }}>{p.position} · {p.school}{!p.playerId ? " · by hand" : grade != null ? ` · ${gradeLabel(grade)}` : ""}</div>
        </div>
        <button type="button" disabled={busy} onClick={() => window.confirm(`Remove ${p.name} from the ${ev.short}?`) && onRemove()} style={{ ...big(RED, false), minHeight: 36, fontSize: 13 }}>Remove</button>
      </div>
      {ev.teams && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {ev.teams.map((team, i) => {
            const on = p.team === team;
            const c = i ? ev.accent : ev.accent2 || ev.color;
            return <button key={team} type="button" disabled={busy} onClick={() => onTeam(on ? "" : team)} style={big(c, on)}>{on ? "✓ " : ""}{team}</button>;
          })}
        </div>
      )}
      {ev.slug === "pro-days" && (
        <select value={p.day || ""} disabled={busy} onChange={(e) => onDay(e.target.value)} style={field}>
          <option value="">Pro day: TBA</option>
          {schedule.map((d) => <option key={d.key} value={d.key}>{d.school} · {d.date.slice(5)}</option>)}
        </select>
      )}
    </div>
  );
}

function ProDaySchedule({ schedule, schools, people, onSave, onRemove, busy, run }) {
  const [open, setOpen] = useState(false);
  const [school, setSchool] = useState("");
  const [date, setDate] = useState("");
  return (
    <div style={card}>
      <button type="button" onClick={() => setOpen((o) => !o)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: BODY }}>
        <span style={{ fontSize: 15, fontWeight: 900, color: INK }}>Pro day schedule ({schedule.length})</span>
        <span style={{ fontSize: 18, color: "#7a8597" }}>{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <>
          <input list="go-pd-schools" value={school} onChange={(e) => setSchool(e.target.value)} placeholder="School" style={field} />
          <datalist id="go-pd-schools">{schools.map((s) => <option key={s} value={s} />)}</datalist>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={field} />
          <button type="button" disabled={!school.trim() || !date || busy === "pd"} style={big(GREEN)}
            onClick={run("pd", async () => { await onSave(portalTeamSlug(school.trim()), school.trim(), date); setSchool(""); setDate(""); })}>Add pro day</button>
          {schedule.map((d) => (
            <div key={d.key} style={{ display: "flex", alignItems: "center", gap: 8, borderTop: "1px solid #eef1f5", paddingTop: 8 }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 900, color: INK }}>{d.school}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#5a6475" }}>{people.filter((p) => p.day === d.key).length} players</span>
              </span>
              <input type="date" value={d.date} onChange={(e) => e.target.value && onSave(d.key, d.school, e.target.value)} style={{ ...field, width: "auto", padding: 8 }} />
              <button type="button" onClick={() => window.confirm(`Remove ${d.school}'s pro day?`) && onRemove(d)} style={{ ...big(RED, false), minHeight: 36, padding: "0 10px" }}>✕</button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function ByHand({ ev, onAdd }) {
  const [open, setOpen] = useState(false);
  const [m, setM] = useState({ name: "", position: "", school: "" });
  return (
    <div style={card}>
      <button type="button" onClick={() => setOpen((o) => !o)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: BODY }}>
        <span style={{ fontSize: 15, fontWeight: 900, color: INK }}>+ Add someone by hand</span>
        <span style={{ fontSize: 18, color: "#7a8597" }}>{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#5a6475" }}>For a player who isn't on We-Draft.com.</div>
          <input value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} placeholder="Full name" style={field} />
          <select value={m.position} onChange={(e) => setM({ ...m, position: e.target.value })} style={field}>
            <option value="">Position</option>
            {EVENT_POSITIONS.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <input value={m.school} onChange={(e) => setM({ ...m, school: e.target.value })} placeholder="School" style={field} />
          <button type="button" disabled={!m.name.trim()} style={big(ev.color)} onClick={async () => {
            await onAdd({ name: m.name.trim(), position: m.position, school: m.school.trim(), slug: "", playerId: "", addedAt: new Date().toISOString() });
            setM({ name: "", position: "", school: "" });
          }}>Add to the {ev.short}</button>
        </>
      )}
    </div>
  );
}
