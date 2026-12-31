// Settings → General → Desktop pet: whether it sits there, which one, and
// where to find more. The online catalog is only asked once it is opened.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckIcon,
  FolderOpenIcon,
  LocateFixedIcon,
  SearchIcon,
  SparklesIcon,
  Trash2Icon,
} from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { Dialog } from "@/components/ui/dialog.js";
import type { Pet, PetSettings as Choice, PetsBridge, PetShelf } from "../bridge.js";
import { useAbacus } from "../context.js";
import bead from "../pet/bead.webp";
import { CELL, COLUMNS, sheetRows } from "../pets.js";
import { PetCatalog } from "./PetCatalog.js";
import { Row, Section, Segmented, TOGGLE } from "./SettingsParts.js";

const SIZES: { value: Choice["size"]; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

const BUTTON =
  "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-ui-sm text-foreground-subtle hover:bg-hover hover:text-foreground disabled:opacity-50";

const SOURCE_LABEL: Partial<Record<Pet["source"], string>> = {
  codex: "from Codex",
  local: "from ~/.abacus/pets",
};

const reason = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    "",
  );

export function PetSettings() {
  const pets = window.abacus?.pets;
  return pets ? <PetSection pets={pets} /> : null;
}

function PetSection({ pets }: { pets: PetsBridge }) {
  const notify = useAbacus((state) => state.notify);
  const [shelf, setShelf] = useState<PetShelf | null>(null);
  const [browsing, setBrowsing] = useState(false);
  useEffect(() => {
    void pets.shelf().then(setShelf);
    return pets.onShelf(setShelf);
  }, [pets]);
  const act = useCallback(
    async (what: Promise<PetShelf>) => {
      try {
        setShelf(await what);
        return true;
      } catch (error) {
        notify(`That did not work: ${reason(error)}.`, "error");
        return false;
      }
    },
    [notify],
  );
  const resetPosition = useCallback(async () => {
    try {
      await pets.resetPosition?.();
      notify("Pet position reset.", "info");
    } catch (error) {
      notify(`Could not reset position: ${reason(error)}.`, "error");
    }
  }, [notify, pets]);

  const focused = useAbacus((state) => state.settingsFocus === "pet");
  const section = useRef<HTMLDivElement>(null);
  const ready = shelf !== null;
  useEffect(() => {
    if (focused && ready) section.current?.scrollIntoView({ block: "start" });
  }, [focused, ready]);
  if (!shelf) return null;

  return (
    <div ref={section}>
      <Section
        title="Desktop pet"
        hint="A small companion on your desktop that shows when Abacus works, waits for you, or is done."
      >
        <Row
          label="Show the pet"
          hint={
            shelf.placedBySystem
              ? "Click it to open Abacus. On Wayland your desktop decides where it sits and what covers it; its window menu has Always on Top."
              : "Drag it anywhere, click it to open Abacus, right-click it for options."
          }
        >
          <Segmented
            value={shelf.shown ? "on" : "off"}
            options={TOGGLE}
            onChange={(value) => void act(pets.change({ shown: value === "on" }))}
          />
        </Row>
        {shelf.shown ? (
          <>
            <Row label="Size">
              <Segmented
                value={shelf.size}
                options={SIZES}
                onChange={(size) => void act(pets.change({ size }))}
              />
            </Row>
            <Row label="Follow cursor" hint="Idle v2 pets turn toward your pointer.">
              <Segmented
                value={shelf.cursorLook ? "on" : "off"}
                options={TOGGLE}
                onChange={(value) => void act(pets.change({ cursorLook: value === "on" }))}
              />
            </Row>
            {!shelf.placedBySystem ? (
              <Row label="Roam on desktop" hint="Stroll gently along the screen while idle.">
                <Segmented
                  value={shelf.roaming ? "on" : "off"}
                  options={TOGGLE}
                  onChange={(value) => void act(pets.change({ roaming: value === "on" }))}
                />
              </Row>
            ) : null}
            <Row label="Status badge" hint="Show a compact pill when working, waiting, or done.">
              <Segmented
                value={shelf.statusBadge ? "on" : "off"}
                options={TOGGLE}
                onChange={(value) => void act(pets.change({ statusBadge: value === "on" }))}
              />
            </Row>
            {!shelf.placedBySystem ? (
              <Row label="Always on top">
                <Segmented
                  value={shelf.alwaysOnTop ? "on" : "off"}
                  options={TOGGLE}
                  onChange={(value) => void act(pets.change({ alwaysOnTop: value === "on" }))}
                />
              </Row>
            ) : null}
            <ul className="flex max-h-72 flex-col gap-0.5 overflow-y-auto p-2" aria-label="Pets">
              {shelf.pets.map((pet) => (
                <PetRow
                  key={pet.id}
                  pet={pet}
                  chosen={pet.id === shelf.pet}
                  onChoose={() => void act(pets.change({ pet: pet.id }))}
                  onRemove={
                    pet.source === "abacus" ? () => void act(pets.removePet(pet.id)) : undefined
                  }
                />
              ))}
            </ul>
            <div className="flex flex-wrap gap-1.5 px-4 py-3">
              <button type="button" className={BUTTON} onClick={() => setBrowsing(true)}>
                <SearchIcon className="size-3.5" />
                Browse pets…
              </button>
              <button type="button" className={BUTTON} onClick={() => void act(pets.importPet())}>
                <FolderOpenIcon className="size-3.5" />
                Import a folder…
              </button>
              {!shelf.placedBySystem ? (
                <button type="button" className={BUTTON} onClick={() => void resetPosition()}>
                  <LocateFixedIcon className="size-3.5" />
                  Reset position
                </button>
              ) : null}
            </div>
          </>
        ) : null}
        <Dialog open={browsing} onOpenChange={setBrowsing}>
          {browsing ? (
            <PetCatalog
              pets={pets}
              onInstall={async (id) => {
                const installed = await act(pets.install(id));
                if (installed) setBrowsing(false);
                return installed;
              }}
              onChooseExisting={async (id) => {
                const chosen = await act(pets.change({ pet: id }));
                if (chosen) setBrowsing(false);
                return chosen;
              }}
            />
          ) : null}
        </Dialog>
      </Section>
    </div>
  );
}

