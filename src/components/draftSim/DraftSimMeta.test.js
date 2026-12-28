import { renderToStaticMarkup } from "react-dom/server";
import { simPage, simMeta } from "./DraftSimMeta";
import { SimShell, shellYear } from "./simHero";

test("sim page tags: team and year from the URL", () => {
  const meta = (params) => simMeta(simPage(params));
  expect(meta({})).toMatchObject({ title: "NFL Mock Draft Simulator 2027: Free, With Trades & Grades | We-Draft.com", url: "https://we-draft.com/draftsim" });
  expect(meta({ team: "nyj" })).toMatchObject({
    title: "New York Jets 2027 Mock Draft Simulator", url: "https://we-draft.com/draftsim/nyj",
    description: expect.stringMatching(/^Who New York Jets fans draft in the 2027 mock draft simulator/),
  });
  expect(meta({ team: "2028" })).toMatchObject({ title: "2028 NFL Mock Draft Simulator: Free, With Trades & Grades | We-Draft.com", url: "https://we-draft.com/draftsim/2028" });
  expect(meta({ year: "2028", team: "tb" })).toMatchObject({ title: "Tampa Bay Buccaneers 2028 Mock Draft Simulator", url: "https://we-draft.com/draftsim/2028/tb" });
  // A re-draft: its own page, never a team's.
  expect(meta({ team: "2015" })).toMatchObject({ title: "2015 NFL Re-Draft Simulator: Redo the 2015 Draft Free | We-Draft.com", url: "https://we-draft.com/draftsim/2015" });
  expect(meta({ year: "2015", team: "tb" }).url).toBe("https://we-draft.com/draftsim/2015");
  // A bad team: the page redirects to setup; the tags are setup's.
  expect(meta({ team: "xyz" }).title).toBe("NFL Mock Draft Simulator 2027: Free, With Trades & Grades | We-Draft.com");
});

test("the setup screens' first screen: which pages, and what it says", () => {
  expect(["/draftsim", "/draftsim/", "/draftsim/2028", "/draftsim/2015"].map(shellYear)).toEqual(["2027", "2027", "2028", "2015"]);
  expect(["/draftsim/nyj", "/draftsim/community", "/draftsim/1999", "/draftsim/2028/nyj", "/mocks"].map(shellYear)).toEqual([null, null, null, null, null]);
  expect(renderToStaticMarkup(<SimShell year="2027" />)).toMatch(/<h1>NFL Mock Draft Simulator 2027<\/h1>/);
  expect(renderToStaticMarkup(<SimShell year="2015" />)).toMatch(/<h1>2015 NFL Re-Draft Simulator<\/h1>/);
});
