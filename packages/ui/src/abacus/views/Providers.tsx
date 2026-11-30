// Providers list for Settings → Providers: shows active state, key status
// badge, model count, Browse models button, and inline ProviderEditor.

import { useEffect, useState } from "react";
import { PencilIcon, PlusIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { useAbacus } from "../context.js";
import { plural, providerKeyBadge } from "../models.js";
import type { ProviderEntry } from "../protocol.js";
import { ProviderEditor } from "./ProviderEditor.js";

export function ProviderList() {
  const providers = useAbacus((state) => state.providers);
  const settingsAddProvider = useAbacus((state) => state.settingsAddProvider);
  // A provider's id, or "" for a new one.
  const [editing, setEditing] = useState<string | null>(() => (settingsAddProvider ? "" : null));

  useEffect(() => {
    if (settingsAddProvider) setEditing("");
  }, [settingsAddProvider]);

  return (
    <>
      {providers.map((provider) =>
        editing === provider.id ? (
          <ProviderEditor key={provider.id} provider={provider} onDone={() => setEditing(null)} />
        ) : (
          <ProviderRow
            key={provider.id}
            provider={provider}
            onEdit={() => setEditing(provider.id)}
          />
        ),
      )}
      {editing === "" ? (
        <ProviderEditor onDone={() => setEditing(null)} />
      ) : (
        <div className="px-4 py-3">
          <Button variant="outline" onClick={() => setEditing("")}>
            <PlusIcon />
            Add provider
          </Button>
        </div>
      )}
    </>
  );
}

function ProviderRow({ provider, onEdit }: { provider: ProviderEntry; onEdit: () => void }) {
  const removeProvider = useAbacus((state) => state.removeProvider);
  const openModelSwitcher = useAbacus((state) => state.openModelSwitcher);
  const only = useAbacus((state) => state.providers.length <= 1 && Boolean(provider.active));
  const [confirming, setConfirming] = useState(false);
  const badge = providerKeyBadge(provider);

  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2 text-ui-base">
          <span>{provider.name}</span>
          {provider.name.toLowerCase() !== provider.id ? (
            <span className="font-mono text-ui-sm text-foreground-subtlest">{provider.id}</span>
          ) : null}
          {provider.active ? (
            <span className="rounded-full bg-selected px-2 py-px text-[11px] font-medium text-brand">
              Active
            </span>
          ) : null}
        </span>
        <span className="truncate font-mono text-ui-sm text-foreground-subtlest">
          {provider.baseUrl}
        </span>
        <span className="flex flex-wrap items-center gap-2 text-ui-sm">
          <span
            className={cn(
              badge.tone === "missing"
                ? "text-warning"
                : badge.tone === "ok"
                  ? "text-success"
                  : "text-foreground-subtle",
            )}
          >
            {badge.label}
          </span>
          {provider.modelCount !== null ? (
            <span className="text-foreground-subtlest">
              · {plural(provider.modelCount, "model")}
            </span>
          ) : null}
        </span>
      </div>
      {confirming ? (
        <>
          <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
            Keep
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => void removeProvider(provider.id).finally(() => setConfirming(false))}
          >
            Remove
          </Button>
        </>
      ) : (
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => openModelSwitcher(provider.id)}
            className="gap-1.5"
          >
            <SearchIcon className="size-3.5" />
            Browse models
          </Button>
          <Button
            variant="ghost"
            size="icon-md"
            onClick={onEdit}
            aria-label={`Edit ${provider.name}`}
          >
            <PencilIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon-md"
            onClick={() => setConfirming(true)}
            disabled={only}
            title={only ? "Add another provider before removing the active one" : undefined}
            aria-label={`Remove ${provider.name}`}
          >
            <Trash2Icon />
          </Button>
        </>
      )}
    </div>
  );
}
