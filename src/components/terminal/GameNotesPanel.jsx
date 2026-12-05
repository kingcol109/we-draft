// src/components/terminal/GameNotesPanel.jsx — the Scouting Terminal's
// Game Notes tab: every game of his college career ESPN has (utils/
// scoutTerminal.js loadGameLog) under season headers — newest season first,
// the games inside each season in the order played,
// as cards — opponent's dark logo, result, his line. All start closed.
// Opening one shows his box score for that game and the note: a tag
// (Great … Awful) and up to GAME_NOTE_MAX_WORDS words. Notes save into the
// evaluation's gameNotes (the shape the player page shows), so they show
// up there too.
import React, { useEffect, useMemo, useState } from "react";
import { T, fmtDate } from "./theme";
import { GAME_NOTE_MAX_WORDS, GAME_NOTE_TAGS, gameLine, gameNoteId, statSummary, wordCount } from "../../utils/scoutTerminal";

const tagColor = (tag) => GAME_NOTE_TAGS.find((t) => t.key === tag)?.color || T.faint;
const resultColor = (r) => (r === "W" ? T.green : r === "L" ? "#f48b89" : T.dim);

function OppLogo({ src, abbr, size = 40 }) {
  const [bad, setBad] = useState(false);
  return (
    <div style={{ width: size, height: size, borderRadius: 12, background: "rgba(255,255,255,.05)", display: "flex", alignItems: "center", justifyContent: "center", flex: "0 0 auto" }}>
      {src && !bad ? <img src={src} alt="" onError={() => setBad(true)} style={{ width: size * 0.72, height: size * 0.72, objectFit: "contain" }} />
        : <span style={{ fontSize: 11, fontWeight: 700, color: T.dim }}>{abbr || "–"}</span>}
    </div>
  );
}

function NoteEditor({ game, existing, onSave, onRemove, saving }) {
  const [tag, setTag] = useState(existing?.tag || "");
  const [text, setText] = useState(existing?.note || "");
  useEffect(() => { setTag(existing?.tag || ""); setText(existing?.note || ""); }, [existing?.tag, existing?.note]);
  const words = wordCount(text);
  const over = words > GAME_NOTE_MAX_WORDS;
  const changed = (existing?.note || "") !== text || (existing?.tag || "") !== tag;
  const save = () => onSave({
    gameId: gameNoteId(game), cfbdGameId: Number(game.id) || null, opponent: game.opponent, dateMs: game.dateMs || 0, tag, note: text.trim(),
  });
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        <span className="st-label" style={{ marginRight: 6 }}>How did he look?</span>
        {GAME_NOTE_TAGS.map((t) => {
          const on = tag === t.key;
          return (
            <button key={t.key} type="button" onClick={() => setTag(on ? "" : t.key)} className="st-chip" style={on ? { background: t.color, color: "#0b0f19", fontWeight: 700 } : undefined}>
              <span style={{ width: 7, height: 7, borderRadius: 7, background: on ? "#0b0f19" : t.color }} />{t.key}
            </button>
          );
        })}
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={9}
        placeholder={`What did you see? Up to ${GAME_NOTE_MAX_WORDS} words.`}
        style={{ width: "100%", padding: "14px 16px", fontSize: 15 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
        <button type="button" className="st-btn st-btn-gold" disabled={saving || over || (!changed && !!existing)} onClick={save}>
          {saving ? "Saving…" : existing ? "Update note" : text.trim() ? "Save note" : "Mark as watched"}
        </button>
        {existing && <button type="button" className="st-btn st-btn-danger" disabled={saving} onClick={() => onRemove(existing.gameId)}>Delete</button>}
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12.5, color: over ? T.red : T.faint }}>{words} / {GAME_NOTE_MAX_WORDS} words</span>
      </div>
    </div>
  );
}

