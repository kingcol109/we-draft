// Profile hub → Messages: replies from We-Draft to the user's player
// requests and issue reports (utils/userMessages.js). Opening the tab marks
// everything shown as read, which clears the tab and Navbar badges.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { deleteDoc, doc } from "firebase/firestore";
import { db } from "../../firebase";
import LoadingSpinner from "../LoadingSpinner";
import { fetchUserMessages, markMessagesRead, messageTimeMs } from "../../utils/userMessages";
import verifiedBadge from "../../assets/verified.png";
import BoardIcon from "../talk/BoardIcon";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";

export default function MessagesTab({ uid, isMobile, onSeen }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    fetchUserMessages(uid)
      .then((list) => {
        if (!live) return;
        setRows(list);
        const unread = list.filter((m) => m.read === false).map((m) => m.id);
        if (unread.length) markMessagesRead(unread).then(() => onSeen && onSeen()).catch((e) => console.error("Mark messages read error:", e));
        else if (onSeen) onSeen();
      })
      .catch((e) => { console.error("Messages fetch error:", e); if (live) { setRows([]); setError("Couldn't load your messages — try again."); } });
    return () => { live = false; };
  }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = async (id) => {
    if (!window.confirm("Delete this message?")) return;
    try {
      await deleteDoc(doc(db, "userMessages", id));
      setRows((prev) => prev.filter((m) => m.id !== id));
    } catch (e) { console.error("Delete message error:", e); alert("Couldn't delete — try again."); }
  };

  const card = { background: "#fff", borderRadius: 14, border: "1px solid #e6ebf2", boxShadow: "0 4px 16px rgba(15,27,45,.08)" };
  if (rows === null) return <LoadingSpinner size={32} minHeight="30vh" />;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 720 }}>
      {error && <div style={{ ...card, padding: 14, color: "#a52a1e", fontWeight: 700, fontSize: 13 }}>{error}</div>}
      {!error && rows.length === 0 && (
        <div style={{ ...card, padding: isMobile ? 18 : 26, textAlign: "center", color: "#8a96a8", fontWeight: 700, fontSize: 13, fontFamily: "Arial, sans-serif" }}>
          No messages yet. Replies to your Talk posts show up here, and so do our answers when you request a player or report an issue (Settings tab).
        </div>
      )}
      {rows.map((m) => {
        const ms = messageTimeMs(m.createdAt);
        if (m.kind === "verified") return <VerifiedCard key={m.id} m={m} ms={ms} isMobile={isMobile} card={card} onDelete={() => remove(m.id)} />;
        if (m.kind === "talkReply") return <TalkReplyCard key={m.id} m={m} ms={ms} isMobile={isMobile} card={card} onDelete={() => remove(m.id)} />;
        const declined = m.outcome === "declined";
        // kind "announcement": a site update sent to a group of users
        // (e.g. scripts/sendWePickMovedNotice.js), with an optional link.
        const announce = m.kind === "announcement";
        const accent = announce ? BLUE : declined ? "#8a96a8" : "#2e7d32";
        return (
          <div key={m.id} style={{ ...card, padding: isMobile ? 14 : 18, borderLeft: `4px solid ${accent}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "#fff", background: accent, borderRadius: 999, padding: "3px 8px" }}>
                {announce ? "Update" : declined ? "Closed" : "Resolved"}
              </span>
              <span style={{ fontSize: 14, fontWeight: 900, color: BLUE, flex: 1, minWidth: 0 }}>{m.subject || "Message from We-Draft"}</span>
              {ms > 0 && <span style={{ fontSize: 11, fontWeight: 700, color: "#8a96a8", fontFamily: "Arial, sans-serif" }}>{new Date(ms).toLocaleDateString()}</span>}
            </div>
            {m.original && (
              <div style={{ marginTop: 10, padding: "8px 10px", background: "#f5f7fa", borderRadius: 8, fontSize: 12, color: "#66758a", fontFamily: "Arial, sans-serif", whiteSpace: "pre-wrap" }}>
                <b>You wrote:</b> {m.original}
              </div>
            )}
            <div style={{ marginTop: 10, fontSize: 14, color: "#1f2a3a", fontFamily: "Arial, sans-serif", lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{m.message}</div>
            {m.link && typeof m.link === "string" && m.link.startsWith("/") && (
              <Link to={m.link} style={{ display: "inline-block", marginTop: 12, padding: "8px 14px", borderRadius: 999, background: BLUE, color: "#fff", fontSize: 12, fontWeight: 900, letterSpacing: "0.04em", textDecoration: "none" }}>
                {m.linkLabel || "Open"} →
              </Link>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
              <span style={{ fontSize: 11, fontWeight: 900, color: "#8a96a8", letterSpacing: "0.04em" }}>— We-Draft</span>
              <button onClick={() => remove(m.id)} style={{ background: "none", border: "none", color: "#8a96a8", fontSize: 11, fontWeight: 800, cursor: "pointer", textTransform: "uppercase", letterSpacing: "0.04em" }}>Delete</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// kind "talkReply" (utils/talk.js talkReplyMessage): someone replied to the
// user's Talk post — their post quoted, the reply, and a link to the thread.
function TalkReplyCard({ m, ms, isMobile, card, onDelete }) {
  const ORANGE = "#b45309";
  return (
    <div style={{ ...card, padding: isMobile ? 14 : 18, borderLeft: `4px solid ${ORANGE}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "#fff", background: ORANGE, borderRadius: 999, padding: "3px 9px 3px 7px" }}>
          <BoardIcon name="comment" size={11} strokeWidth={2.6} /> Talk
        </span>
        <span style={{ fontSize: 14, fontWeight: 900, color: BLUE, flex: 1, minWidth: 0 }}>{m.subject || "New reply to your post"}</span>
        {ms > 0 && <span style={{ fontSize: 11, fontWeight: 700, color: "#8a96a8", fontFamily: "Arial, sans-serif" }}>{new Date(ms).toLocaleDateString()}</span>}
      </div>
      {m.original && (
        <div style={{ marginTop: 10, padding: "8px 10px", background: "#f5f7fa", borderRadius: 8, fontSize: 12, color: "#66758a", fontFamily: "Arial, sans-serif", whiteSpace: "pre-wrap" }}>
          <b>Your post:</b> {m.original}
        </div>
      )}
      <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "flex-start" }}>
        <span style={{ fontSize: 12, fontWeight: 900, color: ORANGE, flexShrink: 0, paddingTop: 2 }}>{m.fromName || "Someone"}:</span>
        <span style={{ fontSize: 14, color: "#1f2a3a", fontFamily: "Arial, sans-serif", lineHeight: 1.45, whiteSpace: "pre-wrap", minWidth: 0 }}>{m.message}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
        {m.link && typeof m.link === "string" && m.link.startsWith("/") ? (
          <Link to={m.link} style={{ display: "inline-block", padding: "8px 14px", borderRadius: 999, background: ORANGE, color: "#fff", fontSize: 12, fontWeight: 900, letterSpacing: "0.04em", textDecoration: "none" }}>
            {m.linkLabel || "View thread"} →
          </Link>
        ) : <span />}
        <button onClick={onDelete} style={{ background: "none", border: "none", color: "#8a96a8", fontSize: 11, fontWeight: 800, cursor: "pointer", textTransform: "uppercase", letterSpacing: "0.04em" }}>Delete</button>
      </div>
    </div>
  );
}

