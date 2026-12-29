import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import ProspectSim from "./ProspectSim";

const mockTeams = Array.from({ length: 32 }, (_, i) => `T${String(i).padStart(2, "0")}`);
const POS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];
const mockBoard = Array.from({ length: 300 }, (_, i) => ({
  id: `p${i}`, First: "P", Last: String(i), Position: POS[i % POS.length], School: "S", Slug: `p-${i}`,
  cr: i + 1, rank: i + 1, positionRank: 1, avg: Math.min(7, 1 + Math.floor(i / 32)), count: 1, strengths: [], weaknesses: [], fits: {}, bestFit: 0, roles: [],
}));
const mockOrder = [];
for (let r = 1; r <= 7; r++) mockTeams.forEach((t, i) => mockOrder.push({ Pick: (r - 1) * 32 + i + 1, Round: r, Team: t }));
const mockRoster = Array.from({ length: 12 }, (_, i) => ({ first: "R", last: `Guy${i}`, s: { receiving: { YDS: 900 - i * 60 }, rushing: { YDS: 800 - i * 50 }, defensive: { TOT: 90 - i * 5, SACKS: 9 - (i % 9) } } }));
const mockHistory = { teams: ["T00", "T01", "T02", "T03"], schools: ["Toledo", "Ohio State"], picks: Array.from({ length: 40 }, (_, i) => [2020 + (i % 7), 1 + (i % 7), i + 1, i % 4, i % 2 ? "WR" : "DB", i % 2, `Hist ${i}`]) };
const mockNeeds = Object.fromEntries(mockTeams.map((t, i) => [t, i % 3 === 0 ? { WR: { labels: ["Upgrade Needed"] } } : {}]));

jest.mock("../utils/siteSnapshots", () => ({
  getSiteSnapshot: (key) => Promise.resolve(key === "_search"
    ? { rows: [{ F: "Test", L: "Smith" }, { F: "Joe", L: "Guy" }] }
    : { teams: { a: { School: "Ohio State", Conference: "Big 10" }, b: { School: "Toledo", Conference: "MAC" } } }),
}));
jest.mock("../utils/draftSim/data", () => ({
  SIM_YEAR: "2027",
  loadSimData: () => Promise.resolve({ board: mockBoard, order: mockOrder, chart: {}, staff: {}, needs: mockNeeds, branding: {}, year: "2027", history: mockHistory }),
  teamNamer: () => ({ teamName: (t) => t, nickname: (t) => t, city: () => "" }),
  loadBestGame: () => Promise.resolve(null),
}));
// The draft-night broadcast is the Draft Sim's (its own tests); here it
// shows the Prospect Sim's tab, on the real hook.
jest.mock("../components/draftSim/SimBroadcast", () => {
  const React = require("react");
  return { __esModule: true, SIM_CSS: "", default: ({ s }) => React.createElement("div", null, s.gameTab?.node) };
});
// His school's roster (the interview tests): cfbRosters.
jest.mock("../components/simAdmin/sim3dDraw", () => ({ drawWorld: () => ({ camera: null }), releaseCanvas: () => {} }));
jest.mock("../firebase", () => ({ db: {} }));
jest.mock("firebase/firestore", () => ({
  collection: () => ({}), query: () => ({}), where: () => ({}), limit: () => ({}), orderBy: () => ({}), serverTimestamp: () => null, addDoc: () => Promise.resolve({ id: "x" }),
  getDocs: () => Promise.resolve({ docs: [{ data: () => ({ players: mockRoster }) }] }),
}));
let mockMobile = false;
jest.mock("../utils/events", () => ({
  CURRENT_EVENT_YEAR: 2027,
  fetchEventYear: () => Promise.resolve({ proDays: { s: {} } }),
  proDaySchedule: () => [],
}));
jest.mock("../components/MockDraftKit", () => ({ useIsMobile: () => mockMobile }));

const tick = async (ms) => { await act(async () => { jest.advanceTimersByTime(ms); }); };
// Setup: a story, then a first and last name from the database lists.
function pickStoryAndName() {
  fireEvent.click(btn(/Surprise me/));
  fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Te" } });
  fireEvent.keyDown(screen.getByPlaceholderText("First name"), { key: "Enter" });
  fireEvent.click(screen.getByLabelText("Last name list"));
  fireEvent.click(screen.getByRole("option", { name: "Guy" }));
}
// The build: five rolls — a card, the dice, next.
async function buildFive() {
  for (let i = 0; i < 5; i++) {
    fireEvent.click(screen.queryAllByRole("button").filter((b) => b.className === "ps-choice")[0]);
    await tick(1300);
    fireEvent.click(btn(/^(NEXT ROLL →|FINISH YOUR BUILD →)$/));
  }
}
const btn = (re) => screen.queryAllByRole("button").find((b) => re.test(b.textContent));

