// Shared building blocks for Settings tabs: Section card, Row, Segmented
// control, On/Off toggle options, and ConfigTextInput with inline save/error feedback.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckIcon, type SunIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { Input } from "@/components/ui/input.js";

export const TOGGLE: { value: "on" | "off"; label: string }[] = [
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];

export function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="abacus-label">{title}</h2>
        {hint ? <p className="text-ui-sm text-foreground-subtlest">{hint}</p> : null}
      </div>
      <div className="flex flex-col divide-y rounded-xl border bg-card">{children}</div>
    </section>
  );
}

export function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-6 px-4 py-3.5">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-ui-base">{label}</span>
        {hint ? <span className="text-ui-sm text-foreground-subtlest">{hint}</span> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T;
  options: { value: T; label: string; icon?: typeof SunIcon }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex rounded-lg bg-background p-0.5" role="radiogroup">
      {options.map(({ value: option, label, icon: Icon }) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          disabled={disabled}
          onClick={() => onChange(option)}
          className={cn(
            "flex items-center gap-1.5 rounded-md px-3 py-1 text-ui-sm text-foreground-subtle transition-colors hover:text-foreground disabled:opacity-50",
            option === value && "bg-card-selected text-foreground shadow-sm",
          )}
        >
          {Icon ? <Icon className="size-3.5" /> : null}
          {label}
        </button>
      ))}
    </div>
  );
}

export function ConfigTextInput({
  value,
  placeholder,
  label,
  disabled,
  validate,
  onCommit,
}: {
  value: string | null;
  placeholder: string;
  label: string;
  disabled?: boolean;
  validate?: (trimmed: string) => string | null;
  onCommit: (next: string | null) => Promise<boolean>;
}) {
  const savedValue = value ?? "";
  const [text, setText] = useState(savedValue);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [errorText, setErrorText] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setText(savedValue);
  }, [savedValue]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const commit = async () => {
    const trimmed = text.trim();
    if (trimmed === savedValue.trim()) {
      setErrorText(null);
      if (status === "error") setStatus("idle");
      return;
    }
    const problem = trimmed && validate ? validate(trimmed) : null;
    if (problem) {
      setErrorText(problem);
      setStatus("error");
      return;
    }
    setErrorText(null);
    const ok = await onCommit(trimmed ? trimmed : null);
    if (ok) {
      setStatus("saved");
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setStatus("idle"), 1600);
    } else {
      setStatus("error");
      setErrorText("Could not save setting.");
    }
  };

  return (
    <div className="flex w-64 flex-col items-end gap-1">
      <div className="relative w-full">
        <Input
          value={text}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={status === "error"}
          spellCheck={false}
          className={cn("font-mono text-ui-sm", status === "saved" && "pr-8")}
          onChange={(event) => {
            setText(event.target.value);
            if (status !== "idle") {
              setStatus("idle");
              setErrorText(null);
            }
          }}
          onBlur={() => void commit()}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              event.stopPropagation();
              setText(savedValue);
              setStatus("idle");
              setErrorText(null);
            }
          }}
        />
        {status === "saved" ? (
          <CheckIcon
            className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-brand"
            aria-label="Saved"
          />
        ) : null}
      </div>
      {errorText ? (
        <span className="text-right text-[11px] text-destructive">{errorText}</span>
      ) : null}
    </div>
  );
}
