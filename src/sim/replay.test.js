// Replays (replay.js): a play rebuilt from its recording is the same play —
// every step's frame, the timeline, the result.
import { SimEngine } from "./engine";
import { TUNING } from "./config";
import { createReplay, REPLAY_VERSION } from "./replay";

// Positions, facings and the ball, every step, to compare two runs.
const sig = (e) => {
  const f = e.frame();
  return `${f.state}|${f.ball.x.toFixed(6)},${f.ball.y.toFixed(6)},${f.ball.z.toFixed(6)}|${f.players.map((p) => `${p.x.toFixed(6)},${p.y.toFixed(6)},${p.facing.toFixed(6)}`).join(";")}`;
};

// A person at the controls of a pass play: eyes pre-snap, a peek at the
// play art, the snap, a drop on S, a held throw, then running after the catch.
function humanPass() {
  const e = new SimEngine({ play: "doubleSlants", formation: "spreadWeak", front: "4-3", coverage: "cover3" });
  e.autoReset = false;
  const sigs = [];
  const tick = () => { e.step(TUNING.dt); sigs.push(sig(e)); };
  for (let i = 0; i < 40; i++) {
    e.input.mouse = { x: 20 + i * 0.2, y: e.byId.QB.y + 12 };
    tick();
  }
  e.previewZoneCall();
  e.snap();
  let threw = false;
  let caught = false;
  let nowMs = 1000;
  for (let i = 0; i < 900 && e.state !== "PLAY_END"; i++) {
    nowMs += 1000 / 60;
    if (e.sinceSnap > 0.4 && e.sinceSnap < 0.9) e.input.keys.add("s");
    else e.input.keys.delete("s");
    if (!threw && e.sinceSnap > 0.75 && !e.throwCharging && e.canThrow()) e.beginThrow(nowMs);
    if (e.throwCharging) {
      const x = e.byId.X;
      e.input.mouse = { x: x.x + x.vx * 0.55, y: x.y + x.vy * 0.55 };
      if (nowMs - e.chargeStart > 330) {
        e.releaseThrow(nowMs);
        threw = true;
      }
    }
    if (!caught && e.state === "RUN_AFTER_CATCH") {
      caught = true;
      e.input.moveAccum = 999;
      e.input.mouse = { x: e.carrier().x + 4, y: e.carrier().y + 10 };
      e.hardCut(1);
      e.burst();
    }
    tick();
  }
  for (let i = 0; i < 20; i++) tick();
  return { e, sigs, threw };
}

function replayed(rec) {
  const r = createReplay(JSON.parse(JSON.stringify(rec))); // (through JSON: what a saved one would be)
  const sigs = [];
  while (r.advance()) sigs.push(sig(r.engine));
  return { e: r.engine, sigs };
}

test("a person's pass play replays step for step", () => {
  const live = humanPass();
  expect(live.threw).toBe(true);
  const rec = live.e.recording();
  expect(rec.v).toBe(REPLAY_VERSION);
  expect(rec.n).toBe(live.sigs.length);
  const cmds = rec.log.filter((x) => x.cmd).map((x) => x.cmd);
  expect(cmds).toEqual(expect.arrayContaining(["previewZoneCall", "snap", "beginThrow", "release"]));
  const re = replayed(rec);
  expect(re.sigs).toHaveLength(live.sigs.length);
  re.sigs.forEach((s, i) => expect(`${i}:${s}`).toBe(`${i}:${live.sigs[i]}`));
  expect(re.e.timeline).toEqual(live.e.timeline);
  expect(re.e.result).toEqual(live.e.result);
});

test("an option run on the autopilot, the QB pulling it, replays too", () => {
  const e = new SimEngine({ play: "insideZone", formation: "spreadWeak", front: "4-3", coverage: "cover3" });
  e.autoReset = false;
  e.autopilot = { run: "bend", give: false };
  const sigs = [];
  for (let i = 0; i < 30; i++) { e.step(TUNING.dt); sigs.push(sig(e)); }
  e.snap();
  for (let i = 0; i < 900 && e.state !== "PLAY_END"; i++) {
    if (e.sinceSnap > 0.5 && e.canPull()) e.spaceAction(); // pulled by hand
    e.step(TUNING.dt);
    sigs.push(sig(e));
  }
  const re = replayed(e.recording());
  expect(re.sigs).toEqual(sigs);
  expect(re.e.timeline).toEqual(e.timeline);
  expect(e.timeline.some((m) => m.type === "keep")).toBe(true);
});

test("the last rep is kept as a replay when the next one starts", () => {
  const e = new SimEngine({ play: "outsideZone", formation: "spreadWeak" });
  e.autopilot = { run: "read" };
  e.snap();
  let result = null;
  for (let i = 0; i < 2000 && !e.lastRecording; i++) {
    e.step(TUNING.dt);
    if (e.result) result = e.result;
  }
  expect(e.lastRecording).toBeTruthy();
  expect(e.state).toBe("PRE_SNAP"); // (auto-reset to the next rep)
  const re = createReplay(e.lastRecording).toEnd();
  expect(re.result).toEqual(result);
});
