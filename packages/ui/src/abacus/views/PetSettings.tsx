// Settings → General → Desktop pet: whether it sits there, which one, and
// where to find more. The online catalog is only asked once it is opened.

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckIcon, DownloadIcon, FolderOpenIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog.js";
import { Input } from "@/components/ui/input.js";
import type { CatalogPet, Pet, PetSettings as Choice, PetsBridge, PetShelf } from "../bridge.js";
import { useAbacus } from "../context.js";
import { Row, Section, Segmented, TOGGLE } from "./SettingsParts.js";

const SIZES: { value: Choice["size"]; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

const BUTTON =
  "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-ui-sm text-foreground-subtle hover:bg-hover hover:text-foreground disabled:opacity-50";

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
              : "Drag it anywhere, click it to open Abacus, right-click it to hide it."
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
            </div>
          </>
        ) : null}
        <Dialog open={browsing} onOpenChange={setBrowsing}>
          {browsing ? (
            <Catalog
              pets={pets}
              onInstall={async (id) => {
                const installed = await act(pets.install(id));
                if (installed) setBrowsing(false);
                return installed;
              }}
            />
          ) : null}
        </Dialog>
      </Section>
    </div>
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
  const from = [
    pet.author ? `by ${pet.author}` : null,
    pet.source === "codex" ? "from Codex" : null,
  ]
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
        className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left"
      >
        <CheckIcon className={cn("size-3.5 shrink-0 text-brand", !chosen && "invisible")} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-ui-base">
            {pet.name}
            {from ? <span className="ml-2 text-ui-sm text-foreground-subtlest">{from}</span> : null}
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

function Catalog({
  pets,
  onInstall,
}: {
  pets: PetsBridge;
  onInstall: (id: string) => Promise<boolean>;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [found, setFound] = useState<{ pets: CatalogPet[]; pages: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [installing, setInstalling] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    setFound(null);
    setProblem(null);
    // A moment after the last key, so a word is one search.
    const timer = setTimeout(
      () => {
        pets
          .catalog(page, search)
          .then((answer) => !stale && setFound(answer))
          .catch((error: unknown) => !stale && setProblem(reason(error)));
      },
      search ? 300 : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [pets, page, search]);

  const install = async (id: string) => {
    setInstalling(id);
    if (!(await onInstall(id))) setInstalling(null);
  };

  return (
    <DialogContent className="flex max-h-[80vh] w-full flex-col gap-3 sm:max-w-2xl">
      <DialogTitle>Browse pets</DialogTitle>
      <DialogDescription className="text-ui-sm text-foreground-subtlest">
        From codex-pets.net, a community site. Its pets are made by their authors, not by Empero.
      </DialogDescription>
      <Input
        autoFocus
        value={search}
        placeholder="Search pets"
        aria-label="Search pets"
        onChange={(event) => {
          setSearch(event.target.value);
          setPage(1);
        }}
      />
      <div className="min-h-64 flex-1 overflow-y-auto">
        {problem ? (
          <p className="py-10 text-center text-ui-sm text-foreground-subtle">
            The catalog could not be loaded: {problem}.
          </p>
        ) : !found ? (
          <p className="py-10 text-center text-ui-sm text-foreground-subtlest">Loading…</p>
        ) : found.pets.length === 0 ? (
          <p className="py-10 text-center text-ui-sm text-foreground-subtlest">No pets found.</p>
        ) : (
          <ul className="grid grid-cols-3 gap-2">
            {found.pets.map((pet) => (
              <li key={pet.id} className="flex flex-col gap-1.5 rounded-xl border bg-panel p-2.5">
                {pet.picture ? (
                  <img src={pet.picture} alt="" className="h-28 w-full object-contain" />
                ) : (
                  <span className="h-28" />
                )}
                <span className="truncate text-ui-base">{pet.name}</span>
                <span className="truncate text-ui-sm text-foreground-subtlest">
                  {pet.author ? `by ${pet.author}` : "No author given"}
                </span>
                <button
                  type="button"
                  disabled={pet.installed || installing !== null}
                  onClick={() => void install(pet.id)}
                  className={cn(BUTTON, "justify-center")}
                >
                  {pet.installed ? null : <DownloadIcon className="size-3.5" />}
                  {pet.installed
                    ? "Installed"
                    : installing === pet.id
                      ? "Installing…"
                      : "Use this pet"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-between text-ui-sm text-foreground-subtlest">
        <button
          type="button"
          className={BUTTON}
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </button>
        {found ? `Page ${page} of ${found.pages}` : null}
        <button
          type="button"
          className={BUTTON}
          disabled={!found || page >= found.pages}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
    </DialogContent>
  );
}
