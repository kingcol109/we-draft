// src/utils/portalRelease.js
//
// The new portal work (Portal Frenzy, the fan Targets pages, the mock portal
// and its part of Portal News, the Community tab's published numbers) is open
// to admins and Sim Beta users first (user, 2027-01-02); everyone else keeps
// what was there. To open it to everyone: portalRelease.json "public": true,
// which also starts the scheduled portal sync (api/portal-sync.js) and puts
// the mock pages in the sitemap (scripts/generate-sitemap.js).
import { useAuth } from "../context/AuthContext";
import { canUseSim } from "../components/SimRoute";
import release from "./portalRelease.json";

export const PORTAL_PUBLIC = release.public === true;
// on: show the new version. ready: false until we know who this is.
export function usePortalBeta() {
  const { user, profile, authReady } = useAuth() || {};
  return { on: PORTAL_PUBLIC || canUseSim(user, profile), ready: PORTAL_PUBLIC || !!authReady };
}
