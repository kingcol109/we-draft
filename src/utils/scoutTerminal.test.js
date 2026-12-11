import {
  boardSpot, draftClassForRow, gameNoteId, keyForCfbd, cfbdIdOfKey, isCfbdKey, loadBoard, mergeGameNotes,
  placeOnBoard, roundForGrade, gamesFromEspnLog, espnLogSeasons, communitySummary, toggleInList, moveInList, gameLine, moveInGroup, moveInBig, fitToGrades, roundOrder, searchUniverse, statSummary, wdPosition, wordCount, BOARD_ROUNDS, BOARD_POSITIONS,
} from "./scoutTerminal";

jest.mock("../firebase", () => ({ db: {} }));
jest.mock("firebase/firestore", () => ({
  // Plain functions: CRA's resetMocks would wipe jest.fn implementations.
  doc: () => ({}),
  getDoc: () => Promise.resolve({ exists: () => false }),
  serverTimestamp: () => "ts",
}));

const emptyBoard = () => Object.fromEntries(BOARD_ROUNDS.map((r) => [r, Object.fromEntries(BOARD_POSITIONS.map((p) => [p, []]))]));
const b0 = () => ({ exists: true, board: emptyBoard(), markers: {}, bigBoard: {}, prospects: {} });

describe("keys", () => {
  test("cfbd keys round-trip", () => {
    expect(keyForCfbd(4567)).toBe("cfbd-4567");
    expect(isCfbdKey("cfbd-4567")).toBe(true);
    expect(isCfbdKey("abc123")).toBe(false);
    expect(cfbdIdOfKey("cfbd-4567")).toBe("4567");
    expect(cfbdIdOfKey("abc123")).toBeNull();
  });
  test("game note id prefers our schedule slug", () => {
    expect(gameNoteId({ id: 401, wdSlug: "ohio-state-michigan-2026" })).toBe("ohio-state-michigan-2026");
    expect(gameNoteId({ id: 401, wdSlug: null })).toBe("cfbd-401");
  });
});

test("wordCount", () => {
  expect(wordCount("")).toBe(0);
  expect(wordCount("  one two\nthree  ")).toBe(3);
});

test("draft class from the recruiting class", () => {
  expect(draftClassForRow({ rc: 2026 })).toBe("2029");
  expect(draftClassForRow({ rc: 2025 })).toBe("2028");
  expect(draftClassForRow({ rc: 2023, yr: 3 })).toBe("2027");
  expect(draftClassForRow({ yr: 2026 })).toBe("2029");
  expect(draftClassForRow({})).toBe("2027");
});

test("CFBD positions map to We-Draft's", () => {
  expect(wdPosition("DE")).toBe("EDGE");
  expect(wdPosition("ot")).toBe("OL");
  expect(wdPosition("CB")).toBe("DB");
  expect(wdPosition("ATH")).toBe("ATH");
});

test("roundForGrade", () => {
  expect(roundForGrade("Middle First Round")).toBe("ROUND 1");
  expect(roundForGrade("UDFA")).toBe("UDFA");
  expect(roundForGrade("Watchlist")).toBeNull();
});

describe("searchUniverse", () => {
  const rows = [
    { key: "a", first: "Jeremiah", last: "Smith", pos: "WR", school: "Ohio State", cls: "2027", wd: true },
    { key: "cfbd-1", first: "José", last: "Smithers", pos: "DB", school: "Montana", cls: "", wd: false },
    { key: "b", first: "Arch", last: "Manning", pos: "QB", school: "Texas", cls: "2028", wd: true },
  ];
  test("word prefixes across name and school, accents ignored", () => {
    expect(searchUniverse(rows, "smith").map((r) => r.key)).toEqual(["a", "cfbd-1"]);
    expect(searchUniverse(rows, "jose mont").map((r) => r.key)).toEqual(["cfbd-1"]);
    expect(searchUniverse(rows, "texas").map((r) => r.key)).toEqual(["b"]);
  });
  test("position group and class filters", () => {
    expect(searchUniverse(rows, "", { pos: "DB" }).map((r) => r.key)).toEqual(["cfbd-1"]);
    expect(searchUniverse(rows, "", { cls: "2028" }).map((r) => r.key)).toEqual(["b"]);
  });
});

