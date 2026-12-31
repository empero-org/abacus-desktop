import { useCallback, useEffect, useState } from "react";
import { CheckIcon, DownloadIcon, RefreshCwIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog.js";
import { Input } from "@/components/ui/input.js";
import type { CatalogPet, PetsBridge } from "../bridge.js";

const BUTTON =
  "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-ui-sm text-foreground-subtle hover:bg-hover hover:text-foreground disabled:opacity-50";

const reason = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    "",
  );

export function PetCatalog({
  pets,
  onInstall,
  onChooseExisting,
}: {
  pets: PetsBridge;
  onInstall: (id: string) => Promise<boolean>;
  onChooseExisting: (id: string) => Promise<boolean>;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<{ pets: CatalogPet[]; pages: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [installing, setInstalling] = useState<string | null>(null);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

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
  }, [pets, page, search, attempt]);

  const install = async (pet: CatalogPet) => {
    setInstalling(pet.id);
    const ok = pet.installed ? await onChooseExisting(pet.id) : await onInstall(pet.id);
    if (!ok) setInstalling(null);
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
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-ui-sm text-foreground-subtle">
              The catalog could not be loaded: {problem}.
            </p>
            <button type="button" className={BUTTON} onClick={retry}>
              <RefreshCwIcon className="size-3.5" />
              Retry
            </button>
          </div>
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
                  disabled={installing !== null}
                  onClick={() => void install(pet)}
                  className={cn(BUTTON, "justify-center")}
                >
                  {pet.installed ? (
                    <CheckIcon className="size-3.5 text-brand" />
                  ) : (
                    <DownloadIcon className="size-3.5" />
                  )}
                  {installing === pet.id
                    ? pet.installed
                      ? "Selecting…"
                      : "Installing…"
                    : pet.installed
                      ? "Select pet"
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
