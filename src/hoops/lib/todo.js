// src/hoops/lib/todo.js — what's left to do on each player, for Admin → To Do.
// Evaluation jobs are one person's own: `e` is the author's full copy
// (users/{uid}/hoopsEvaluations), since a private one's shared copy has no
// text. Position and player info are the same for everybody.
const INFO = [["Height", "height"], ["Weight", "weight"], ["Birthday", "birthday"], ["Headshot", "headshot"], ["School", "school"], ["SchoolLogo", "team logo"]];
export const missingInfo = (p) => INFO.filter(([k]) => !p[k]).map(([, label]) => label);

export const JOBS = [
  { key: "grade", label: "Grade", done: (p, e) => !!e?.grade },
  { key: "potential", label: "Potential", done: (p, e) => !!e?.potential },
  { key: "evaluation", label: "Written evaluation", done: (p, e) => !!e?.evaluation?.trim() },
  { key: "traits", label: "Strengths & weaknesses", done: (p, e) => !!(e?.strengths?.length && e?.weaknesses?.length) },
  { key: "position", label: "Position", done: (p) => !!p.Positions?.length },
  { key: "info", label: "Player info", done: (p) => !missingInfo(p).length },
];
// Strengths and weaknesses wait until an admin has set up the list.
export const jobsFor = (traits) => JOBS.filter((j) => j.key !== "traits" || traits?.some((g) => g.traits?.length));
export const leftFor = (job, players, mine) => players.filter((p) => !job.done(p, mine[p.id])).length;
