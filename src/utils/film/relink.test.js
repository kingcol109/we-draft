import { cfbdIdsIn, mergeTags, relinkPlay } from "./relink";

const to = { key: "wd_A", wd: "A", cfbd: "9", name: "Zina Umeozulu", pos: "DL", team: "Texas" };

test("an old tag moves onto his We-Draft key", () => {
  const play = { players: { cfbd_9: { key: "cfbd_9", cfbd: "9", wd: null, name: "Zina Umeozulu", label: "Good", traits: ["Bend"], spot: { t: 1, x: 0.5, y: 0.5 } }, cfbd_7: { key: "cfbd_7" } }, playerIds: ["cfbd_9", "cfbd_7"] };
  const r = relinkPlay(play, "cfbd_9", to);
  expect(r.playerIds).toEqual(["wd_A", "cfbd_7"]);
  expect(Object.keys(r.players).sort()).toEqual(["cfbd_7", "wd_A"]);
  expect(r.players.wd_A).toMatchObject({ key: "wd_A", wd: "A", cfbd: "9", label: "Good", traits: ["Bend"], spot: { t: 1, x: 0.5, y: 0.5 } });
});

test("both keys on one play → one tag, the We-Draft one wins, gaps filled", () => {
  const play = { players: { cfbd_9: { key: "cfbd_9", label: "Bad", traits: ["Bend"], spot: { t: 2 }, note: "old" }, wd_A: { key: "wd_A", wd: "A", label: "Great", traits: ["Power"], spot: null, note: "" } }, playerIds: ["cfbd_9", "wd_A"] };
  const r = relinkPlay(play, "cfbd_9", to);
  expect(r.playerIds).toEqual(["wd_A"]);
  expect(r.players.wd_A.label).toBe("Great");
  expect(r.players.wd_A.traits).toEqual(["Power", "Bend"]);
  expect(r.players.wd_A.spot).toEqual({ t: 2 });
  expect(r.players.wd_A.note).toBe("old");
});

test("a play without him is left alone; ids found", () => {
  expect(relinkPlay({ players: { wd_B: {} }, playerIds: ["wd_B"] }, "cfbd_9", to)).toBe(null);
  expect(cfbdIdsIn([{ players: { cfbd_9: {}, wd_B: {} }, playerIds: ["cfbd_3"] }]).sort()).toEqual(["3", "9"]);
  expect(mergeTags(null, { a: 1 })).toEqual({ a: 1 });
});