describe("board placement", () => {
  const wr = { key: "a", wd: true, pos: "WR", first: "J", last: "Smith" };
  const cb = { key: "cfbd-9", wd: false, cfbd: "9", teamId: 2, pos: "CB", first: "K", last: "Jones", school: "Montana", cls: "2027" };

  test("places in his group and the big board, moves without duplicates", () => {
    let b = placeOnBoard(b0(), wr, "ROUND 2");
    expect(b.board["ROUND 2"].WR).toEqual(["a"]);
    expect(b.bigBoard["ROUND 2"]).toEqual(["a"]);
    b = placeOnBoard(b, wr, "ROUND 1");
    expect(b.board["ROUND 2"].WR).toEqual([]);
    expect(b.bigBoard["ROUND 2"]).toEqual([]);
    expect(boardSpot(b, "a")).toEqual({ round: "ROUND 1", pos: "WR", index: 0 });
    b = placeOnBoard(b, wr, null);
    expect(boardSpot(b, "a")).toBeNull();
  });

  test("a prospect is described for the Whiteboard and CB sits under DB", () => {
    let b = placeOnBoard(b0(), cb, "ROUND 3");
    expect(b.board["ROUND 3"].DB).toEqual(["cfbd-9"]);
    expect(b.prospects["cfbd-9"]).toMatchObject({ First: "K", Last: "Jones", School: "Montana", Eligible: "2027", cfbd: "9" });
    b = placeOnBoard(b, cb, null);
    expect(b.prospects["cfbd-9"]).toBeUndefined();
  });

  test("doesn't touch the original", () => {
    const start = b0();
    placeOnBoard(start, wr, "ROUND 1");
    expect(start.board["ROUND 1"].WR).toEqual([]);
  });

  test("roundOrder follows bigBoard, then adds anyone missing", () => {
    const b = b0();
    b.board["ROUND 1"].WR = ["a"];
    b.board["ROUND 1"].QB = ["q"];
    b.bigBoard["ROUND 1"] = ["q", "gone"];
    expect(roundOrder(b, "ROUND 1")).toEqual(["q", "a"]);
  });
});

test("loadBoard fills a missing doc with an empty board", async () => {
  const b = await loadBoard("u", "2027");
  expect(b.exists).toBe(false);
  expect(b.board["ROUND 7"].EDGE).toEqual([]);
  expect(b.prospects).toEqual({});
});

test("mergeGameNotes keeps one per game, the later list winning", () => {
  const a = [{ gameId: "g1", note: "old", dateMs: 1 }, { gameId: "g2", note: "x", dateMs: 2 }];
  const b = [{ gameId: "g1", note: "new", dateMs: 1 }];
  const m = mergeGameNotes(a, b);
  expect(m.map((n) => n.gameId)).toEqual(["g2", "g1"]);
  expect(m.find((n) => n.gameId === "g1").note).toBe("new");
  expect(mergeGameNotes(undefined, null)).toEqual([]);
});

test("statSummary reads a game line and season totals", () => {
  expect(statSummary({ passing: { "C/ATT": "16/23", YDS: "212", TD: "2", INT: "0" } })).toBe("16/23, 212 yds, 2 TD");
  expect(statSummary({ passing: { COMPLETIONS: 200, ATT: 300, YDS: 2500, TD: 20, INT: 5 } })).toBe("200/300, 2500 yds, 20 TD, 5 INT");
  expect(statSummary({ defensive: { TOT: "7", TFL: "1.5", SACKS: "1" } })).toBe("7 tkl, 1.5 TFL, 1 sk");
  expect(statSummary(null)).toBe("");
});

