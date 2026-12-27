import { firstSeason } from "./firstSeason";
const f = (x) => firstSeason({ season: 2026, ...x });
test("a first roster season a listed class backs up is sure", () => {
  expect(f({ seen: 2026, espn: "Freshman" })).toEqual({ first: 2026, sure: true });
  expect(f({ seen: 2024, espn: "Junior", listed: "Sophomore", redshirt: true })).toEqual({ first: 2024, sure: true });
  expect(f({ seen: 2022, espn: "Senior" })).toEqual({ first: 2022, sure: true });
});
test("a class that says he started before we saw him is a guess", () => {
  expect(f({ seen: 2026, espn: "Junior" })).toEqual({ first: 2024, sure: false });
  expect(f({ seen: 2025, espn: "Junior", listed: "Junior", redshirt: true })).toEqual({ first: 2023, sure: false });
});
test("no class listed is a guess; nothing at all is null", () => {
  expect(f({ seen: 2025 })).toEqual({ first: 2025, sure: false });
  expect(f({})).toBeNull();
});
