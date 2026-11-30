import { startTake, recordSupport } from "./recorder";

// A fake folder: files as arrays of written chunks.
function fakeDir(existing = []) {
  const files = Object.fromEntries(existing.map((n) => [n, []]));
  return {
    files,
    async *keys() { yield* Object.keys(files); },
    async getFileHandle(name) {
      files[name] = files[name] || [];
      return { createWritable: async () => ({ write: async (d) => { files[name].push(d); }, close: async () => { files[name].closed = true; } }) };
    },
  };
}
class FakeRecorder {
  static isTypeSupported(t) { return t.startsWith("video/mp4"); }
  constructor(stream, opts) { this.stream = stream; this.opts = opts; this.state = "inactive"; }
  start() { this.state = "recording"; this.ondataavailable({ data: { size: 3, tag: "chunk" } }); }
  pause() { this.state = "paused"; }
  resume() { this.state = "recording"; }
  stop() { this.state = "inactive"; this.ondataavailable({ data: { size: 2, tag: "last" } }); setTimeout(() => this.onstop(), 0); }
}
class FakeStream { constructor(tracks) { this.tracks = tracks; } }

beforeEach(() => {
  window.MediaRecorder = FakeRecorder;
  window.MediaStream = FakeStream;
  global.MediaRecorder = FakeRecorder;
  global.MediaStream = FakeStream;
  window.showDirectoryPicker = () => {};
  Object.defineProperty(navigator, "mediaDevices", { value: { getDisplayMedia: () => {} }, configurable: true });
});

test("support: MP4 when Chrome can", () => {
  expect(recordSupport()).toMatchObject({ ok: true, mp4: true, ext: "mp4" });
});

test("a take: frame + face cam files, next take number, the log with pauses taken out", async () => {
  let now = 1000;
  const spy = jest.spyOn(Date, "now").mockImplementation(() => now);
  const dir = fakeDir(["Game Review - A vs B take 1.mp4", "Game Review - A vs B take 1.json"]);
  const mic = { kind: "audio" };
  const cam = { kind: "video" };
  const camStream = { getAudioTracks: () => [mic], getVideoTracks: () => [cam] };
  const take = await startTake({ dir, name: "Game Review - A vs B", frameTrack: { kind: "frame" }, camStream, meta: { game: { id: "g1" } } });
  expect(take.n).toBe(2);
  now = 3000;
  take.log("play", { n: 1 });
  take.pause();
  now = 9000;
  take.resume();
  now = 10000;
  take.log("play", { n: 2 });
  const { files } = await take.stop();
  expect(files).toEqual(["Game Review - A vs B take 2.mp4", "Game Review - A vs B take 2 facecam.mp4", "Game Review - A vs B take 2.json"]);
  expect(dir.files["Game Review - A vs B take 2.mp4"].map((c) => c.tag)).toEqual(["chunk", "last"]);
  expect(dir.files["Game Review - A vs B take 2.mp4"].closed).toBe(true);
  const log = JSON.parse(dir.files["Game Review - A vs B take 2.json"][0]);
  expect(log.game.id).toBe("g1");
  expect(log.events.filter((e) => e.type === "play")).toEqual([{ t: 2000, type: "play", n: 1 }, { t: 3000, type: "play", n: 2 }]);
  spy.mockRestore();
});
