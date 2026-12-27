// scripts/buildClassVideos.mjs
//
// Rebuilds compSnapshots/classVideos — each class's newest Mediavine videos,
// played on that class's pages that have no video of their own
// (src/utils/video/classVideos.js). Admin does this on its own whenever a
// Mediavine id or Holder Video is saved; this is the same from the command line.
//
//   node -r dotenv/config scripts/buildClassVideos.mjs          # print + write
//   node -r dotenv/config scripts/buildClassVideos.mjs --dry    # print only
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { classVideosFrom } from "../src/utils/video/classVideos.js";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DRY = process.argv.includes("--dry");

async function main() {
  const { getFirestore } = require(path.join(ROOT, "scripts/firebaseAdmin.js"));
  const { FieldValue } = require("firebase-admin/firestore");
  const db = getFirestore();
  const [vSnap, hSnap] = await Promise.all([
    db.collection("videos").where("MediavineId", ">", "").get(),
    db.collection("players").where("HolderVideo.id", ">", "").get(),
  ]);
  const videos = vSnap.docs.map((d) => d.data());
  const players = Object.fromEntries(hSnap.docs.map((d) => [d.id, d.data()]));
  const need = [...new Set(videos.flatMap((v) => v.playerIds || []))].filter((id) => !players[id]);
  if (need.length) (await db.getAll(...need.map((id) => db.collection("players").doc(id)))).forEach((d) => { if (d.exists) players[d.id] = d.data(); });
  const out = classVideosFrom({ videos, players });
  console.log(`${videos.length} videos with a Mediavine id, ${hSnap.size} Holder Videos`);
  Object.entries(out.years).sort().forEach(([y, xs]) => {
    console.log(`${y}: ${xs.length}`);
    xs.forEach((e) => console.log(`   ${new Date(e.at).toISOString().slice(0, 10)}  ${e.k.padEnd(6)} ${e.n} (${e.pos}) — ${e.t}`));
  });
  if (DRY) return;
  await db.collection("compSnapshots").doc("classVideos").set({ ...out, builtAt: FieldValue.serverTimestamp() });
  console.log("wrote compSnapshots/classVideos");
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
