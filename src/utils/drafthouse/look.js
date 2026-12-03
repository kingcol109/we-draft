// src/utils/drafthouse/look.js
//
// NFL Drafthouse's look (user, 2026-12-03: "give space for the user to
// select how he wants these graphics to look"): the choices in the package's
// Graphics tab, kept per team. Colors default to the team's (the accent made
// readable on the dark frame — colors.js).
import { accentOf } from "./colors";

export const LOOK_OPTIONS = {
  bg: { label: "Background", options: [["stadium", "Stadium lights"], ["gradient", "Team gradient"], ["field", "Field lines"]] },
  font: { label: "Headline font", options: [["bebas", "Bebas Neue"], ["barlow", "Barlow Condensed"]] },
  needs: { label: "Needs board", options: [["rows", "Rows + notes"], ["bars", "Urgency bars"]] },
  targets: { label: "Targets board", options: [["photo", "Rows with photos"], ["names", "Name rows"]] },
  focus: { label: "Player focus", options: [["spotlight", "Spotlight"], ["split", "Team split"], ["card", "Draft card"]] },
  takeover: { label: "Pick takeover", options: [["spotlight", "Spotlight"], ["split", "Team split"], ["card", "Draft card"]] },
  takeoverFace: { label: "Face cam in the takeover", options: [["corner", "Stays in its window"], ["hidden", "Hidden"]] },
};

export function defaultLook(brand = {}) {
  const c1 = brand.Color1 || "#0b2a55";
  const c2 = brand.Color2 || "#f6a21d";
  return {
    c1, c2, accent: accentOf({ c1, c2 }),
    bg: "stadium", font: "bebas", watermark: true,
    needs: "rows", targets: "photo", focus: "spotlight",
    takeover: "spotlight", takeoverSecs: 6, takeoverFace: "corner", kicker: "THE PICK IS IN", flash: true,
  };
}
