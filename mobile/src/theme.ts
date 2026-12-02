// Shared visual language for the whole app: a Tron-Legacy-meets-Need-for-
// Speed dashboard -- near-black backgrounds, glowing cyan grid lines and
// hairline borders, and a hot orange-to-magenta gradient for anything you'd
// tap or that means "go" or "new record". Centralizing colors, fonts, and a
// few reusable style shapes here keeps all nine screens consistent, and
// makes a future palette tweak a one-file change instead of a hunt through
// every screen.

// Three looks, picked on the profile screen (see applyTheme below):
//  - "tron": the original neon cyan grid;
//  - "agent": clean and classy, 007 style -- just black and white, thin
//    elegant type, no glow, grids or gradients (less is more);
//  - "offroad": rough and dusty -- earth browns, sand and rust, stencil type.
import { applyMapTheme } from "./mapStyle";

export type ThemeName = "tron" | "agent" | "offroad";

const PALETTES = {
  tron: {
    bg: "#05070c",
    bgElevated: "#0b0f17",
    panel: "#0d131ce6",
    panelBorder: "rgba(56, 232, 245, 0.28)",
    panelBorderStrong: "rgba(56, 232, 245, 0.55)",
    cyan: "#2ce8f5",
    cyanDim: "rgba(44, 232, 245, 0.14)",
    blue: "#4d7dff",
    racePrimary: "#ff5023",
    raceSecondary: "#ff2d6a",
    racePrimaryDim: "rgba(255, 80, 35, 0.16)",
    gold: "#ffcf3d",
    danger: "#ff5470",
    textPrimary: "#eef6ff",
    textSecondary: "#7d93ab",
    textMuted: "#526279",
    divider: "rgba(56, 232, 245, 0.16)",
    goldDim: "rgba(255, 207, 61, 0.12)",
    grid: "rgba(44, 232, 245, 0.05)",
  },
  agent: {
    // Black and white, nothing else: less is classy.
    bg: "#000000",
    bgElevated: "#0c0c0c",
    panel: "rgba(10, 10, 10, 0.9)",
    panelBorder: "rgba(255, 255, 255, 0.1)",
    panelBorderStrong: "rgba(255, 255, 255, 0.28)",
    cyan: "#ffffff",
    cyanDim: "rgba(255, 255, 255, 0.04)",
    blue: "#9a9a9a",
    racePrimary: "#ffffff",
    raceSecondary: "#d6d6d6",
    racePrimaryDim: "rgba(255, 255, 255, 0.07)",
    gold: "#ffffff",
    danger: "#d9534f",
    textPrimary: "#f2f2f2",
    textSecondary: "#8c8c8c",
    textMuted: "#575757",
    divider: "rgba(255, 255, 255, 0.07)",
    goldDim: "rgba(255, 255, 255, 0.06)",
    grid: "rgba(255, 255, 255, 0)",
  },

  offroad: {
    bg: "#16100a",
    bgElevated: "#211810",
    panel: "rgba(38, 28, 18, 0.93)",
    panelBorder: "rgba(214, 170, 110, 0.35)",
    panelBorderStrong: "rgba(214, 170, 110, 0.62)",
    cyan: "#e3ac5f",
    cyanDim: "rgba(227, 172, 95, 0.15)",
    blue: "#8f9c5c",
    racePrimary: "#d2691e",
    raceSecondary: "#a0451f",
    racePrimaryDim: "rgba(210, 105, 30, 0.18)",
    gold: "#f2c14e",
    danger: "#c8553d",
    textPrimary: "#f3e9d8",
    textSecondary: "#bba486",
    textMuted: "#7f6c54",
    divider: "rgba(214, 170, 110, 0.18)",
    goldDim: "rgba(242, 193, 78, 0.14)",
    grid: "rgba(214, 170, 110, 0.06)",
  },
};

const FONTS = {
  tron: { display: "Orbitron_900Black", heading: "Orbitron_700Bold", label: "Orbitron_500Medium" },
  agent: { display: "Montserrat_300Light", heading: "Montserrat_600SemiBold", label: "Montserrat_500Medium" },
  offroad: { display: "BlackOpsOne_400Regular", heading: "BlackOpsOne_400Regular", label: "BlackOpsOne_400Regular" },
};

// The shape of things: square HUD panels for tron, a hint of a curve for
// agent, chunky for offroad.
const RADIUS = { tron: 4, agent: 2, offroad: 6 };

// How much decoration the look wants. Agent keeps it bare: no glows, no
// backdrop pattern, no gradient buttons, quieter minimap.
export const look = { minimal: false };

// The look in use. Set once at start-up, before any screen is loaded (see
// App.tsx) -- screens read these at load time, so switching looks restarts
// the app.
export let themeName: ThemeName = "tron";

export const colors = { ...PALETTES.tron };

export const gradients = {
  race: [colors.racePrimary, colors.raceSecondary] as [string, string],
  cyanFade: [colors.cyan, colors.blue] as [string, string],
};

// Orbitron is a geometric/technical display font -- used for headings,
// buttons, badges, and HUD numbers (speed, time, rank) for that sci-fi
// dashboard read. Body paragraphs stay on the system font since a display
// font like this hurts readability at length; see App.tsx for where these
// weights get loaded.
export const fonts = { ...FONTS.tron };

// A HUD-style panel: dark glass with a glowing cyan hairline border and
// squared-off corners (4px, not the old friendly 14-16px) -- used for every
// floating card/HUD across the app instead of each screen inventing its
// own panel style.
export const panelStyle = {
  backgroundColor: colors.panel,
  borderWidth: 1,
  borderColor: colors.panelBorder,
  borderRadius: 4,
};

// Switch the whole app to a look. Only call before screens load.
export function applyTheme(name: ThemeName) {
  const pick: ThemeName = PALETTES[name] ? name : "tron";
  themeName = pick;
  look.minimal = pick === "agent";
  Object.assign(colors, PALETTES[pick]);
  Object.assign(fonts, FONTS[pick]);
  gradients.race = [colors.racePrimary, colors.raceSecondary];
  gradients.cyanFade = [colors.cyan, colors.blue];
  Object.assign(panelStyle, {
    backgroundColor: colors.panel,
    borderColor: colors.panelBorder,
    borderRadius: RADIUS[pick],
  });
  applyMapTheme(pick);
}

export const THEMES: { key: ThemeName; label: string; blurb: string }[] = [
  { key: "tron", label: "TRON", blurb: "Neon cyan grid, the original." },
  { key: "agent", label: "AGENT", blurb: "Clean and classy. Black and white, nothing more." },
  { key: "offroad", label: "OFFROAD", blurb: "Rough and dusty. Sand, earth and rust." },
];

// Swatches for the picker (the colours of each look, whichever is active).
export function themePreview(name: ThemeName) {
  return { ...PALETTES[name], font: FONTS[name].heading };
}

// A colored glow behind text/icons/panels. Only iOS actually renders a
// colored shadow (Android ignores shadowColor on plain Views and falls
// back to a grey elevation shadow) -- harmless there, and the saturated
// border color on the element itself carries the "glow" look on both
// platforms regardless.
export const glow = (color: string, radius = 10) =>
  look.minimal
    ? {}
    : {
        shadowColor: color,
        shadowOpacity: 0.9,
        shadowRadius: radius,
        shadowOffset: { width: 0, height: 0 },
        elevation: 6,
      };
export function getThemeName(): ThemeName {
  return themeName;
}
