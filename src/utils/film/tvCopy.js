// src/utils/film/tvCopy.js
//
// TV copies (user, 2026-12-05): a game's TV broadcast, both sides of the ball,
// downloaded from a pasted link by the Film Helper on this computer
// (scripts/film-fetch/server.mjs, 127.0.0.1:47822) into "<film root>\TV {season}".
// The page only sends the link + the file's name and watches the job.
export const HELPER = "http://127.0.0.1:47822";
export const HELPER_START = "scripts\\film-fetch\\Film Helper.cmd";

async function call(p, opts = {}) {
  const r = await fetch(`${HELPER}${p}`, { ...opts, headers: opts.body ? { "Content-Type": "application/json" } : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Film Helper: ${r.status}`);
  return j;
}
/** The helper's status, or null when it isn't running. */
export const helperStatus = () => call("/status").catch(() => null);
export const listTvJobs = () => call("/jobs").then((j) => j.jobs || []);
/** { url, folder, file, meta } → the job. */
export const startTvCopy = (body) => call("/fetch", { method: "POST", body: JSON.stringify(body) }).then((j) => j.job);
export const cancelTvCopy = (id) => call(`/jobs/${id}`, { method: "DELETE" });

export const ACTIVE = new Set(["queued", "downloading", "merging"]);
export const looksLikeLink = (s) => /^https?:\/\/\S+\.\S+/i.test(String(s || "").trim());
/** "42% · 3.1MiB/s · 12:03 left" */
export function jobLine(j) {
  if (!j) return "";
  if (j.state === "queued") return "waiting…";
  if (j.state === "merging") return "finishing…";
  if (j.state === "downloading") return [`${Math.floor(j.pct || 0)}%${j.stage === "audio" ? " (audio)" : ""}`, j.speed, j.eta && j.eta !== "Unknown" ? `${j.eta} left` : ""].filter(Boolean).join(" · ");
  if (j.state === "error") return `failed: ${j.error || "?"}`;
  return "";
}
