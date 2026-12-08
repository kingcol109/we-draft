// Record page: going from part to part while recording (user, 2026-12-08:
// "make sure it works") — Page Down / roll-on, Stop or Enter mid-roll,
// double presses, and following the voice to the end of a part.
import { act, render, fireEvent } from "@testing-library/react";
import FaceRecorder from "./FaceRecorder";

beforeAll(() => { window.HTMLMediaElement.prototype.play = () => Promise.resolve(); });

// The voice: the test says words through the hook's callbacks.
let mockSpeech = null;
jest.mock("../film/useSpeech", () => ({
  __esModule: true,
  default: (on, cbs) => { mockSpeech = on ? cbs : null; return { listening: on }; },
}));

// The recorder: takes start after a beat (like the real file opening).
const mockStarted = [];
let mockDelay = 30;
jest.mock("../../utils/film/recorder", () => ({
  recordSupport: () => ({ ok: true, type: "video/webm", ext: "webm" }),
  listDevices: async () => ({ cams: [], mics: [] }),
  openCamera: async () => ({ getVideoTracks: () => [{}], getAudioTracks: () => [], getTracks: () => [] }),
  stopStream: () => {},
  startTake: ({ meta }) => new Promise((res) => {
    const n = mockStarted.length + 1;
    const take = {
      n, stem: `take ${n}`, forId: meta.part, stopped: false, paused: false, events: [],
      elapsed: () => 1000,
      log(type, data = {}) { take.events.push({ t: 1000, type, ...data }); },
      pause() {}, resume() {},
      stop() { take.stopped = true; take.final = { stem: take.stem, n, log: { part: meta.part } }; return Promise.resolve({ files: [] }); },
    };
    mockStarted.push(take);
    setTimeout(() => res(take), mockDelay);
  }),
}));
jest.mock("../../utils/film/liveDrop", () => ({ deleteTake: async () => {} }));

const parts = [
  { id: "intro", seg: "intro", segLabel: "Intro", label: null },
  { id: "strengths", seg: "strengths", segLabel: "Strengths", label: null },
  { id: "strengths:s1", seg: "strengths", segLabel: "Strengths", label: "Burst" },
  { id: "weaknesses", seg: "weaknesses", segLabel: "Weaknesses", label: null },
];
const text = { intro: "hello there everybody", strengths: "he wins with real speed", "strengths:s1": "burst off the line", weaknesses: "" };
const drop = { dir: {}, write: true, folder: "Draft Breakdown", takes: [], edit: { clips: [] }, addPending: jest.fn(), saved: jest.fn(), open: async () => ({}) };

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const key = async (k) => { fireEvent.keyDown(window, { key: k }); await wait(0); };
const live = () => mockStarted.filter((t) => !t.stopped);
// The parts a take has rolled on to (one take, the moments logged).
const rolls = (t) => t.events.filter((e) => e.type === "part").map((e) => e.part);
// The prompter's part name (its light-blue header).
// eslint-disable-next-line testing-library/no-node-access
const shownPart = (v) => v.container.querySelector("[style*='159, 196, 255']")?.textContent || "";

async function setup(prefs = {}) {
  localStorage.setItem("wd.facerec.prefs", JSON.stringify({ scrollMode: "voice", ...prefs }));
  mockStarted.length = 0;
  mockDelay = 30;
  const view = render(<FaceRecorder bd={{ playerId: "p1", first: "Test", last: "Guy" }} drop={drop} access="granted" parts={parts} text={text} active redoReq={null} />);
  await wait(10); // the camera opens
  return view;
}

test("Page Down while recording: the SAME take keeps recording, the roll is logged (no gap between files)", async () => {
  const view = await setup();
  await key("Enter");
  await wait(50);
  expect(mockStarted.map((t) => t.forId)).toEqual(["intro"]);
  await key("PageDown");
  await wait(50);
  expect(mockStarted.length).toBe(1);
  expect(live().length).toBe(1);
  expect(rolls(mockStarted[0])).toEqual(["strengths"]);
  expect(shownPart(view)).toMatch(/^Strengths/);
  await key("PageDown");
  await wait(50);
  expect(rolls(mockStarted[0])).toEqual(["strengths", "strengths:s1"]);
  // The last part with words (Weaknesses has none): Page Down has nowhere to roll — it just stops.
  await key("PageDown");
  await wait(50);
  expect(live()).toEqual([]);
  expect(mockStarted.length).toBe(1);
});

test("Enter right after a roll: the one take stops, nothing left recording", async () => {
  await setup();
  await key("Enter");
  await wait(50);
  await key("PageDown");
  await key("Enter");
  await key("Enter"); // and again — no extra take... it's a new REC press once stopped
  await wait(80);
  expect(mockStarted[0].stopped).toBe(true);
  expect(rolls(mockStarted[0])).toEqual(["strengths"]);
});

test("Following the voice: every word heard rolls on by itself; a missed last word waits longer", async () => {
  const view = await setup({ autoRoll: true });
  await key("Enter");
  await wait(50);
  await act(async () => { mockSpeech.onFinal("hello there everybody"); });
  await wait(400);
  expect(rolls(mockStarted[0])).toEqual(["strengths"]);
  expect(shownPart(view)).toMatch(/^Strengths/);
  // Last word missed: not after 400 ms, yes by 2.6 s.
  await act(async () => { mockSpeech.onFinal("he wins with real"); });
  await wait(400);
  expect(rolls(mockStarted[0])).toEqual(["strengths"]);
  await wait(2300);
  expect(rolls(mockStarted[0])).toEqual(["strengths", "strengths:s1"]);
  expect(live().length).toBe(1);
});

test("Roll-on off: reaching the end keeps recording the same part", async () => {
  await setup({ autoRoll: false });
  await key("Enter");
  await wait(50);
  await act(async () => { mockSpeech.onFinal("hello there everybody"); });
  await wait(600);
  expect(live().map((t) => t.forId)).toEqual(["intro"]);
});

test("A normal Stop at the end of a part moves the page on (not recording)", async () => {
  const view = await setup();
  await key("Enter");
  await wait(50);
  await key("Enter");
  await wait(20);
  expect(live()).toEqual([]);
  expect(shownPart(view)).toMatch(/^Strengths/);
});
