// The colour palettes Settings → Appearance offers. Each has a dark and a
// light side, so it goes with the Dark / Light / System choice. A palette
// names a handful of colours; the rest of the tokens in abacus.css are mixed
// from those. The abacus palette is the stylesheet itself and adds nothing.

export interface PaletteSide {
  /** The main pane. */
  background: string;
  /** The sidebar, the terminal, and other things set back. */
  sidebar: string;
  /** Cards, inputs, and the composer. */
  card: string;
  /** Menus and popovers. */
  raised: string;
  ink: string;
  subtle: string;
  subtlest: string;
  accent: string;
  onAccent: string;
}

export interface Palette {
  id: string;
  label: string;
  dark: PaletteSide;
  light: PaletteSide;
}

/** What abacus.css already says, for its swatch. */
export const ABACUS: Palette = {
  id: "abacus",
  label: "Abacus",
  dark: {
    background: "#0e0b14",
    sidebar: "#09070d",
    card: "#151020",
    raised: "#1b1529",
    ink: "#e9e4f0",
    subtle: "#bcb5c9",
    subtlest: "#8f88a0",
    accent: "#b66bff",
    onAccent: "#0e0b14",
  },
  light: {
    background: "#f7f5fa",
    sidebar: "#efecf4",
    card: "#ffffff",
    raised: "#ffffff",
    ink: "#17121f",
    subtle: "#453e51",
    subtlest: "#625b6f",
    accent: "#7b3fe4",
    onAccent: "#ffffff",
  },
};

export const PALETTES: readonly Palette[] = [
  ABACUS,
  {
    id: "vscode",
    label: "VS Code",
    dark: {
      background: "#1f1f1f",
      sidebar: "#181818",
      card: "#262626",
      raised: "#2b2b2b",
      ink: "#dcdcdc",
      subtle: "#bdbdbd",
      subtlest: "#9d9d9d",
      accent: "#4daafc",
      onAccent: "#0b1a26",
    },
    light: {
      background: "#ffffff",
      sidebar: "#f5f5f5",
      card: "#ffffff",
      raised: "#ffffff",
      ink: "#1f1f1f",
      subtle: "#3b3b3b",
      subtlest: "#616161",
      accent: "#005fb8",
      onAccent: "#ffffff",
    },
  },
  {
    id: "github",
    label: "GitHub",
    dark: {
      background: "#0d1117",
      sidebar: "#010409",
      card: "#151b23",
      raised: "#1c2330",
      ink: "#f0f6fc",
      subtle: "#c2cad3",
      subtlest: "#9198a1",
      accent: "#4493f8",
      onAccent: "#0d1117",
    },
    light: {
      background: "#ffffff",
      sidebar: "#f6f8fa",
      card: "#ffffff",
      raised: "#ffffff",
      ink: "#1f2328",
      subtle: "#424a53",
      subtlest: "#59636e",
      accent: "#0969da",
      onAccent: "#ffffff",
    },
  },
  {
    id: "tokyo",
    label: "Tokyo Night",
    dark: {
      background: "#1a1b26",
      sidebar: "#16161e",
      card: "#20222f",
      raised: "#24283b",
      ink: "#c0caf5",
      subtle: "#a9b1d6",
      subtlest: "#858eb8",
      accent: "#7aa2f7",
      onAccent: "#16161e",
    },
    light: {
      background: "#e9eaf0",
      sidebar: "#dfe1e9",
      card: "#f4f5f8",
      raised: "#f8f9fb",
      ink: "#343b58",
      subtle: "#404970",
      subtlest: "#545b7c",
      accent: "#2959aa",
      onAccent: "#ffffff",
    },
  },
  {
    id: "monokai",
    label: "Monokai",
    dark: {
      background: "#272822",
      sidebar: "#1e1f1c",
      card: "#2f302a",
      raised: "#373831",
      ink: "#f8f8f2",
      subtle: "#cfcfc2",
      subtlest: "#aaa58c",
      accent: "#a6e22e",
      onAccent: "#1e1f1c",
    },
    light: {
      background: "#faf8f5",
      sidebar: "#f1eee8",
      card: "#ffffff",
      raised: "#ffffff",
      ink: "#272822",
      subtle: "#4b4a41",
      subtlest: "#666352",
      accent: "#4a7300",
      onAccent: "#ffffff",
    },
  },
  {
    id: "black",
    label: "Black",
    dark: {
      background: "#000000",
      sidebar: "#000000",
      card: "#0b0b0b",
      raised: "#141414",
      ink: "#ededed",
      subtle: "#b8b8b8",
      subtlest: "#8c8c8c",
      accent: "#b66bff",
      onAccent: "#000000",
    },
    light: {
      background: "#ffffff",
      sidebar: "#fafafa",
      card: "#ffffff",
      raised: "#ffffff",
      ink: "#111111",
      subtle: "#404040",
      subtlest: "#666666",
      accent: "#7b3fe4",
      onAccent: "#ffffff",
    },
  },
];

export function paletteFor(id: string): Palette {
  return PALETTES.find((palette) => palette.id === id) ?? ABACUS;
}

/** `color` seen through: `percent` of it over whatever is behind. */
const faint = (color: string, percent: number) =>
  `color-mix(in srgb, ${color} ${percent}%, transparent)`;

/** One side's values for the tokens in abacus.css. */
function tokens(side: PaletteSide, dark: boolean): Record<string, string> {
  const { background, sidebar, card, raised, ink, subtle, subtlest, accent, onAccent } = side;
  return {
    background,
    sidebar,
    panel: background,
    card,
    "card-border": faint(ink, 9),
    "card-selected": `color-mix(in srgb, ${accent} ${dark ? 16 : 12}%, ${card})`,
    popover: raised,
    "popover-foreground": ink,
    "popover-border": faint(ink, 11),
    menu: raised,
    "menu-hover": faint(ink, 7),
    input: card,
    "input-focused": card,
    "input-border": faint(ink, 12),
    "input-border-hover": faint(ink, 20),
    "input-border-focused": accent,
    brand: accent,
    primary: accent,
    "primary-foreground": onAccent,
    secondary: `color-mix(in srgb, ${ink} 12%, ${background})`,
    "secondary-foreground": ink,
    ring: accent,
    foreground: ink,
    "foreground-subtle": subtle,
    "foreground-subtlest": subtlest,
    "on-surface-muted": subtlest,
    muted: faint(ink, 7),
    "muted-foreground": subtlest,
    border: faint(ink, 9),
    "border-hover": faint(ink, 18),
    hover: faint(ink, 6),
    selected: faint(accent, dark ? 18 : 13),
    surface: faint(ink, 4),
    "surface-hover": faint(ink, 7),
    tooltip: ink,
    "tooltip-foreground": background,
    // Read by the terminal, which takes plain colours only.
    "terminal-bg": sidebar,
    "terminal-fg": ink,
  };
}

/** The stylesheet that puts `palette` over the default tokens; empty for the default. */
export function paletteCss(palette: Palette): string {
  if (palette.id === ABACUS.id) return "";
  const rule = (selector: string, side: PaletteSide, dark: boolean) => {
    const lines = Object.entries(tokens(side, dark)).map(
      ([name, value]) => `  --color-${name}: ${value};`,
    );
    lines.push(`  --abacus-glow: ${faint(side.accent, dark ? 13 : 9)};`);
    return `${selector} {\n${lines.join("\n")}\n}`;
  };
  return [
    rule("html:not(.dark)", palette.light, false),
    rule("html.dark", palette.dark, true),
  ].join("\n");
}