async function playSeason() {
  jest.useFakeTimers();
  render(<MemoryRouter><HelmetProvider><ProspectSim /></HelmetProvider></MemoryRouter>);
  await tick(10);
  pickStoryAndName();
  fireEvent.click(btn(/Toledo/));
  fireEvent.click(btn(/^Quick/));
  fireEvent.click(btn(/SIGN WITH AN AGENT/));
  await buildFive();
  expect(screen.getAllByText(/^(DRAFT )?STOCK/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/WEEK 1 OF 9/).length).toBeGreaterThan(0);
  let sawText = false;
  const sawRoom = new Set();
  let replied = false;
  let trained = false;
  for (let step = 0; step < 600 && !screen.queryByText("FINAL SCORE"); step++) {
    await tick(800);
    // New texts don't pop up — the Phone tab's badge counts them.
    if (btn(/^PHONE\d+$/)) sawText = true;
    // Phone: open the sheet from the game bar and answer a text, then close it.
    if (mockMobile && sawText && !replied && btn(/^PHONE\d*$/) && !screen.queryAllByRole("dialog").length) {
      fireEvent.click(btn(/^PHONE\d*$/));
      const reply = within(screen.getByRole("dialog")).queryAllByRole("button").find((b) => b.className === "ps-choice");
      if (reply) { fireEvent.click(reply); replied = true; }
      fireEvent.click(screen.getByLabelText("Close"));
    }
    // An event's takeover (a dialog with the room's name): its buttons, then an answer.
    const room = screen.queryAllByRole("dialog").find((d) => d.getAttribute("aria-label"));
    if (room) sawRoom.add(room.getAttribute("aria-label"));
    const inRoom = room && (within(room).queryAllByRole("button").find((b) => /^(ON TO TESTING →|START — .*|TAP TO GO|AUTO REP|◀ LEFT|CUT|CUT — START|PUSH|FINISH YOUR PRO DAY|FINISH THE WEEK|CONTINUE TO NEXT WEEK →)$/.test(b.textContent))
      || within(room).queryAllByRole("button").find((b) => b.className === "ps-choice"));
    const pick = inRoom
      || btn(/^(OK|CONTINUE|ADVANCE TO NEXT WEEK →|TAP TO GO|SEE YOUR SCORE|START VISITS.*|ENTER THE COMBINE →|TAKE THE FIELD →|SUIT UP →|▶ START THE DRAFT|▶ RESUME|⏩ .*|DO IT: .*|AUTO REP)$/)
      || (!trained && btn(/^TRAINSpeed camp/) && (trained = true) && btn(/^TRAINSpeed camp/))
      || btn(/^(◀ LEFT|PUSH|CUT|CUT — START)$/)
      || btn(/Rest week/)
      || (screen.queryByText("NEWS THIS WEEK") && screen.queryAllByRole("button").find((b) => b.className === "ps-choice" && !b.closest("[role=dialog]")))
      || (screen.queryByText(/INCOMING CALL|^DECISION$/) && screen.queryAllByRole("button").filter((b) => b.className === "ps-choice" && b.textContent.length > 12 && !/PHONE|DESK|New game|NEXT|LIVE|RANGE|PAUSE|RESUME|START/.test(b.textContent))[0])
      || (screen.queryAllByText(/^PICK UP TO/).length > 0 && btn(/^(?!✓).*INT$/));
    if (pick && /^DO IT: /.test(pick.textContent)) trained = true;
    if (pick) fireEvent.click(pick);
  }
  if (!screen.queryByText("FINAL SCORE")) console.log("STUCK", screen.queryAllByRole("button").map((b) => b.textContent.slice(0, 40)).join(" | "), "\nDIALOGS", screen.queryAllByRole("dialog").map((d) => d.getAttribute("aria-label")).join(","), "\nTEXT", document.body.textContent.slice(0, 1500));
  expect(screen.getByText("FINAL SCORE")).toBeTruthy();
  expect(sawText).toBe(true);
  // Every event week took over the screen.
  expect(sawRoom.has("NFL SCOUTING COMBINE")).toBe(true);
  expect([...sawRoom].some((r) => /PRO DAY/.test(r))).toBe(true);
  expect(sawRoom.has("RESULTS") || [...sawRoom].length >= 3).toBe(true);
  if (mockMobile) expect(replied).toBe(true);
  expect(trained).toBe(true);
  jest.useRealTimers();
}

jest.setTimeout(90000);
// (the 3D drills ask the local Motion Lab API for animations: none here)
beforeAll(() => { global.fetch = () => Promise.resolve({ ok: false, json: () => Promise.resolve(null) }); });
beforeEach(() => { window.localStorage.clear(); window.scrollTo = () => {}; window.confirm = () => true; Element.prototype.scrollIntoView = () => {}; });
test("a whole season, setup to score, phone on (desktop)", async () => { mockMobile = false; await playSeason(); });
test("a whole season on a phone: game bar, sheet, call takeover", async () => { mockMobile = true; await playSeason(); });
test("a run in progress is saved and can be continued", async () => {
  mockMobile = true;
  jest.useFakeTimers();
  const { unmount } = render(<MemoryRouter><HelmetProvider><ProspectSim /></HelmetProvider></MemoryRouter>);
  await tick(10);
  // A real player's full name is off-limits.
  fireEvent.click(btn(/Surprise me/));
  fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Test" } });
  fireEvent.keyDown(screen.getByPlaceholderText("First name"), { key: "Enter" });
  fireEvent.change(screen.getByPlaceholderText("Last name"), { target: { value: "Smi" } });
  fireEvent.keyDown(screen.getByPlaceholderText("Last name"), { key: "Enter" });
  expect(screen.getByText(/is a real player/)).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Last name list"));
  fireEvent.click(screen.getByRole("option", { name: "Guy" }));
  fireEvent.click(btn(/Toledo/));
  fireEvent.click(btn(/SIGN WITH AN AGENT/));
  await buildFive();
  expect(screen.getByText("DESK")).toBeTruthy();
  unmount();
  render(<MemoryRouter><HelmetProvider><ProspectSim /></HelmetProvider></MemoryRouter>);
  await tick(10);
  expect(screen.getByText("CONTINUE YOUR RUN")).toBeTruthy();
  fireEvent.click(btn(/^CONTINUE$/));
  expect(screen.getByText(/WEEK 1 OF 12/)).toBeTruthy();
  fireEvent.click(btn(/^DESK$/));
  expect(screen.getByText(/has declared for the 2027 NFL Draft/)).toBeTruthy();
  jest.useRealTimers();
});
