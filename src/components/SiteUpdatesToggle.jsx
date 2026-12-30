// src/components/SiteUpdatesToggle.jsx
//
// Settings (profileHub/SettingsTab.jsx): whether site updates
// (utils/siteUpdates.js) show up in the user's feed. On unless turned off;
// saved to users/{uid}.feedSiteUpdates and folded into the loaded profile
// so the feed follows right away.
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { Note, Row, Switch } from "./SettingsKit";
import { setSiteUpdatesInFeed, siteUpdatesInFeed } from "../utils/siteUpdates";

export default function SiteUpdatesToggle() {
  const { user, profile, patchProfile } = useAuth();
  const on = siteUpdatesInFeed(profile);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!user) return null;

  const flip = async () => {
    const next = !on;
    setBusy(true);
    setFailed(false);
    patchProfile({ feedSiteUpdates: next });
    try {
      await setSiteUpdatesInFeed(user.uid, next);
    } catch (e) {
      console.error("Site updates setting:", e);
      patchProfile({ feedSiteUpdates: on });
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Row inline title="Site updates in your feed" note={<>New features and changes to We-Draft.com, on the site only.{failed && <Note>Couldn&apos;t save that. Try again.</Note>}</>}>
      <Switch on={on} label="Site updates in your feed" onClick={flip} disabled={busy} />
    </Row>
  );
}
