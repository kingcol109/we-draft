// src/utils/video/canvasMp4.js
//
// A drawn video → MP4 in the browser (mediabunny over WebCodecs, the same
// encoder the Breakdown Studio exports with). No sound. draw(ctx, t) paints
// second t; frames are encoded one by one, so it runs as fast as the
// machine draws (no real-time capture). Returns a Blob.
export async function canvasToMp4({ width = 1920, height = 1080, fps = 60, duration, draw, bitrate = 16_000_000, onProgress, isCancelled }) {
  const MB = await import("mediabunny");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const target = new MB.BufferTarget();
  const output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const video = new MB.CanvasSource(canvas, { codec: "avc", bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  await output.start();
  const n = Math.round(duration * fps);
  for (let i = 0; i < n; i += 1) {
    if (isCancelled?.()) { await output.cancel(); return null; }
    const t = i / fps;
    await draw(ctx, t);
    await video.add(t, 1 / fps);
    if (i % 15 === 0) onProgress?.(i / n);
  }
  await output.finalize();
  onProgress?.(1);
  return new Blob([target.buffer], { type: "video/mp4" });
}

/** Saves a Blob as a download. */
export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
