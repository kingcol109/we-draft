import { draftToReaction } from "./studioSave";
import { FaceDeck } from "./faceCam";

jest.mock("../../firebase", () => ({ db: {} }));

const REACTION = ["intro", "background", "strengths", "weaknesses", "pickgrade", "community"];

test("a draft video's plays → the reaction's sections, Verdict → Pick Grade", () => {
  const src = {
    assign: {
      intro: [{ play: "a", in: 1, out: 4 }],
      strengths: [{ play: "b", in: 0, out: 5, tag: "Vision" }],
      verdict: [{ play: "c", in: 0, out: 3 }],
    },
    aside: { weaknesses: [{ play: "d", in: 0, out: 2 }] },
    loop: false,
  };
  const r = draftToReaction(src, REACTION);
  expect(Object.keys(r.assign).sort()).toEqual(["intro", "pickgrade", "strengths"]);
  expect(r.assign.pickgrade[0].play).toBe("c");
  expect(r.assign.strengths[0].tag).toBe("Vision");
  expect(r.aside.weaknesses).toHaveLength(1);
  expect(r.loop).toBe(false);
  // Its own copy.
  r.assign.intro[0].in = 9;
  expect(src.assign.intro[0].in).toBe(1);
});

test("circles on him in his team's look become Next team; others stay", () => {
  const src = { assign: { strengths: [{ play: "b", in: 0, out: 5, fx: [
    { id: 1, kind: "circle", style: "playerid", look: "team" },
    { id: 2, kind: "circle", style: "playerid", look: "team", who: { first: "X" } },
    { id: 3, kind: "circle", style: "playerid", look: "wd" },
  ] }, { play: "e", in: 0, out: 2 }] } };
  const r = draftToReaction(src, REACTION);
  expect(r.assign.strengths[0].fx.map((f) => f.look)).toEqual(["next", "team", "wd"]);
  // No edits made yet (his Film Manager mark shows by default): left that way.
  expect(r.assign.strengths[1].fx).toBeUndefined();
});

test("FaceDeck with no takes runs a plain clock (the script's estimated length)", () => {
  const deck = new FaceDeck();
  expect(deck.duration).toBe(0);
  deck.setVirtual(90);
  expect(deck.virtual).toBe(true);
  expect(deck.duration).toBe(90);
  deck.seek(30);
  expect(deck.currentTime).toBe(30);
  deck.seek(200);
  expect(deck.currentTime).toBe(90);
  deck.setVirtual(0);
  expect(deck.virtual).toBe(false);
});