describe("ESPN game log", () => {
  const log = {
    labels: ["REC", "YDS", "TD", "CAR", "YDS", "TD", "PTS"],
    categories: [{ name: "receiving", displayName: "Receiving", count: 3 }, { name: "rushing", displayName: "Rushing", count: 3 }, { name: "scoring", displayName: "Scoring", count: 1 }],
    events: {
      401: { id: "401", gameDate: "2026-09-05T23:30Z", atVs: "vs", opponent: { displayName: "Texas", abbreviation: "TEX", logo: "tex.png" }, gameResult: "W", score: "31-24", week: 1 },
      402: { id: "402", gameDate: "2026-09-12T23:30Z", atVs: "@", opponent: { displayName: "Michigan", abbreviation: "MICH", logo: "m.png" }, gameResult: "L", score: "17-20", week: 2 },
    },
    seasonTypes: [{ categories: [{ events: [{ eventId: "401", stats: ["8", "112", "1", "0", "0", "0", "6"] }, { eventId: "402", stats: ["3", "40", "0", "1", "9", "0", "0"] }] }] }],
  };
  test("games oldest first, with each one's stat groups (scoring left out)", () => {
    const g = gamesFromEspnLog(log, 2026).reverse();
    expect(g.map((x) => x.id)).toEqual(["402", "401"]);
    expect(g[0]).toMatchObject({ opponent: "Michigan", home: false, result: "L", score: "17-20", oppLogo: "m.png", week: 2, season: 2026 });
    expect(g[1].blocks.map((b) => b.cat)).toEqual(["receiving"]);
    expect(g[1].blocks[0].cells).toEqual([{ k: "REC", v: "8" }, { k: "YDS", v: "112" }, { k: "TD", v: "1" }]);
  });
  test("a short line from the first two groups, zero TDs dropped", () => {
    const g = gamesFromEspnLog(log).reverse();
    expect(gameLine(g[1].blocks)).toBe("8 REC, 112 YDS, 1 TD");
    expect(gameLine(g[0].blocks)).toBe("3 REC, 40 YDS · 1 CAR, 9 YDS");
  });
  test("dark logo when ESPN has one; seasons from the filter", () => {
    const l = { ...log, events: { 401: { ...log.events[401], opponent: { ...log.events[401].opponent, logoDark: "tex-dark.png" } } } };
    expect(gamesFromEspnLog(l)[0].oppLogo).toBe("tex-dark.png");
    expect(espnLogSeasons({ filters: [{ name: "season", options: [{ value: "2024" }, { value: "2026" }] }] })).toEqual([2026, 2024]);
  });
  test("no log, no games", () => {
    expect(gamesFromEspnLog(null)).toEqual([]);
  });
});

