// followScript (user, 2026-12-03): the teleprompter follows the voice, copes with going off script.
import { follow, scriptTokens, heardTail } from "./followScript";

const SCRIPT = `Notre Dame just put together one of the best classes in the country.
They signed twenty five players, and the headliner is Kaden Henderson, a five-star linebacker from Houston.
Let's start with the defense, because that's where this class really shines.`;
const T = scriptTokens(SCRIPT);
const idx = (w, from = 0) => T.findIndex((t, i) => i >= from && t.w === w);
const say = (pos, text) => follow(T, pos, text.split(" "));

test("tokens split hyphenated words and normalize numbers", () => {
  expect(T.some((t) => t.w === "five")).toBe(false); // "five" → "5"
  expect(T.some((t) => t.w === "star")).toBe(true);
  expect(T[idx("notre")].start).toBe(0);
});

test("follows reading along", () => {
  let p = 0;
  p = say(p, "Notre Dame just put");
  expect(p).toBe(idx("put") + 1);
  p = say(p, "one of the best classes");
  expect(p).toBe(idx("classes") + 1);
});

test("copes with the recognizer's spelling and a dropped word", () => {
  const p = say(idx("headliner"), "the headliner is Caden Henderson a five star");
  expect(p).toBe(idx("star") + 1);
});

test("off script: stays put", () => {
  const p0 = idx("defense");
  expect(say(p0, "honestly I was talking to a coach the other day about pizza")).toBe(p0);
});

test("little words alone never move it", () => {
  const p0 = idx("they");
  expect(say(p0, "and the")).toBe(p0);
});

test("back on script after an ad-lib, and a skip ahead within reach", () => {
  const p0 = idx("signed");
  expect(say(p0, "that is wild anyway let's start with the defense")).toBe(idx("defense") + 1);
});

test("never jumps far on a weak match", () => {
  const p0 = 0;
  expect(say(p0, "really shines")).toBe(p0); // ~40 words ahead, only two words
});

test("heardTail joins finished + live words", () => {
  expect(heardTail("one two three", "four five", 3)).toEqual(["three", "four", "five"]);
});
