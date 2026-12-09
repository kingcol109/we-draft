// The Draft Breakdowns play picker's groups (utils/film/data.js).
jest.mock("../../firebase", () => ({ db: {} }));
jest.mock("firebase/firestore", () => new Proxy({}, { get: () => () => ({}) }));
const { groupPlaysForPicker } = require("./data");

describe("groupPlaysForPicker", () => {
  const P = (id, label, ...traits) => ({ id, label, traits });
  it("groups Great/Good/Okay by trait, then Neutral, Bad, Untagged by trait", () => {
    const g = groupPlaysForPicker([
      P("a", "Okay", "Arm Strength"), P("b", "Great", "Arm Strength"), P("c", "Good", "Accuracy"),
      P("d", "Good"), P("e", "Bad", "Timing"), P("f", "Very bad", "Accuracy"), P("g", "Bad"),
      P("h", "Neutral", "Timing"), P("i", "", "Accuracy"), P("j", ""), P("k", "Great", "Accuracy", "Arm Strength"),
    ]);
    expect(g.map((x) => x.title)).toEqual(["Accuracy", "Arm Strength", "No trait", "Neutral", "Bad", "Untagged"]);
    expect(g[0].plays.map((p) => p.id)).toEqual(["k", "c"]);
    expect(g[1].plays.map((p) => p.id)).toEqual(["b", "a"]);
    expect(g[2].plays.map((p) => p.id)).toEqual(["d"]);
    expect(g[4].plays.map((p) => p.id)).toEqual(["f", "e", "g"]);
    expect(g[5].plays.map((p) => p.id)).toEqual(["i", "j"]);
  });
});
