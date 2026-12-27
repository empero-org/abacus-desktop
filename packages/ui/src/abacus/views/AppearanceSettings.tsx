// Settings → General → Appearance: how the window looks on this machine.

import { useRef, useState } from "react";
import { CheckIcon, ImageIcon, MonitorIcon, MoonIcon, SunIcon, Trash2Icon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import {
  changeAppearance,
  MAX_BLUR,
  MAX_DIM,
  MIN_DIM,
  useAppearance,
  type Appearance as Look,
  type TextSize,
} from "../appearance.js";
import { useAbacus } from "../context.js";
import { PALETTES, type Palette } from "../palettes.js";
import { chooseColorScheme, useColorSchemeChoice, type ColorScheme } from "../useColorScheme.js";
import {
  chooseContentWidth,
  useContentWidthChoice,
  type ContentWidth,
} from "../useContentWidth.js";
import { removeWallpaper, setWallpaper, WALLPAPER_TYPES } from "../wallpaper.js";
import { Row, Section, Segmented, TOGGLE } from "./SettingsParts.js";

const SCHEMES: { value: ColorScheme; label: string; icon: typeof SunIcon }[] = [
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "light", label: "Light", icon: SunIcon },
  { value: "system", label: "System", icon: MonitorIcon },
];

const WIDTHS: { value: ContentWidth; label: string }[] = [
  { value: "default", label: "Default" },
  { value: "wide", label: "Wide" },
  { value: "wider", label: "Wider" },
  { value: "full", label: "Full" },
];

const SIZES: { value: TextSize; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "default", label: "Default" },
  { value: "large", label: "Large" },
  { value: "larger", label: "Larger" },
];

const FONTS: { value: Look["font"]; label: string }[] = [
  { value: "inter", label: "Inter" },
  { value: "system", label: "System" },
];

const CODE_FONTS: { value: Look["codeFont"]; label: string }[] = [
  { value: "jetbrains", label: "JetBrains Mono" },
  { value: "system", label: "System" },
];

export function Appearance() {
  const scheme = useColorSchemeChoice();
  const width = useContentWidthChoice();
  const look = useAppearance();
  const ready = useAbacus((state) => state.phase === "ready");
  const showThinking = useAbacus((state) => state.showThinking);
  const draftReplies = useAbacus((state) => state.draftReplies);
  const writeConfigValue = useAbacus((state) => state.writeConfigValue);

  return (
    <Section title="Appearance">
      <Row label="Theme">
        <Segmented value={scheme} options={SCHEMES} onChange={chooseColorScheme} />
      </Row>
      <Palettes chosen={look.palette} />
      <Row label="Text size">
        <Segmented
          value={look.size}
          options={SIZES}
          onChange={(size) => changeAppearance({ size })}
        />
      </Row>
      <Row label="Interface font">
        <Segmented
          value={look.font}
          options={FONTS}
          onChange={(font) => changeAppearance({ font })}
        />
      </Row>
      <Row label="Code font">
        <Segmented
          value={look.codeFont}
          options={CODE_FONTS}
          onChange={(codeFont) => changeAppearance({ codeFont })}
        />
      </Row>
      <WallpaperRow look={look} />
      <Row label="Content width" hint="How wide the conversation and composer grow.">
        <Segmented value={width} options={WIDTHS} onChange={chooseContentWidth} />
      </Row>
      <Row
        label="Show thinking"
        hint="Display the model's reasoning blocks in the transcript when the provider streams them."
      >
        <Segmented
          value={showThinking ? "on" : "off"}
          options={TOGGLE}
          disabled={!ready}
          onChange={(value) => void writeConfigValue("show_thinking", value === "on")}
        />
      </Row>
      <Row
        label="Draft next message"
        hint="Suggest a likely follow-up in the empty composer after a turn finishes."
      >
        <Segmented
          value={draftReplies ? "on" : "off"}
          options={TOGGLE}
          disabled={!ready}
          onChange={(value) => void writeConfigValue("draft_replies", value === "on")}
        />
      </Row>
    </Section>
  );
}

