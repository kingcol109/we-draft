// src/utils/adFree.js — We-Draft+ (and X) members see no ads (user,
// 2026-12-05). Every ad spot asks useAdFree(): the Homage rails and cards
// (components/MarginAds.js useAdSelection / MarginAds / SideRailAd,
// components/AdBanner.js, MockDraftKit PhoneAd, PlayerProfile.js and
// Comparison.js). Nothing is fetched for an ad-free visitor.
//
// ?ads=on shows them anyway for this browser (a member checking how ads
// look); ?ads=off goes back.
import { useAuth } from "../context/AuthContext";
import { isPlus } from "./plus";

const KEY = "wdShowAds";
function showAnyway() {
  try {
    const q = new URLSearchParams(window.location.search).get("ads");
    if (q === "on") localStorage.setItem(KEY, "1");
    if (q === "off") localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === "1";
  } catch { return false; }
}

export function useAdFree() {
  const { user, profile } = useAuth() || {};
  return isPlus(user?.uid, profile) && !showAnyway();
}
