import { cleanWash, isRealWash } from "./data";

test("a wash is only a wash once it's zoomed in", () => {
  expect(isRealWash([{ t: 1, x: 0.3, y: 0.6, z: 1 }, { t: 2, x: 0.7, y: 0.5, z: 1 }])).toBe(false);
  expect(isRealWash([{ t: 1, x: 0.5, y: 0.5, z: 1 }, { t: 2, x: 0.4, y: 0.5, z: 1.21 }])).toBe(true);
  expect(isRealWash([])).toBe(false);
  expect(cleanWash({ keys: [{ t: 0, x: 0.2, y: 0.2, z: 1 }] })).toBeNull();
  expect(cleanWash(null)).toBeNull();
  const w = { keys: [{ t: 0, x: 0.5, y: 0.5, z: 1.5 }] };
  expect(cleanWash(w)).toBe(w);
});
