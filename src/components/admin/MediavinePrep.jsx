// src/components/admin/MediavinePrep.jsx
//
// Mediavine prep (user, 2026-12-25): Admin → Videos → a video → "Mediavine
// prep". Mediavine has no upload API, so a video goes up by hand through its
// "Create Video" form. This panel gets everything that form asks for:
//   1. Download — the Film Helper on this PC (scripts/film-fetch/server.mjs,
//      POST /mvprep) pulls the YouTube video as a 1080p H.264 MP4 plus its
//      thumbnail into Downloads\Mediavine\{name}\, with an upload-info.txt.
//   2. Copy — title, description, permalink (the tagged player's page) and
//      keywords, each one click to copy.
//   3. Paste back — the embed code Mediavine gives after the upload; saved
//      as the video's MediavineId, which the player page plays
//      (components/player/PlayerVideoPlayer.jsx).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { HELPER, HELPER_START, helperStatus, ACTIVE, jobLine } from "../../utils/film/tvCopy";
import { rebuildClassVideos } from "../../utils/video/classVideosData";
import { mediavineIdFrom } from "../../utils/mediavineVideo";
import { downloadBlob } from "../../utils/video/canvasMp4";

// The YouTube video's id, from any of its link shapes.
const youTubeId = (url) => (/(?:youtu\.be\/|v=|shorts\/|embed\/)([A-Za-z0-9_-]{11})/.exec(String(url || "")) || [])[1] || "";
// Its thumbnail as a file: YouTube's full-size one (1280×720), else the
// smaller one, else the video's own saved thumbnail — straight from the
// browser (i.ytimg.com allows it), no Film Helper needed.
async function thumbBlob(video) {
  const id = youTubeId(video.Video);
  const urls = [id && `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, id && `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, video.GenThumb].filter(Boolean);
  for (const u of urls) {
    try {
      const r = await fetch(u);
      if (r.ok) {
        const b = await r.blob();
        if (b.size > 2000) return b;
      }
    } catch { /* next */ }
  }
  return null;
}

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const SITE = "https://we-draft.com";

const slugify = (s) => String(s || "").toLowerCase().replace(/['’`.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

async function post(p, body) {
  const r = await fetch(`${HELPER}${p}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Film Helper: ${r.status}`);
  return j;
}
const listJobs = () => fetch(`${HELPER}/jobs`).then((r) => r.json()).then((j) => j.jobs || []);

export function CopyRow({ label, value, multiline, note }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(value || "").then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); });
  };
  const box = { flex: 1, minWidth: 0, background: "#fff", border: "1px solid #ddd", borderRadius: "6px", padding: "6px 8px", fontSize: "12px", fontWeight: 600, color: "#222", whiteSpace: multiline ? "pre-wrap" : "nowrap", overflow: multiline ? "auto" : "hidden", textOverflow: "ellipsis", maxHeight: multiline ? "120px" : undefined };
  return (
    <div style={{ marginBottom: "8px" }}>
      <div style={{ fontSize: "10px", fontWeight: 900, color: "#666", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "3px" }}>{label}</div>
      <div style={{ display: "flex", gap: "6px", alignItems: "flex-start" }}>
        <div style={box} title={multiline ? undefined : value}>{value || <span style={{ color: "#aaa" }}>—</span>}</div>
        <button type="button" onClick={copy} disabled={!value}
          style={{ flexShrink: 0, border: "none", borderRadius: "6px", padding: "6px 10px", background: copied ? "#1a7f37" : BLUE, color: "#fff", fontWeight: 900, fontSize: "11px", cursor: value ? "pointer" : "default", opacity: value ? 1 : 0.4 }}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {note && <div style={{ fontSize: "11px", color: "#999", marginTop: "3px" }}>{note}</div>}
    </div>
  );
}

/**
 * video: the saved videos doc ({ id, Video, GenTitle, items, MediavineId, ... }).
 * playersById: Map of player docs. onSaved(mediavineId): the doc was updated.
 */
