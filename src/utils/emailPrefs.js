// src/utils/emailPrefs.js
//
// Who gets the weekly email from updates@we-draft.com (user, 2026-12-30):
//   emailPrefs/{uid}  { weekly, at, source, preChecked, country, email, confirmed }
// Its own collection, readable only by the person and admins — users/{uid}
// is public-read. No doc = never asked; weekly false = said no.
//   source      where they chose: signup | welcome | prompt | settings
//   preChecked  the box was ticked for them / country: proof of consent
//   email, confirmed  the account's address and whether it's confirmed, as
//               their sign-in token says (firestore.rules checks both). Send
//               only where weekly && confirmed. Admin → Email counts these.
import { useEffect, useRef, useState } from "react";
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";

const ref = (uid) => doc(db, "emailPrefs", uid);

// What the sign-in token says about the address — refreshed when the account
// has been confirmed since the token was made.
async function addressOf(user) {
  let { claims } = await user.getIdTokenResult();
  if (user.emailVerified && !claims.email_verified) ({ claims } = await user.getIdTokenResult(true));
  return { email: claims.email || "", confirmed: claims.email_verified === true };
}

export const loadEmailPrefs = async (uid) => (await getDoc(ref(uid))).data() || null;

// choice: { weekly, preChecked, country } (useWeeklyBox) or just { weekly }.
export async function saveWeekly(user, { weekly, preChecked = false, country = "" }, source) {
  await setDoc(ref(user.uid), { weekly: !!weekly, at: serverTimestamp(), source, preChecked: !!preChecked, country, ...(await addressOf(user)) });
}
// From the sign-up form: an account that already chose (Google sign-in with
// an existing account) keeps its choice.
export async function saveWeeklyIfNew(user, choice, source) {
  if (!(await loadEmailPrefs(user.uid))) await saveWeekly(user, choice, source);
}
// Their address got confirmed after they chose.
export const markConfirmed = async (user) => updateDoc(ref(user.uid), await addressOf(user));

// "US", "CA", … or "" when it can't tell (always "" under `npm start`).
let countryP = null;
export function visitorCountry() {
  if (!countryP) {
    countryP = fetch("/api/country").then((r) => (r.ok ? r.json() : {})).then((d) => d.country || "").catch(() => "");
  }
  return countryP;
}

// The weekly email box: ticked for visitors in the US, who can untick it;
// everyone else has to tick it themselves (EU, UK and Canadian law).
// active: it's on screen. saved: a choice they already made (true / false).
export function useWeeklyBox(active, saved = null) {
  const [weekly, setWeekly] = useState(false);
  const [country, setCountry] = useState("");
  const touched = useRef(false);
  useEffect(() => {
    if (!active) return undefined;
    if (saved !== null) { if (!touched.current) setWeekly(saved); return undefined; }
    let alive = true;
    visitorCountry().then((c) => {
      if (!alive) return;
      setCountry(c);
      if (c === "US" && !touched.current) setWeekly(true);
    });
    return () => { alive = false; };
  }, [active, saved]);
  return {
    weekly,
    onChange: (e) => { touched.current = true; setWeekly(e.target.checked); },
    choice: () => ({ weekly, preChecked: weekly && saved === null && !touched.current, country }),
  };
}
