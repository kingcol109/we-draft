import { simPage, simMeta } from "./DraftSimMeta";

test("sim page tags: team and year from the URL", () => {
  const meta = (params) => simMeta(simPage(params));
  expect(meta({})).toMatchObject({ title: "NFL Mock Draft Simulator 2027: Free, With Trades & Grades | We-Draft.com", url: "https://we-draft.com/draftsim" });
  expect(meta({ team: "nyj" })).toMatchObject({
    title: "New York Jets 2027 Mock Draft Simulator", url: "https://we-draft.com/draftsim/nyj",
    description: expect.stringMatching(/^Who New York Jets fans draft in the 2027 mock draft simulator/),
  });
  expect(meta({ team: "2028" })).toMatchObject({ title: "2028 NFL Mock Draft Simulator: Free, With Trades & Grades | We-Draft.com", url: "https://we-draft.com/draftsim/2028" });
  expect(meta({ year: "2028", team: "tb" })).toMatchObject({ title: "Tampa Bay Buccaneers 2028 Mock Draft Simulator", url: "https://we-draft.com/draftsim/2028/tb" });
  // A bad team: the page redirects to setup; the tags are setup's.
  expect(meta({ team: "xyz" }).title).toBe("NFL Mock Draft Simulator 2027: Free, With Trades & Grades | We-Draft.com");
});
