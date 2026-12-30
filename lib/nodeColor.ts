// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Robin Lebon — La Forge Numérique
// Couleur d'un marker = fraîcheur du node. Les paires fond/texte sont vérifiées
// en contraste par nodeColor.test.ts : ne pas retoucher une teinte sans le
// relancer.

// Cluster contenant une gateway. Bleu : le vert Meshtastic porte la fraîcheur.
export const GATEWAY_COLOR = "#0951a5";
export const GATEWAY_INK = "#ffffff";

export type PillColor = { bg: string; fg: string };

export type FreshnessStep = {
  maxHours: number; // borne haute EXCLUSIVE ; Infinity sur le dernier palier
  label: string;
} & PillColor;

// Trié par borne croissante : le premier palier non atteint gagne. Le dernier
// doit rester à Infinity.
// Déclinaison du vert Meshtastic (#67EA94) : le vert s'éteint sur les deux
// premiers paliers, les trois derniers descendent vers un gris de plus en plus
// sombre, le dernier en texte blanc.
export const FRESHNESS_STEPS: readonly FreshnessStep[] = [
  { maxHours: 1, bg: "#66ea95", fg: "#0f1c2e", label: "< 1 h" },
  { maxHours: 24, bg: "#a6d3ba", fg: "#0f1c2e", label: "< 24 h" },
  { maxHours: 24 * 7, bg: "#dadddb", fg: "#0f1c2e", label: "< 7 j" },
  { maxHours: 24 * 14, bg: "#a5a8a8", fg: "#0f1c2e", label: "< 14 j" },
  { maxHours: Infinity, bg: "#363b3f", fg: "#ffffff", label: "≥ 14 j" },
] as const;

const OLDEST = FRESHNESS_STEPS[FRESHNESS_STEPS.length - 1];

// Date absente ou illisible → palier le plus ancien.
export function freshnessColor(
  lastSeen: string | null | undefined,
  now: number = Date.now(),
): PillColor {
  if (!lastSeen) return { bg: OLDEST.bg, fg: OLDEST.fg };
  const t = Date.parse(lastSeen);
  if (Number.isNaN(t)) return { bg: OLDEST.bg, fg: OLDEST.fg };

  const hours = (now - t) / 3_600_000;
  for (let i = 0; i < FRESHNESS_STEPS.length - 1; i++) {
    const step = FRESHNESS_STEPS[i];
    if (hours < step.maxHours) return { bg: step.bg, fg: step.fg };
  }
  return { bg: OLDEST.bg, fg: OLDEST.fg };
}
