// Collapsible per-model Advanced overrides (context window, max output tokens,
// tool-call format, and OpenRouter-only upstream routing + allow fallbacks).

import { useEffect, useState } from "react";
import { ChevronRightIcon, LoaderCircleIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible.js";
import { Input } from "@/components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { useAbacus } from "../context.js";
import { isOpenRouterProvider, parseTokens, splitRef, tokensLabel } from "../models.js";
import { Field } from "./Form.js";

const TOGGLE: { value: "on" | "off"; label: string }[] = [
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];

export function AdvancedOverridesSection({ modelRef }: { modelRef: string }) {
  const models = useAbacus((state) => state.models);
  const providers = useAbacus((state) => state.providers);
  const modelOverrides = useAbacus((state) => state.modelOverrides);
  const toolFormatChoices = useAbacus((state) => state.toolFormatChoices);
  const saveModelOverrides = useAbacus((state) => state.saveModelOverrides);

  const entry = models.find((m) => m.id === modelRef);
  const current = modelOverrides[modelRef] ?? entry?.overrides ?? {};
  const { provider: providerId } = splitRef(modelRef);
  const provider = providers.find((p) => p.id === providerId);
  const isOpenRouter = isOpenRouterProvider(providerId, provider?.baseUrl);

  const [open, setOpen] = useState(false);
  const [context, setContext] = useState(
    current.context_window ? String(current.context_window) : "",
  );
  const [maxOutput, setMaxOutput] = useState(
    current.max_output_tokens ? String(current.max_output_tokens) : "",
  );
  const [toolFormat, setToolFormat] = useState(current.tool_format ?? "auto");
  const [upstreams, setUpstreams] = useState((current.upstreams ?? []).join(", "));
  const [allowFallbacks, setAllowFallbacks] = useState(current.allow_fallbacks ?? true);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setContext(current.context_window ? String(current.context_window) : "");
    setMaxOutput(current.max_output_tokens ? String(current.max_output_tokens) : "");
    setToolFormat(current.tool_format ?? "auto");
    setUpstreams((current.upstreams ?? []).join(", "));
    setAllowFallbacks(current.allow_fallbacks ?? true);
  }, [
    current.context_window,
    current.max_output_tokens,
    current.tool_format,
    current.upstreams,
    current.allow_fallbacks,
  ]);

  const hasAnyOverride = Boolean(
    current.context_window ||
    current.max_output_tokens ||
    (current.tool_format && current.tool_format !== "auto") ||
    (current.upstreams && current.upstreams.length > 0) ||
    current.allow_fallbacks === false,
  );

  const save = async () => {
    const parsedContext = parseTokens(context);
    const parsedOutput = parseTokens(maxOutput);
    if (parsedContext === null || parsedOutput === null) {
      setProblem("Token counts must be numbers like 128000, 128k, 1m, or empty for auto.");
      return;
    }
    setProblem(null);
    setBusy(true);
    await saveModelOverrides({
      model: modelRef,
      contextWindow: parsedContext === "" ? null : parsedContext,
      maxOutputTokens: parsedOutput === "" ? null : parsedOutput,
      toolFormat: toolFormat === "auto" ? null : toolFormat,
      ...(isOpenRouter ? { upstreams, allowFallbacks } : {}),
    });
    setBusy(false);
  };

  const resetAll = async () => {
    setProblem(null);
    setBusy(true);
    await saveModelOverrides({
      model: modelRef,
      contextWindow: null,
      maxOutputTokens: null,
      toolFormat: null,
      ...(isOpenRouter ? { upstreams: [], allowFallbacks: true } : {}),
    });
    setBusy(false);
  };

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-xl border bg-card">
      <CollapsibleTrigger className="flex w-full items-center gap-2 px-4 py-3 text-left text-ui-sm text-foreground-subtle hover:text-foreground">
        <ChevronRightIcon
          className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")}
        />
        <span className="min-w-0 flex-1 truncate">
          Advanced overrides for <span className="font-mono text-foreground">{modelRef}</span>
        </span>
        {hasAnyOverride ? (
          <span className="rounded-full bg-selected px-2 py-px text-[11px] text-foreground-subtle">
            customized
          </span>
        ) : null}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <form
          className="flex flex-col gap-4 border-t px-4 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="grid grid-cols-3 gap-3">
            <Field label="Context window">
              <Input
                value={context}
                onChange={(event) => setContext(event.target.value)}
                placeholder={
                  entry?.contextLength ? `Auto (${tokensLabel(entry.contextLength)})` : "Auto"
                }
                spellCheck={false}
                className="font-mono text-ui-sm"
              />
            </Field>
            <Field label="Max output tokens">
              <Input
                value={maxOutput}
                onChange={(event) => setMaxOutput(event.target.value)}
                placeholder={
                  entry?.maxOutputTokens ? `Auto (${tokensLabel(entry.maxOutputTokens)})` : "Auto"
                }
                spellCheck={false}
                className="font-mono text-ui-sm"
              />
            </Field>
            <Field label="Tool-call format">
              <Select value={toolFormat} onValueChange={setToolFormat}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {toolFormatChoices.map((fmt) => (
                    <SelectItem key={fmt} value={fmt}>
                      {fmt === "auto" ? "Auto" : fmt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          {isOpenRouter ? (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 border-t pt-3">
              <Field
                label="OpenRouter upstream routing"
                hint="Preferred upstream providers, comma separated (most preferred first)."
              >
                <Input
                  value={upstreams}
                  onChange={(event) => setUpstreams(event.target.value)}
                  placeholder="Anthropic, Amazon Bedrock"
                  spellCheck={false}
                  className="font-mono text-ui-sm"
                />
              </Field>
              <Field label="Allow fallbacks">
                <div className="flex rounded-lg bg-background p-0.5" role="radiogroup">
                  {TOGGLE.map(({ value, label }) => {
                    const checked = (allowFallbacks ? "on" : "off") === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        onClick={() => setAllowFallbacks(value === "on")}
                        className={cn(
                          "rounded-md px-3 py-1 text-ui-sm text-foreground-subtle hover:text-foreground",
                          checked && "bg-card-selected text-foreground shadow-sm",
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </Field>
            </div>
          ) : null}

          {problem ? <p className="text-ui-sm text-destructive">{problem}</p> : null}

          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? <LoaderCircleIcon className="animate-spin" /> : null}
              Save overrides
            </Button>
            {hasAnyOverride ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => void resetAll()}
                className="text-foreground-subtle"
              >
                Reset to auto
              </Button>
            ) : null}
          </div>
        </form>
      </CollapsibleContent>
    </Collapsible>
  );
}
