// scripts/moveAccountEmails.cjs
//
// Moves account emails off the public profiles: users/{uid}.email →
// accountEmails/{uid} { email }, readable only by the owner and admins.
// Run around the deploy that stops writing users/{uid}.email:
//   node --env-file=.env scripts/moveAccountEmails.cjs            dry run, writes nothing
//   node --env-file=.env scripts/moveAccountEmails.cjs --copy     copy them (safe any time)
//   node --env-file=.env scripts/moveAccountEmails.cjs --remove   delete them from users/, only where there is
//                                                  a private copy (site + rules live first)
const { FieldValue } = require("firebase-admin/firestore");
const db = require("./firebaseAdmin").getFirestore();

(async () => {
  const mode = process.argv.includes("--remove") ? "remove" : process.argv.includes("--copy") ? "copy" : "dry";
  const load = async () => {
    const [users, kept] = await Promise.all([db.collection("users").get(), db.collection("accountEmails").get()]);
    return { withEmail: users.docs.filter((d) => "email" in d.data()), kept: new Map(kept.docs.map((d) => [d.id, d.data().email])) };
  };
  const report = ({ withEmail, kept }) => {
    const real = withEmail.filter((d) => d.data().email);
    console.log(`profiles with an email: ${real.length} (+${withEmail.length - real.length} blank); private copies: ${kept.size}; same in both: ${real.filter((d) => kept.get(d.id) === d.data().email).length}`);
  };
  const state = await load();
  report(state);
  const writer = db.bulkWriter({ throttling: { initialOpsPerSecond: 100, maxOpsPerSecond: 200 } });
  let failed = 0;
  const count = (p) => p.catch((e) => { failed += 1; console.log("skipped:", e.code); });
  if (mode === "copy") {
    // create: a copy the account already made itself (from its sign-in) stands.
    state.withEmail.filter((d) => d.data().email && !state.kept.has(d.id)).forEach((d) => count(writer.create(db.doc(`accountEmails/${d.id}`), { email: d.data().email })));
  } else if (mode === "remove") {
    const ready = state.withEmail.filter((d) => !d.data().email || state.kept.get(d.id));
    console.log(`left alone, no private copy: ${state.withEmail.length - ready.length}`);
    ready.forEach((d) => count(writer.update(d.ref, { email: FieldValue.delete() }, { lastUpdateTime: d.updateTime })));
  }
  await writer.close();
  if (mode === "dry") console.log("Dry run: nothing written.");
  else { console.log(`${mode} done, skipped ${failed}`); report(await load()); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