function PetThumb({ pet }: { pet: Pet }) {
  if (pet.source === "builtin") {
    return (
      <span
        aria-hidden="true"
        className="size-9 shrink-0 rounded-md border bg-surface"
        style={{
          backgroundImage: `url("${bead}")`,
          backgroundSize: `${COLUMNS * 100}% ${sheetRows(2) * 100}%`,
          backgroundPosition: "0% 0%",
          aspectRatio: `${CELL.width} / ${CELL.height}`,
        }}
      />
    );
  }
  if (pet.preview) {
    return (
      <img
        src={pet.preview}
        alt=""
        className="size-9 shrink-0 rounded-md border bg-surface object-contain"
      />
    );
  }
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-surface text-foreground-subtlest">
      <SparklesIcon className="size-4" />
    </span>
  );
}

function PetRow({
  pet,
  chosen,
  onChoose,
  onRemove,
}: {
  pet: Pet;
  chosen: boolean;
  onChoose: () => void;
  onRemove?: () => void;
}) {
  const from = [pet.author ? `by ${pet.author}` : null, SOURCE_LABEL[pet.source] ?? null]
    .filter(Boolean)
    .join(", ");
  return (
    <li
      className={cn(
        "group flex items-center rounded-lg pr-2 hover:bg-hover",
        chosen && "bg-card-selected",
      )}
    >
      <button
        type="button"
        aria-pressed={chosen}
        onClick={onChoose}
        className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1.5 text-left"
      >
        <CheckIcon className={cn("size-3.5 shrink-0 text-brand", !chosen && "invisible")} />
        <PetThumb pet={pet} />
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5 truncate text-ui-base">
            <span className="truncate">{pet.name}</span>
            {pet.version === 2 ? (
              <span className="rounded bg-surface px-1 py-0.5 font-mono text-[10px] leading-none text-foreground-subtlest">
                v2
              </span>
            ) : null}
            {from ? (
              <span className="truncate text-ui-sm text-foreground-subtlest">{from}</span>
            ) : null}
          </span>
          {pet.description ? (
            <span className="truncate text-ui-sm text-foreground-subtlest">{pet.description}</span>
          ) : null}
        </span>
      </button>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${pet.name}`}
          title="Remove"
          className="rounded-md p-1.5 text-foreground-subtlest opacity-0 group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100"
        >
          <Trash2Icon className="size-3.5" />
        </button>
      ) : null}
    </li>
  );
}
