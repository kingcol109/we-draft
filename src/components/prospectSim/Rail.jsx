// src/components/prospectSim/Rail.jsx — the Desk (the media), his Profile
// (Profile.jsx — his We-Draft.com draft profile) and, when it's on, the
// Phone (texts with replies). Desktop: a rail that's
// always open on the right. Phone: the same thing in a bottom sheet, opened
// from the sticky game bar. New texts pop a notification and badge the Phone.
import { useEffect } from "react";
import { ANALYSTS } from "../../utils/draftSim/analysts";
import { PERSONAS } from "../../utils/prospectSim/desk";
import { Verified } from "../draftSim/SimFeed";
import { ProfileTab } from "./Profile";
import { GOLD, LINE, MUTED, SOFT, BODY, BEBAS, PANEL_BG, Avatar, BAD, Sheet } from "./ui";

export const unreadOf = (game) => (game.phone?.messages || []).filter((m) => !m.read).length;

function Tabs({ game, tab, setTab }) {
  const unread = unreadOf(game);
  const tabs = [["desk", "THE DESK"], ["profile", "PROFILE"], ...(game.phoneOn ? [["phone", "PHONE"]] : [])];
  return (
    <div style={{ display: "flex", borderBottom: `1px solid ${LINE}`, flexShrink: 0 }}>
      {tabs.map(([k, l]) => (
        <button key={k} onClick={() => setTab(k)} style={{
          flex: 1, minHeight: 48, padding: "10px", border: "none", cursor: "pointer", background: tab === k ? "rgba(246,162,29,.08)" : "transparent",
          borderBottom: `2px solid ${tab === k ? GOLD : "transparent"}`, color: tab === k ? "#fff" : MUTED, fontFamily: BEBAS, fontSize: 18, letterSpacing: "0.06em",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
        }}>
          {l}
          {k === "phone" && unread > 0 && <span style={{ background: BAD, color: "#fff", borderRadius: 99, fontFamily: BODY, fontSize: 10, fontWeight: 900, padding: "2px 6px" }}>{unread}</span>}
        </button>
      ))}
    </div>
  );
}
function Body({ game, tab, onAnswer, onOpenMock, school, board }) {
  if (tab === "profile") return <ProfileTab game={game} school={school} board={board} />;
  return tab === "phone" && game.phoneOn ? <Phone game={game} onAnswer={onAnswer} /> : <Desk game={game} onOpenMock={onOpenMock} />;
}
// Looking at the phone marks its texts read.
function useReadOnOpen(game, tab, onReadAll) {
  const unread = unreadOf(game);
  useEffect(() => { if (tab === "phone" && unread) onReadAll(); }, [tab, unread]); // eslint-disable-line react-hooks/exhaustive-deps
}

// Desktop: always open, filling its column (the page's frame gives it a
// height; it scrolls inside).
// New texts don't pop up (user, 2026-12-19) — only the Phone tab's badge changes.
export function Rail({ game, tab, setTab, onAnswer, onReadAll, onOpenMock, school, board }) {
  useReadOnOpen(game, tab, onReadAll);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0, minHeight: 0, height: "100%", width: "100%" }}>
      <div style={{ background: PANEL_BG, border: `1px solid ${LINE}`, borderRadius: 18, overflow: "hidden", boxShadow: "0 10px 30px rgba(0,0,0,.25)", flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        <Tabs game={game} tab={tab} setTab={setTab} />
        <div className="ps-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 14 }}>
          <Body game={game} tab={tab} onAnswer={onAnswer} onOpenMock={onOpenMock} school={school} board={board} />
        </div>
      </div>
    </div>
  );
}

// Phone: a bottom sheet.
export function RailSheet({ game, tab, setTab, onAnswer, onReadAll, onClose, onOpenMock, school, board }) {
  useReadOnOpen(game, tab, onReadAll);
  return (
    <Sheet onClose={onClose}>
      <Tabs game={game} tab={tab} setTab={setTab} />
      <div className="ps-scroll" style={{ overflowY: "auto", padding: "12px 14px 18px", flex: 1, minHeight: 220, overscrollBehavior: "contain" }}>
        <Body game={game} tab={tab} onAnswer={onAnswer} onOpenMock={onOpenMock} school={school} board={board} />
      </div>
    </Sheet>
  );
}

