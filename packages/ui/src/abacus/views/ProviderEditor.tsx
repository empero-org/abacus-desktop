// 4-field provider editor (Name, Base URL, API key, Browse models) +
// collapsible "Advanced connection" disclosure.

import { useState } from "react";
import { LoaderCircleIcon, SearchIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { useAbacus } from "../context.js";
import { PROTOCOLS, headersLine } from "../models.js";
import type { PresetEntry, Protocol, ProviderDraft, ProviderEntry } from "../protocol.js";
import { Advanced, Field } from "./Form.js";

interface ProviderForm {
  /** For a new provider: the preset it starts from, or "" for a custom one. */
  preset: string;
  name: string;
  baseUrl: string;
  protocol: Protocol;
  apiKey: string;
  apiKeyEnv: string;
  authHeader: string;
  authFormat: string;
  tokenCommand: string;
  headers: string;
  body: string;
  remove: string;
  systemPrefix: string;
  requestUrl: string;
  modelsUrl: string;
  models: string;
}

const EMPTY_FORM: ProviderForm = {
  preset: "",
  name: "",
  baseUrl: "",
  protocol: "chat-completions",
  apiKey: "",
  apiKeyEnv: "",
  authHeader: "",
  authFormat: "",
  tokenCommand: "",
  headers: "",
  body: "",
  remove: "",
  systemPrefix: "",
  requestUrl: "",
  modelsUrl: "",
  models: "",
};

function formFor(provider: ProviderEntry): ProviderForm {
  return {
    preset: "",
    name: provider.name,
    baseUrl: provider.baseUrl,
    protocol: provider.protocol,
    apiKey: "",
    apiKeyEnv: provider.apiKeyEnv ?? "",
    authHeader: provider.authHeader ?? "",
    authFormat: provider.authFormat ?? "",
    tokenCommand: provider.tokenCommand,
    headers: headersLine(provider.headers),
    body: provider.body,
    remove: provider.remove.join(", "),
    systemPrefix: provider.systemPrefix ?? "",
    requestUrl: provider.requestUrl ?? "",
    modelsUrl: provider.modelsUrl ?? "",
    models: provider.models.join(", "),
  };
}

function formForPreset(preset: PresetEntry): ProviderForm {
  return {
    ...EMPTY_FORM,
    preset: preset.id,
    name: preset.name,
    baseUrl: preset.baseUrl,
    protocol: preset.protocol,
    apiKeyEnv: preset.keyVariable ?? "",
  };
}

/** What `provider/save` is sent for a form: every field, and the key only when typed. */
function providerDraft(form: ProviderForm, id?: string): ProviderDraft {
  const { preset, apiKey, ...fields } = form;
  return {
    ...(id ? { id } : preset ? { preset } : {}),
    ...fields,
    ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
  };
}

export function ProviderEditor({
  provider,
  onDone,
}: {
  provider?: ProviderEntry;
  onDone: (id: string | null) => void;
}) {
  const presets = useAbacus((state) => state.presets);
  const saveProvider = useAbacus((state) => state.saveProvider);
  const removeProvider = useAbacus((state) => state.removeProvider);
  const openModelSwitcher = useAbacus((state) => state.openModelSwitcher);
  const refreshModels = useAbacus((state) => state.refreshModels);
  const only = useAbacus((state) => state.providers.length <= 1 && Boolean(provider?.active));
  const [form, setForm] = useState<ProviderForm>(() =>
    provider ? formFor(provider) : presets[0] ? formForPreset(presets[0]) : EMPTY_FORM,
  );
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const set = (field: keyof ProviderForm) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));
  const text = (field: keyof ProviderForm, placeholder?: string, mono = true) => (
    <Input
      value={form[field]}
      onChange={(event) => set(field)(event.target.value)}
      placeholder={placeholder}
      spellCheck={false}
      className={cn(mono && "font-mono text-ui-sm")}
    />
  );
  const preset = presets.find((entry) => entry.id === form.preset);

  const save = async () => {
    setBusy(true);
    const id = await saveProvider(providerDraft(form, provider?.id));
    setBusy(false);
    if (!id) return;
    onDone(id);
    void refreshModels({ provider: id, refresh: true });
  };

  const forgetKey = async () => {
    if (!provider) return;
    setBusy(true);
    await saveProvider({ id: provider.id, apiKey: "" });
    setBusy(false);
  };

  return (
    <form
      className="flex flex-col gap-4 bg-background/40 px-4 py-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {provider ? null : (
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Start from">
          {[...presets, null].map((entry) => {
            const id = entry?.id ?? "";
            return (
              <button
                key={id || "custom"}
                type="button"
                role="radio"
                aria-checked={form.preset === id}
                onClick={() => setForm(entry ? formForPreset(entry) : EMPTY_FORM)}
                className={cn(
                  "rounded-full border px-3 py-1 text-ui-sm text-foreground-subtle hover:text-foreground",
                  form.preset === id && "border-brand/60 bg-selected text-foreground",
                )}
              >
                {entry?.name ?? "Custom"}
              </button>
            );
          })}
        </div>
      )}
      {preset ? <p className="-mt-1 text-ui-sm text-foreground-subtlest">{preset.hint}</p> : null}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Name">{text("name", "My provider", false)}</Field>
        <Field label="Base URL">{text("baseUrl", "https://api.example.com/v1")}</Field>
        <Field
          label="API key"
          className={provider ? undefined : "col-span-2"}
          hint={
            provider
              ? `Now: ${provider.key}. Stored in credentials.toml; leave empty to keep.`
              : preset?.keyFound
                ? `${preset.keyVariable} is set, so this can stay empty.`
                : preset?.local
                  ? "Usually none for a local server."
                  : "Stored in credentials.toml, never echoed back."
          }
        >
          <Input
            type="password"
            value={form.apiKey}
            onChange={(event) => set("apiKey")(event.target.value)}
            placeholder={provider?.hasStoredKey ? "••••••••" : "Paste a key"}
            autoComplete="off"
            className="font-mono text-ui-sm"
          />
        </Field>
        {provider ? (
          <div className="flex flex-col justify-start gap-1.5">
            <span className="text-ui-sm text-foreground-subtle">Models</span>
            <Button
              type="button"
              variant="outline"
              onClick={() => openModelSwitcher(provider.id)}
              className="w-full justify-start gap-2"
            >
              <SearchIcon className="size-3.5" />
              Browse models
              {provider.modelCount !== null ? (
                <span className="ml-auto text-foreground-subtlest">{provider.modelCount}</span>
              ) : null}
            </Button>
          </div>
        ) : null}
      </div>

      <Advanced label="Advanced connection">
        <Field label="Protocol">
          <Select value={form.protocol} onValueChange={set("protocol")}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PROTOCOLS.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Environment variable" hint="Checked before stored credentials.">
          {text("apiKeyEnv", "PROVIDER_API_KEY")}
        </Field>
        <Field label="Auth header" hint="Where the key goes.">
          {text("authHeader", "Authorization")}
        </Field>
        <Field label="Auth format" hint="{key} is replaced by the key.">
          {text("authFormat", "Bearer {key}")}
        </Field>
        <Field
          label="Token command"
          hint="Prints a key each time one is needed."
          className="col-span-2"
        >
          {text("tokenCommand", "pass show api/provider")}
        </Field>
        <Field label="Extra headers" hint="Sent with every request." className="col-span-2">
          {text("headers", "HTTP-Referer: https://example.com; X-Title: abacus")}
        </Field>
        <Field label="Body overrides" hint="JSON merged into every request." className="col-span-2">
          {text("body", '{"store": false}')}
        </Field>
        <Field label="Removed fields" hint="Body fields this API rejects, comma separated.">
          {text("remove", "temperature, top_p")}
        </Field>
        <Field label="System prefix">{text("systemPrefix", "", false)}</Field>
        <Field label="Request URL" hint="Override the chat endpoint URL.">
          {text("requestUrl")}
        </Field>
        <Field label="Models URL" hint="Override the models list URL.">
          {text("modelsUrl")}
        </Field>
        <Field
          label="Extra models"
          hint="For an API with no /models endpoint, comma separated."
          className="col-span-2"
        >
          {text("models", "model-a, model-b")}
        </Field>
      </Advanced>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="lg" disabled={busy || !form.baseUrl.trim()}>
          {busy ? <LoaderCircleIcon className="animate-spin" /> : null}
          {provider ? "Save" : "Add provider"}
        </Button>
        <Button type="button" size="lg" variant="ghost" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <div className="flex-1" />
        {provider?.hasStoredKey ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => void forgetKey()}
            disabled={busy}
            className="text-foreground-subtle"
          >
            Forget stored key
          </Button>
        ) : null}
        {provider ? (
          confirmRemove ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setConfirmRemove(false)}
              >
                Keep
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() =>
                  void removeProvider(provider.id).finally(() => {
                    setConfirmRemove(false);
                    onDone(null);
                  })
                }
              >
                Confirm remove
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="ghost"
              disabled={only || busy}
              title={only ? "Add another provider before removing the active one" : undefined}
              onClick={() => setConfirmRemove(true)}
              className="text-destructive hover:text-destructive"
            >
              Remove provider
            </Button>
          )
        ) : null}
      </div>
    </form>
  );
}