describe("drag moves", () => {
  const start = () => {
    const b = b0();
    b.board["ROUND 1"].WR = ["w1", "w2"];
    b.board["ROUND 1"].QB = ["q1"];
    b.board["ROUND 2"].WR = ["w3"];
    b.bigBoard = { "ROUND 1": ["q1", "w1", "w2"], "ROUND 2": ["w3"] };
    return b;
  };
  test("moveInGroup reorders within a round and keeps the big board's slots", () => {
    const b = moveInGroup(start(), "w2", "WR", "ROUND 1", 0);
    expect(b.board["ROUND 1"].WR).toEqual(["w2", "w1"]);
    expect(b.bigBoard["ROUND 1"]).toEqual(["q1", "w1", "w2"]);
    expect(roundOrder(b, "ROUND 1")).toEqual(["q1", "w2", "w1"]);
  });
  test("moveInGroup across rounds and to the bank", () => {
    let b = moveInGroup(start(), "w3", "WR", "ROUND 1", 1);
    expect(b.board["ROUND 1"].WR).toEqual(["w1", "w3", "w2"]);
    expect(b.board["ROUND 2"].WR).toEqual([]);
    expect(b.bigBoard["ROUND 2"]).toEqual([]);
    b = moveInGroup(b, "w1", "WR", null, 0);
    expect(boardSpot(b, "w1")).toBeNull();
  });
  test("moveInBig sets the overall order and the group follows it", () => {
    const b = moveInBig(start(), "w2", "WR", "ROUND 1", 0);
    expect(roundOrder(b, "ROUND 1")).toEqual(["w2", "q1", "w1"]);
    expect(b.board["ROUND 1"].WR).toEqual(["w2", "w1"]);
  });
  test("fitToGrades puts graded players in their round, best grade first", () => {
    const grades = { w2: "Early First Round", w1: "Late First Round", w3: "Middle First Round", q1: "Third Round", r1: "Early First Round", d1: "Watchlist" };
    const players = [
      { key: "w1", pos: "WR", wd: true }, { key: "w2", pos: "WR", wd: true }, { key: "w3", pos: "WR", wd: true }, { key: "q1", pos: "QB", wd: true },
      { key: "r1", pos: "RB", first: "A", last: "Zed", wd: true }, { key: "d1", pos: "CB", wd: true },
    ];
    const fit = fitToGrades(start(), players, (k) => grades[k] || "");
    expect(fit.graded).toBe(5);
    expect(roundOrder(fit.board, "ROUND 1")).toEqual(["w2", "r1", "w3", "w1"]);
    expect(fit.board.board["ROUND 1"].WR).toEqual(["w2", "w3", "w1"]);
    expect(roundOrder(fit.board, "ROUND 3")).toEqual(["q1"]);
    expect(boardSpot(fit.board, "d1")).toBeNull();
    expect(fit.moved).toBe(3);
    expect(fitToGrades(fit.board, players, (k) => grades[k] || "").same).toBe(true);
  });
  test("moveInBig into another round", () => {
    const b = moveInBig(start(), "q1", "QB", "ROUND 2", 0);
    expect(roundOrder(b, "ROUND 2")).toEqual(["q1", "w3"]);
    expect(b.board["ROUND 1"].QB).toEqual([]);
    expect(roundOrder(b, "ROUND 1")).toEqual(["w1", "w2"]);
  });
});

test("communitySummary matches the player page's math", () => {
  const evals = [
    { grade: "Second Round", strengths: ["Speed", "Hands"], weaknesses: ["Size"], nflFit: "New York Jets", visibility: "public", evaluation: "Fast.", updatedAt: 2 },
    { grade: "Fourth Round", strengths: ["Speed"], weaknesses: ["Hands"], visibility: "private", updatedAt: 1 },
    { grade: "Watchlist" },
  ];
  const s = communitySummary(evals, "2030");
  expect(s.count).toBe(3);
  expect(s.graded).toBe(2);
  expect(s.avg).toBe(5); // (4 + 6) / 2
  expect(s.label).toBe("Third Round");
  expect(s.strengths.map((x) => x.term)).toEqual(["Speed", "Hands"]); // Hands ties → stays a strength
  expect(s.strengths[0].pct).toBe(100); // the bare Watchlist bookmark isn't a report
  expect(s.weaknesses.map((x) => x.term)).toEqual(["Size"]);
  expect(s.fits).toEqual([{ team: "New York Jets", n: 1 }]);
  expect(s.feed).toHaveLength(1);
});

test("lists add, remove and reorder", () => {
  let l = { name: "Sleepers", items: [], players: {} };
  l = toggleInList(l, "a", { first: "A", last: "One", pos: "WR", school: "X", cls: 2027 });
  l = toggleInList(l, "b", { first: "B", last: "Two" });
  expect(l.items).toEqual(["a", "b"]);
  expect(l.players.a).toEqual({ First: "A", Last: "One", Position: "WR", School: "X", cls: "2027" });
  expect(moveInList(l, 1, 0).items).toEqual(["b", "a"]);
  l = toggleInList(l, "a");
  expect(l.items).toEqual(["b"]);
  expect(l.players.a).toBeUndefined();
});
