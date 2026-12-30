// src/components/WeeklyEmailToggle.jsx
//
// Settings: the weekly email on or off (utils/emailPrefs.js).
import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { loadEmailPrefs, saveWeekly } from "../utils/emailPrefs";
import { Note, Row, Switch } from "./SettingsKit";

export default function WeeklyEmailToggle() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [on, setOn] = useState(null); // null: loading
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!uid) return undefined;
    let alive = true;
    setOn(null); setError("");
    loadEmailPrefs(uid).then((p) => alive && setOn(p?.weekly === true), (e) => { console.error("Weekly email setting:", e); if (alive) setError("Couldn't load this setting."); });
    return () => { alive = false; };
  }, [uid]);
  if (!uid) return null;

  const flip = async () => {
    const next = !on;
    setBusy(true); setError(""); setOn(next);
    try { await saveWeekly(user, { weekly: next }, "settings"); } catch (e) {
      console.error("Weekly email setting:", e);
      setOn(!next); setError("Couldn't save that. Try again.");
    }
    setBusy(false);
  };
  return (
    <Row inline title="Weekly email" note={<>What&apos;s new on We-Draft.com, sent to {user.email}.{error && <Note>{error}</Note>}</>}>
      <Switch on={on} label="Weekly email" onClick={flip} disabled={busy || on === null} />
    </Row>
  );
}
