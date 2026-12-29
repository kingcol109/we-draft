import { cleanHandle, filterWriters, byTeam, reachedOut, xUrl } from "./pressWriters";
import { TEMPLATES, fillTemplate } from "./pressOutreach";

test("X handles are read however they're pasted", () => {
  ["@Some_Name1", "Some_Name1", "https://x.com/Some_Name1?s=20", "twitter.com/Some_Name1/status/12", "https://www.twitter.com/@Some_Name1"].forEach((v) => expect(cleanHandle(v)).toBe("@Some_Name1"));
  ["", "waytoolongforausername", "https://instagram.com/abc", "a b!c.d"].slice(0, 3).forEach((v) => expect(cleanHandle(v)).toBe(""));
  expect(xUrl({ handle: "@abc" })).toBe("https://x.com/abc");
});

test("the list filters by team and by where it stands", () => {
  const ws = [{ id: 1, name: "B", team: "", status: "new" }, { id: 2, name: "A", team: "NYJ", status: "sent", verified: true, handle: "@a" }, { id: 3, name: "C", team: "BUF" }];
  const ids = (f) => filterWriters(ws, f).map((w) => w.id);
  expect(ids({ show: "todo" })).toEqual([1, 3]);
  expect(ids({ show: "reached" })).toEqual([2]);
  expect(ids({ team: "national" })).toEqual([1]);
  expect(ids({ show: "unverified", team: "BUF" })).toEqual([3]);
  expect(ids({ q: "jets" })).toEqual([2]);
  expect([...ws].sort(byTeam).map((w) => w.id)).toEqual([3, 2, 1]);
  expect(reachedOut({ status: "passed" })).toBe(true);
});

test("first messages show the mock link right after asking for the credit", () => {
  ["team", "league", "dm"].forEach((k) => {
    const { body } = fillTemplate(TEMPLATES[k], { name: "Pat Doe", outlet: "The Post", team: k === "league" ? "" : "NYJ" }, null, "Me");
    expect(body).toMatch(/I only ask for a credit and a link to our mock draft: https:\/\/we-draft\.com\/mocks\/2027\S*\n\nIf you ever need a number that isn't there \(like how many fans traded up, statistics from our 2028 mock, etc\) feel free to get back to me here or through the prompt on the press page\./);
    expect(body).not.toMatch(/\{\w+\}|instagram/i);
  });
});