// kind "verified" (utils/userMessages.js sendVerifiedMessage): the welcome
// to verification — a blue band with the badge, like an acceptance letter,
// then the message and a button to the socials in Settings.
function VerifiedCard({ m, ms, isMobile, card, onDelete }) {
  return (
    <div style={{ ...card, overflow: "hidden", border: `1px solid ${GOLD}55` }}>
      <div style={{
        position: "relative", padding: isMobile ? "18px 16px" : "22px 24px", display: "flex", alignItems: "center", gap: isMobile ? 12 : 16,
        background: `radial-gradient(120% 140% at 0% 0%, #1a6fc4 0%, ${BLUE} 45%, #003a73 100%)`, borderBottom: `3px solid ${GOLD}`,
      }}>
        <div style={{ flexShrink: 0, width: isMobile ? 48 : 58, height: isMobile ? 48 : 58, borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 0 0 3px ${GOLD}, 0 6px 18px rgba(0,0,0,.25)` }}>
          <img src={verifiedBadge} alt="Verified" style={{ width: "62%", height: "62%" }} />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.16em", textTransform: "uppercase", color: GOLD }}>Congratulations</div>
          <div style={{ fontSize: isMobile ? 20 : 24, fontWeight: 900, color: "#fff", lineHeight: 1.1, marginTop: 2 }}>You&apos;re Verified</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "rgba(255,255,255,.75)", marginTop: 3, fontFamily: "Arial, sans-serif" }}>
            We-Draft.com{isMobile && ms > 0 ? ` · ${new Date(ms).toLocaleDateString()}` : ""}
          </div>
        </div>
        {!isMobile && ms > 0 && <span style={{ alignSelf: "flex-start", fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,.7)", fontFamily: "Arial, sans-serif" }}>{new Date(ms).toLocaleDateString()}</span>}
      </div>
      <div style={{ padding: isMobile ? 14 : "18px 24px" }}>
        <div style={{ fontSize: 14, color: "#1f2a3a", fontFamily: "Arial, sans-serif", lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{m.message}</div>
        {m.link && typeof m.link === "string" && m.link.startsWith("/") && (
          <Link to={m.link} style={{ display: "inline-block", marginTop: 14, padding: "9px 16px", borderRadius: 999, background: GOLD, color: "#1d2733", fontSize: 12, fontWeight: 900, letterSpacing: "0.04em", textDecoration: "none" }}>
            {m.linkLabel || "Open"} →
          </Link>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
          <span style={{ fontSize: 11, fontWeight: 900, color: "#8a96a8", letterSpacing: "0.04em" }}>— We-Draft</span>
          <button onClick={onDelete} style={{ background: "none", border: "none", color: "#8a96a8", fontSize: 11, fontWeight: 800, cursor: "pointer", textTransform: "uppercase", letterSpacing: "0.04em" }}>Delete</button>
        </div>
      </div>
    </div>
  );
}