export default function MediavinePrep({ video, playersById, onSaved }) {
  const players = useMemo(() => (video.items || [])
    .filter((it) => it.type !== "recruit" && it.playerId)
    .map((it) => playersById.get(it.playerId))
    .filter(Boolean), [video.items, playersById]);
  const main = players[0] || null;
  const mainName = main ? `${main.First || ""} ${main.Last || ""}`.trim() : "";

  const [status, setStatus] = useState(undefined); // undefined = checking, null = not running
  const [job, setJob] = useState(null);
  const [error, setError] = useState("");
  const [embed, setEmbed] = useState(video.MediavineId || "");
  const [saveMsg, setSaveMsg] = useState("");
  const [saving, setSaving] = useState(false);

  const title = (video.GenTitle || "").trim() || job?.youtube?.title || (mainName ? `${mainName} Draft Breakdown` : "");
  const folderName = slugify(title || mainName || video.id) || video.id;
  const permalink = main?.Slug ? `${SITE}/player/${main.Slug}` : "";
  const draftYear = main?.Eligible && /^\d{4}$/.test(String(main.Eligible)) ? String(main.Eligible) : "";
  const keywords = useMemo(() => {
    const k = [];
    players.forEach((p) => {
      const n = `${p.First || ""} ${p.Last || ""}`.trim();
      if (n) k.push(n, `${n} scouting report`);
      if (p.School) k.push(p.School);
      if (p.Position) k.push(`${p.Position} prospect`);
    });
    if (draftYear) k.push(`${draftYear} NFL Draft`, `${draftYear} NFL mock draft`);
    k.push("NFL Draft", "draft breakdown", "We-Draft.com");
    return [...new Set(k)].join(", ");
  }, [players, draftYear]);
  const fallbackDescription = mainName
    ? `${mainName}${main?.School ? ` (${main.School}${main.Position ? ` ${main.Position}` : ""})` : ""} NFL Draft breakdown from We-Draft.com${draftYear ? ` — ${draftYear} NFL Draft` : ""}. Grade him yourself, build your board and run the Draft Sim at we-draft.com.`
    : "";
  const description = (job?.youtube?.description || "").trim() || fallbackDescription;

  // Helper status, and a job for this folder that's already running or done (page reloaded).
  const check = useCallback(async () => {
    const s = await helperStatus();
    setStatus(s);
    if (!s) return;
    const all = await listJobs().catch(() => []);
    const mine = all.filter((j) => j.kind === "mediavine" && j.file === `${folderName}.mp4`).pop();
    if (mine) setJob(mine);
  }, [folderName]);
  useEffect(() => { check(); }, [check]);

  // Poll while downloading.
  const timer = useRef(null);
  useEffect(() => {
    clearInterval(timer.current);
    if (!job || !ACTIVE.has(job.state)) return undefined;
    timer.current = setInterval(async () => {
      const all = await listJobs().catch(() => null);
      const j = all?.find((x) => x.id === job.id);
      if (j) setJob(j);
    }, 1500);
    return () => clearInterval(timer.current);
  }, [job]);

  const start = async () => {
    setError("");
    try {
      const r = await post("/mvprep", { url: video.Video, name: folderName, fields: { title, description: fallbackDescription, permalink, keywords } });
      setJob(r.job);
    } catch (e) { setError(e.message); }
  };
  const reveal = () => post("/reveal", { id: job.id }).catch((e) => setError(e.message));
  const [thumbMsg, setThumbMsg] = useState("");
  const saveThumb = async () => {
    setThumbMsg("Getting it…");
    const b = await thumbBlob(video);
    if (!b) { setThumbMsg("Couldn't get the thumbnail."); return; }
    downloadBlob(b, `${folderName}-thumbnail.jpg`);
    setThumbMsg(`Saved ${folderName}-thumbnail.jpg to Downloads`);
  };

  const parsedId = mediavineIdFrom(embed);
  const saveId = async () => {
    if (embed.trim() && !parsedId) { setSaveMsg("That doesn't look like a Mediavine embed code or id."); return; }
    setSaving(true); setSaveMsg("");
    try {
      await updateDoc(doc(db, "videos", video.id), { MediavineId: parsedId, updatedAt: serverTimestamp() });
      rebuildClassVideos().catch((e) => console.error("class videos rebuild:", e));
      onSaved(parsedId);
      setSaveMsg(parsedId ? "Saved — this video now plays through Mediavine." : "Cleared.");
    } catch (e) {
      console.error("Mediavine id save error:", e);
      setSaveMsg("Failed to save — check console.");
    } finally { setSaving(false); }
  };

  const step = (n, label) => (
    <div style={{ display: "flex", alignItems: "center", gap: "8px", margin: "14px 0 8px" }}>
      <span style={{ width: "20px", height: "20px", borderRadius: "50%", background: GOLD, color: "#fff", fontSize: "11px", fontWeight: 900, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{n}</span>
      <span style={{ fontSize: "12px", fontWeight: 900, color: "#222", textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</span>
    </div>
  );
  const btn = (bg) => ({ border: "none", borderRadius: "6px", padding: "8px 14px", background: bg, color: "#fff", fontWeight: 900, fontSize: "12px", cursor: "pointer" });
  const done = job?.state === "done";

  return (
    <div style={{ border: `2px solid ${BLUE}`, borderRadius: "8px", background: "#f5f8fc", padding: "4px 12px 12px", marginTop: "8px" }}>
      {step(1, "Download the files")}
      {(video.Video || video.GenThumb) && (
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap", marginBottom: "8px" }}>
          <button type="button" onClick={saveThumb} style={btn("#333")}>⬇ Thumbnail</button>
          <span style={{ fontSize: "11px", color: thumbMsg.startsWith("Couldn't") ? "#b42318" : "#666", fontWeight: 700 }}>{thumbMsg || "The YouTube thumbnail, full size — works without the Film Helper."}</span>
        </div>
      )}
      {!video.Video ? (
        <div style={{ fontSize: "12px", color: "#b42318", fontWeight: 700 }}>This video has no YouTube link saved.</div>
      ) : status === undefined ? (
        <div style={{ fontSize: "12px", color: "#666" }}>Looking for the Film Helper…</div>
      ) : status === null ? (
        <div style={{ fontSize: "12px", color: "#444", lineHeight: 1.5 }}>
          The Film Helper isn't running on this PC. Start it by double-clicking <code>{HELPER_START}</code>, then{" "}
          <button type="button" onClick={check} style={{ ...btn(BLUE), padding: "3px 8px", fontSize: "11px" }}>Check again</button>
        </div>
      ) : (
        <div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            {(!job || job.state === "error" || job.state === "cancelled") && (
              <button type="button" onClick={start} style={btn(BLUE)}>⬇ Download for Mediavine</button>
            )}
            {job && ACTIVE.has(job.state) && <span style={{ fontSize: "12px", fontWeight: 800, color: BLUE }}>Downloading… {jobLine(job)}</span>}
            {done && (
              <>
                <span style={{ fontSize: "12px", fontWeight: 800, color: "#1a7f37" }}>✓ Ready{job.bytes ? ` · ${(job.bytes / 1e6).toFixed(0)} MB` : ""}</span>
                <button type="button" onClick={reveal} style={btn("#333")}>Open folder</button>
              </>
            )}
          </div>
          {job?.state === "error" && <div style={{ fontSize: "12px", color: "#b42318", fontWeight: 700, marginTop: "6px" }}>{jobLine(job)}</div>}
          <div style={{ fontSize: "11px", color: "#999", marginTop: "6px" }}>
            Saves video.mp4 (1080p), thumbnail.jpg and upload-info.txt to Downloads\Mediavine\{folderName}
          </div>
        </div>
      )}
      {error && <div style={{ fontSize: "12px", color: "#b42318", fontWeight: 700, marginTop: "6px" }}>{error}</div>}

      {step(2, "Fill in Mediavine's Create Video form")}
      <div style={{ fontSize: "11px", color: "#666", marginBottom: "8px" }}>
        In Mediavine: Videos → Create Video. Drag in video.mp4 and thumbnail.jpg, then copy these across.
      </div>
      <CopyRow label="Title" value={title} />
      <CopyRow label="Description" value={description} multiline
        note={job?.youtube?.description ? "From the YouTube upload." : "Download first to use the YouTube description instead."} />
      <CopyRow label="Permalink" value={permalink}
        note={players.length > 1 ? `Several players are tagged — this is ${mainName}'s page (the first tag).` : !main ? "Tag a player on this video to get a permalink." : ""} />
      <CopyRow label="Keywords" value={keywords} />
      <CopyRow label="Up Next order" value="Standard" />

      {step(3, "Paste the embed code back here")}
      <div style={{ fontSize: "11px", color: "#666", marginBottom: "6px" }}>
        Once Mediavine has processed the upload, copy its embed code from the video's page and paste it below.
      </div>
      <textarea value={embed} onChange={(e) => { setEmbed(e.target.value); setSaveMsg(""); }} rows={2}
        placeholder={'<div class="mv-video-target mv-video-id-…" data-video-id="…"></div>'}
        style={{ width: "100%", boxSizing: "border-box", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 10px", fontSize: "12px", fontFamily: "monospace", resize: "vertical" }} />
      <div style={{ display: "flex", gap: "8px", alignItems: "center", marginTop: "6px", flexWrap: "wrap" }}>
        <button type="button" onClick={saveId} disabled={saving} style={btn(GOLD)}>{saving ? "Saving…" : "Save to video"}</button>
        {embed.trim() && <span style={{ fontSize: "11px", color: parsedId ? "#1a7f37" : "#b42318", fontWeight: 800 }}>{parsedId ? `id: ${parsedId}` : "no id found"}</span>}
        {saveMsg && <span style={{ fontSize: "11px", color: "#444", fontWeight: 700 }}>{saveMsg}</span>}
      </div>
      {(video.MediavineId || parsedId) && main?.Slug && (
        <a href={`${SITE}/player/${main.Slug}?video=test`} target="_blank" rel="noopener noreferrer"
          style={{ display: "inline-block", marginTop: "8px", fontSize: "12px", fontWeight: 900, color: BLUE }}>
          Check it on {mainName}'s page (test link) ↗
        </a>
      )}
    </div>
  );
}
