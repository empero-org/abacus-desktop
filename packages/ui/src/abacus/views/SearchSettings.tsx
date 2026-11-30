// Settings → Search tab: web search toggle, backend selector, SearXNG URL,
// and API key environment variable name.

import { useAbacus } from "../context.js";
import type { SearchBackend } from "../protocol.js";
import { ConfigTextInput, Row, Section, Segmented, TOGGLE } from "./SettingsParts.js";

const SEARCH_BACKENDS: { value: SearchBackend; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "searxng", label: "SearXNG" },
  { value: "brave", label: "Brave" },
  { value: "firecrawl", label: "Firecrawl" },
];

function validateSearxngUrl(trimmed: string): string | null {
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    return "Must start with http:// or https://";
  }
  return null;
}

export function SearchTab() {
  const ready = useAbacus((state) => state.phase === "ready");
  const search = useAbacus((state) => state.search);
  const writeConfigValue = useAbacus((state) => state.writeConfigValue);

  if (!ready) {
    return (
      <Section title="Web search" hint="Open a project to configure web search tools.">
        <div className="px-4 py-3.5 text-ui-sm text-foreground-subtlest">No project open.</div>
      </Section>
    );
  }

  const showSearxngUrl = search.backend === "auto" || search.backend === "searxng";

  return (
    <Section
      title="Web search"
      hint="Configure how abacus searches the web. Saved to [search] in ~/.abacus/config.toml."
    >
      <Row
        label="Web search"
        hint="Offer web search and page-fetch tools to the model when answering questions."
      >
        <Segmented
          value={search.enabled ? "on" : "off"}
          options={TOGGLE}
          onChange={(value) => void writeConfigValue("search_enabled", value === "on")}
        />
      </Row>
      <Row
        label="Search backend"
        hint="Auto picks the first configured engine (SearXNG, Brave, or Firecrawl) and falls back gracefully."
      >
        <Segmented
          value={search.backend}
          options={SEARCH_BACKENDS}
          onChange={(backend) => void writeConfigValue("search_backend", backend)}
        />
      </Row>
      {showSearxngUrl ? (
        <Row
          label="SearXNG URL"
          hint={
            <>
              Base URL of your SearXNG instance with <code className="font-mono">json</code> format
              enabled.
            </>
          }
        >
          <ConfigTextInput
            value={search.instance_url}
            placeholder="http://localhost:8888"
            label="SearXNG URL"
            validate={validateSearxngUrl}
            onCommit={(next) => writeConfigValue("search_instance_url", next)}
          />
        </Row>
      ) : null}
      <Row
        label="Search key variable"
        hint="Environment variable holding your search API key. Leave blank for each engine's default."
      >
        <ConfigTextInput
          value={search.api_key_env}
          placeholder="BRAVE_API_KEY / FIRECRAWL_API_KEY"
          label="Search key variable"
          onCommit={(next) => writeConfigValue("search_api_key_env", next)}
        />
      </Row>
    </Section>
  );
}