function Palettes({ chosen }: { chosen: string }) {
  return (
    <div className="flex flex-col gap-3 px-4 py-3.5">
      <span className="text-ui-base">Palette</span>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Palette">
        {PALETTES.map((palette) => (
          <button
            key={palette.id}
            type="button"
            role="radio"
            aria-checked={palette.id === chosen}
            onClick={() => changeAppearance({ palette: palette.id })}
            className={cn(
              "flex flex-col gap-2 rounded-lg border p-2 text-left text-ui-sm text-foreground-subtle transition-colors hover:border-border-hover hover:text-foreground",
              palette.id === chosen && "border-brand text-foreground hover:border-brand",
            )}
          >
            <Swatch palette={palette} />
            <span className="flex items-center justify-between px-0.5">
              {palette.label}
              {palette.id === chosen ? <CheckIcon className="size-3.5 text-brand" /> : null}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A palette's two sides, drawn small: the sidebar, two lines of text, and a button. */
function Swatch({ palette }: { palette: Palette }) {
  return (
    <span className="flex h-12 overflow-hidden rounded-md border" aria-hidden>
      {[palette.dark, palette.light].map((side) => (
        <span key={side.background} className="flex flex-1" style={{ background: side.background }}>
          <span className="w-1/4" style={{ background: side.sidebar }} />
          <span className="flex flex-1 flex-col justify-center gap-1.5 px-1.5">
            <span className="h-1 w-4/5 rounded-full" style={{ background: side.ink }} />
            <span className="h-1 w-1/2 rounded-full" style={{ background: side.subtlest }} />
            <span className="h-1.5 w-1/3 rounded-full" style={{ background: side.accent }} />
          </span>
        </span>
      ))}
    </span>
  );
}

function WallpaperRow({ look }: { look: Look }) {
  const notify = useAbacus((state) => state.notify);
  const picker = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const failed = (error: unknown) =>
    notify(
      `Could not set the wallpaper: ${error instanceof Error ? error.message : String(error)}.`,
      "error",
    );
  const choose = async (file: File | undefined) => {
    if (!file) return;
    setSaving(true);
    await setWallpaper(file).catch(failed);
    setSaving(false);
  };
  const button =
    "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-ui-sm text-foreground-subtle hover:bg-hover hover:text-foreground disabled:opacity-50";

  return (
    <>
      <Row label="Wallpaper" hint="A picture behind the conversation. It stays on this machine.">
        <span className="flex gap-1.5">
          <input
            ref={picker}
            type="file"
            accept={WALLPAPER_TYPES}
            className="hidden"
            onChange={(event) => {
              void choose(event.target.files?.[0]);
              // So the same file can be picked again.
              event.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => picker.current?.click()}
            className={button}
          >
            <ImageIcon className="size-3.5" />
            {look.wallpaper ? "Change…" : "Choose…"}
          </button>
          {look.wallpaper ? (
            <button
              type="button"
              onClick={() => void removeWallpaper().catch(failed)}
              className={button}
            >
              <Trash2Icon className="size-3.5" />
              Remove
            </button>
          ) : null}
        </span>
      </Row>
      {look.wallpaper ? (
        <>
          <Row label="Dim" hint="How much of the palette covers the picture.">
            <Slider
              label="Dim"
              value={look.dim}
              min={MIN_DIM}
              max={MAX_DIM}
              unit="%"
              onChange={(dim) => changeAppearance({ dim })}
            />
          </Row>
          <Row label="Blur">
            <Slider
              label="Blur"
              value={look.blur}
              min={0}
              max={MAX_BLUR}
              unit=" px"
              onChange={(blur) => changeAppearance({ blur })}
            />
          </Row>
        </>
      ) : null}
    </>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (value: number) => void;
}) {
  return (
    <span className="flex items-center gap-3">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-40 accent-brand"
      />
      <span className="w-12 text-right font-mono text-ui-sm text-foreground-subtle tabular-nums">
        {value}
        {unit}
      </span>
    </span>
  );
}