export default function GameNotesPanel({ games: rawGames, gameNotes, onSaveNote, onRemoveNote, saving, seasonStats }) {
  // Newest season on top; within a season, oldest game first.
  const games = useMemo(() => (rawGames ? [...rawGames].sort((a, b) => (Number(b.season) || 0) - (Number(a.season) || 0) || (a.dateMs || 0) - (b.dateMs || 0)) : rawGames), [rawGames]);
  const noteById = useMemo(() => new Map((gameNotes || []).map((n) => [n.gameId, n])), [gameNotes]);
  const [openId, setOpenId] = useState("");
  const orphans = (gameNotes || []).filter((n) => !(games || []).some((g) => gameNoteId(g) === n.gameId));

  if (games === null) return <div className="st-live" style={{ color: T.dim, padding: 30 }}>Loading his career…</div>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {seasonStats && statSummary(seasonStats) && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "2px 2px 8px", fontSize: 13.5, color: T.dim }}>
          <span className="st-label">2026 season</span><span style={{ color: T.text }}>{statSummary(seasonStats)}</span>
        </div>
      )}
      {games.length === 0 && <div className="st-card" style={{ color: T.dim }}>No college games found for him yet.</div>}
      {games.map((g, gi) => {
        const id = gameNoteId(g);
        const n = noteById.get(id);
        const open = id === openId;
        const line = gameLine(g.blocks);
        const newSeason = g.season && g.season !== games[gi - 1]?.season;
        const seasonGames = newSeason ? games.filter((x) => x.season === g.season) : null;
        return (
          <React.Fragment key={id}>
          {newSeason && (
            <div style={{ display: "flex", alignItems: "baseline", gap: 12, padding: gi ? "18px 2px 4px" : "0 2px 4px" }}>
              <span style={{ fontFamily: T.head, fontSize: 26, letterSpacing: ".03em" }}>{g.season}</span>
              <span style={{ fontSize: 13, color: T.faint }}>
                {seasonGames.length} game{seasonGames.length === 1 ? "" : "s"} · {seasonGames.filter((x) => noteById.has(gameNoteId(x))).length} noted
              </span>
            </div>
          )}
          <div style={{ background: T.panel, borderRadius: 16, overflow: "hidden", boxShadow: open ? `inset 0 0 0 1px ${T.line2}` : "none" }}>
            <button type="button" onClick={() => setOpenId(open ? "" : id)} className="st-row" style={{ display: "flex", alignItems: "center", gap: 14, width: "100%", padding: "14px 18px", border: 0, background: "transparent", color: T.text, textAlign: "left" }}>
              <OppLogo src={g.oppLogo} abbr={g.oppAbbr} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 700, fontSize: 15 }}>{g.home ? "vs" : "at"} {g.opponent}</span>
                  {g.score && <span style={{ fontSize: 13.5, fontWeight: 700, color: resultColor(g.result) }}>{g.result} {g.score}</span>}
                  <span style={{ fontSize: 12.5, color: T.faint }}>{fmtDate(g.dateMs)}{g.week ? ` · Week ${g.week}` : ""}</span>
                </div>
                <div style={{ fontSize: 13, color: line ? T.dim : T.faint, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{line || (g.blocks ? "No stats recorded" : "")}</div>
              </div>
              {n && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: T.dim, background: "rgba(255,255,255,.05)", borderRadius: 999, padding: "4px 10px" }}>
                  <span style={{ width: 7, height: 7, borderRadius: 7, background: n.tag ? tagColor(n.tag) : T.blue }} />{n.tag || (n.note ? "Noted" : "Watched")}
                </span>
              )}
              <span style={{ color: T.faint, fontSize: 12, transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }}>▾</span>
            </button>
            {open && (
              <div style={{ padding: "4px 18px 18px" }}>
                {g.blocks.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 18 }}>
                    {g.blocks.map((b) => (
                      <div key={b.cat} style={{ background: T.panel2, borderRadius: 12, padding: "10px 14px" }}>
                        <div className="st-label" style={{ marginBottom: 8, fontSize: 11.5 }}>{b.label}</div>
                        <div style={{ display: "flex", gap: 16 }}>
                          {b.cells.map((c) => (
                            <div key={c.k} style={{ textAlign: "center", minWidth: 28 }}>
                              <div style={{ fontSize: 16, fontWeight: 700 }}>{c.v === "" ? "–" : c.v}</div>
                              <div style={{ fontSize: 10.5, color: T.faint, marginTop: 2, fontWeight: 600 }}>{c.k}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <NoteEditor game={g} existing={n} onSave={onSaveNote} onRemove={onRemoveNote} saving={saving} />
              </div>
            )}
          </div>
          </React.Fragment>
        );
      })}

      {orphans.length > 0 && (
        <div className="st-card" style={{ marginTop: 8 }}>
          <div className="st-label" style={{ marginBottom: 6 }}>Other game notes</div>
          {orphans.map((n) => (
            <div key={n.gameId} style={{ borderTop: `1px solid ${T.line}`, padding: "12px 0" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>vs {n.opponent}</span>
                <span style={{ fontSize: 12.5, color: T.faint }}>{fmtDate(n.dateMs, { month: "short", day: "numeric", year: "numeric" })}</span>
                {n.tag && <span style={{ fontSize: 11.5, fontWeight: 700, color: "#0b0f19", background: tagColor(n.tag), borderRadius: 999, padding: "2px 9px" }}>{n.tag}</span>}
                <div style={{ flex: 1 }} />
                <button type="button" className="st-btn st-btn-ghost" onClick={() => onRemoveNote(n.gameId)}>Delete</button>
              </div>
              {n.note && <div style={{ fontSize: 14, color: T.dim, marginTop: 6, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{n.note}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