// A desk post's speaker: Draft Sim's personality (its live name, handle and
// profile picture — Admin → Mock Draft → Personalities), else the post's own.
function speaker(d) {
  // News comes from We-Draft.com.
  const a = ANALYSTS.find((x) => x.id === (d.kind === "news" ? "wedraft" : d.pid));
  const base = PERSONAS[d.pid] || PERSONAS.wedraft;
  return a ? { name: a.name, handle: a.handle, verified: a.verified, color: a.color, initials: a.initials || base.initials, avatar: a.avatar || base.avatar } : { ...base, name: d.who || base.name };
}
function Desk({ game, onOpenMock }) {
  if (!game.desk.length) return <div style={{ color: MUTED, fontSize: 13, fontWeight: 700 }}>The draft media is watching. Have a good week and they'll talk.</div>;
  return game.desk.map((d, i) => {
    const sp = speaker(d);
    return (
      <div key={`${d.wi}-${i}-${d.text.slice(0, 12)}`} className={i === 0 ? "ps-pop" : ""} style={{ display: "flex", gap: 10, padding: "11px 0", borderTop: i ? `1px solid ${LINE}` : "none" }}>
        <Avatar initials={sp.initials} color={sp.color} src={sp.avatar} size={36} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", gap: 5, alignItems: "baseline", flexWrap: "wrap" }}>
            <span style={{ color: "#fff", fontWeight: 900, fontSize: 13 }}>{sp.name}</span>
            {sp.verified && <span style={{ alignSelf: "center", display: "inline-flex" }}><Verified /></span>}
            {sp.handle && <span style={{ color: MUTED, fontSize: 11, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 150 }}>{sp.handle}</span>}
          </div>
          <div style={{ color: SOFT, fontWeight: 600, fontSize: 14, marginTop: 3, lineHeight: 1.4, overflowWrap: "anywhere" }}>{d.text}</div>
          {d.mock && onOpenMock && (
            <button onClick={() => onOpenMock(d.mock)} style={{ marginTop: 8, minHeight: 40, padding: "0 14px", borderRadius: 999, border: `1px solid ${GOLD}`, background: "rgba(246,162,29,.1)", color: GOLD, fontFamily: BEBAS, fontSize: 16, letterSpacing: "0.05em", cursor: "pointer" }}>VIEW THE MOCK →</button>
          )}
        </div>
      </div>
    );
  });
}

function Phone({ game, onAnswer }) {
  const msgs = game.phone.messages;
  if (!msgs.length) return <div style={{ color: MUTED, fontSize: 13, fontWeight: 700 }}>No messages yet.</div>;
  return msgs.map((m) => <Thread key={m.key} m={m} onAnswer={onAnswer} live={m.wi === game.wi} />);
}
const bubble = (mine) => ({
  background: mine ? "#2f6fd1" : "#1a2540", borderRadius: mine ? "16px 4px 16px 16px" : "4px 16px 16px 16px", padding: "9px 12px", marginTop: 6,
  fontSize: 14, fontWeight: mine ? 700 : 600, color: mine ? "#fff" : "#e6ecf6", lineHeight: 1.4, overflowWrap: "anywhere", ...(mine ? { marginLeft: 28 } : { marginRight: 12 }),
});
function Thread({ m, onAnswer, live }) {
  const answered = m.choices && m.answered != null && m.answered >= 0 ? m.choices[m.answered] : null;
  return (
    <div style={{ display: "flex", gap: 10, padding: "12px 0", borderBottom: `1px solid ${LINE}` }}>
      <Avatar initials={m.initials} color={m.color} size={36} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <span style={{ fontWeight: 900, fontSize: 14 }}>{m.from}</span>
          <span style={{ color: MUTED, fontSize: 11, fontWeight: 700, flexShrink: 0 }}>Week {m.wi + 1}</span>
        </div>
        <div style={bubble(false)}>{m.text}</div>
        {answered && (
          <>
            <div style={bubble(true)}>{answered.label}</div>
            {answered.reply && <div style={bubble(false)}>{answered.reply}{m.won === false ? <span style={{ color: BAD }}> (that backfired)</span> : null}</div>}
          </>
        )}
        {m.choices && m.answered === -1 && <div style={{ color: MUTED, fontSize: 11, fontWeight: 800, marginTop: 6 }}>Left on read</div>}
        {m.choices && m.answered == null && live && (
          <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
            {m.choices.map((c, i) => (
              <button key={c.label} className="ps-choice" onClick={() => onAnswer(m.key, i)} style={{ textAlign: "left", minHeight: 44, border: `1px solid ${GOLD}66`, background: "#0b1426", color: "#fff", borderRadius: 14, padding: "10px 12px", cursor: "pointer", fontFamily: BODY, fontSize: 14, fontWeight: 800 }}>{c.label}</button>
            ))}
            <div style={{ color: MUTED, fontSize: 10, fontWeight: 800, letterSpacing: "0.06em" }}>REPLY BEFORE THE WEEK ENDS</div>
          </div>
        )}
      </div>
    </div>
  );
}
