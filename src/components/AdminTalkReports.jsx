// src/components/AdminTalkReports.jsx
//
// Admin → Talk Reports: posts/replies people reported anywhere in Talk —
// the boards (/talk) and player pages' Talk tab (utils/talk.js). Each report
// carries the reported doc's path. Posts go up live; this is the
// cleanup queue. One card per reported post (several reports group
// together). Remove deletes the post (and a post's replies); Keep closes the
// reports and leaves it up.
import { useEffect, useState } from "react";
import { collection, getDocs, query, where, doc, deleteDoc, updateDoc, getDoc } from "firebase/firestore";
import { Link } from "react-router-dom";
import { db } from "../firebase";

const BLUE = "#0055a5";
const toMs = (ts) => (ts?.toDate ? ts.toDate().getTime() : 0);

export default function AdminTalkReports() {
  const [groups, setGroups] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  const load = async () => {
    setErr("");
    try {
      const snap = await getDocs(query(collection(db, "talkReports"), where("status", "==", "open")));
      const by = new Map();
      snap.docs.forEach((d) => {
        const r = { id: d.id, ...d.data() };
        const key = r.path || `${r.playerId}/${r.postId}/${r.replyId || ""}`;
        if (!by.has(key)) by.set(key, { key, first: r, reports: [] });
        by.get(key).reports.push(r);
      });
      const list = [...by.values()].map((g) => ({ ...g, last: Math.max(...g.reports.map((r) => toMs(r.createdAt))) }));
      list.sort((a, b) => b.reports.length - a.reports.length || b.last - a.last);
      setGroups(list);
    } catch (e) {
      console.error("Talk reports load error:", e);
      setErr(e.message || "Couldn't load reports.");
      setGroups([]);
    }
  };
  useEffect(() => { load(); }, []);

  const close = (g, status) => Promise.all(g.reports.map((r) => updateDoc(doc(db, "talkReports", r.id), { status, closedAt: new Date() })));

  const remove = async (g) => {
    const f = g.first;
    // Older reports (before boards) carried ids instead of a path.
    const path = f.path || (f.replyId ? `players/${f.playerId}/talk/${f.postId}/replies/${f.replyId}` : `players/${f.playerId}/talk/${f.postId}`);
    const isReply = path.includes("/replies/");
    if (!window.confirm(isReply ? "Delete this reply?" : "Delete this post and its replies?")) return;
    setBusy(g.key);
    try {
      const postRef = doc(db, isReply ? path.split("/replies/")[0] : path);
      if (isReply) {
        await deleteDoc(doc(db, path));
        const p = await getDoc(postRef);
        if (p.exists() && (p.data().replyCount || 0) > 0) {
          await updateDoc(postRef, { replyCount: p.data().replyCount - 1 }).catch(() => {});
        }
      } else {
        const rs = await getDocs(collection(postRef, "replies"));
        await Promise.all(rs.docs.map((d) => deleteDoc(d.ref)));
        await deleteDoc(postRef);
      }
      await close(g, "removed");
      setGroups((l) => l.filter((x) => x.key !== g.key));
    } catch (e) { alert("Couldn't remove: " + (e.message || e)); } finally { setBusy(""); }
  };

  const keep = async (g) => {
    setBusy(g.key);
    try { await close(g, "kept"); setGroups((l) => l.filter((x) => x.key !== g.key)); }
    catch (e) { alert("Couldn't update: " + (e.message || e)); } finally { setBusy(""); }
  };

  if (groups === null) return <div style={{ color: "#64748b", fontWeight: 700 }}>Loading reports…</div>;
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{ fontWeight: 900, color: BLUE, fontSize: 18, textTransform: "uppercase", letterSpacing: "0.05em" }}>
          Talk Reports <span style={{ color: "#94a3b8", fontSize: 14 }}>({groups.length} open)</span>
        </div>
        <button type="button" onClick={load} style={{ border: `2px solid ${BLUE}`, background: "#fff", color: BLUE, borderRadius: 8, padding: "6px 14px", fontWeight: 900, cursor: "pointer" }}>Refresh</button>
      </div>
      {err && <div style={{ color: "#c0392b", fontWeight: 700, marginBottom: 10 }}>{err}</div>}
      {groups.length === 0 ? (
        <div style={{ color: "#94a3b8", fontStyle: "italic" }}>Nothing reported. 🎉</div>
      ) : groups.map((g) => {
        const f = g.first;
        return (
          <div key={g.key} style={{ border: "2px solid #e2e8f0", borderRadius: 12, padding: 14, marginBottom: 10, background: "#fff" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12, fontWeight: 800, color: "#64748b" }}>
              <span style={{ background: "#fee2e2", color: "#b91c1c", borderRadius: 999, padding: "2px 9px" }}>{g.reports.length} report{g.reports.length === 1 ? "" : "s"}</span>
              <span>{f.isReply || f.replyId ? "Reply" : "Post"} in</span>
              {f.boardLink ? <Link to={f.boardLink} target="_blank" style={{ color: BLUE }}>{f.boardName || f.boardLink}</Link>
                : f.playerSlug ? <Link to={`/player/${f.playerSlug}`} target="_blank" style={{ color: BLUE }}>{f.playerName || f.playerId}</Link> : <span>{f.boardName || f.playerName || "?"}</span>}
              <span>· by <b style={{ color: "#1e293b" }}>{f.authorName || "?"}</b></span>
            </div>
            <div style={{ fontSize: 15, color: "#1e293b", margin: "8px 0", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{f.text}</div>
            <div style={{ fontSize: 12, color: "#64748b", marginBottom: 10 }}>
              {g.reports.map((r) => (
                <div key={r.id}>⚑ {r.reporterName || "?"}{r.reason ? `: “${r.reason}”` : ""}</div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" disabled={busy === g.key} onClick={() => remove(g)}
                style={{ background: "#c0392b", color: "#fff", border: "none", borderRadius: 8, padding: "7px 16px", fontWeight: 900, cursor: "pointer" }}>Remove</button>
              <button type="button" disabled={busy === g.key} onClick={() => keep(g)}
                style={{ background: "#fff", color: BLUE, border: `2px solid ${BLUE}`, borderRadius: 8, padding: "6px 16px", fontWeight: 900, cursor: "pointer" }}>Keep</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
