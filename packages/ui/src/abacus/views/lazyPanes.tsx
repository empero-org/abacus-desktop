// The code editor and the terminal are a third of the app's script and shut
// when a window opens, so they load after it is up: a moment later on their
// own, so opening one is instant, or at once when asked for sooner.

import { lazy, Suspense, type ComponentProps } from "react";

const code = () => import("./CodePane.js");
const terminal = () => import("./TerminalPane.js");

const Code = lazy(async () => ({ default: (await code()).CodePane }));
const Terminal = lazy(async () => ({ default: (await terminal()).TerminalPane }));
const View = lazy(async () => ({ default: (await terminal()).TerminalView }));

/** Load them while nothing else is going on. */
export function warmPanes(): void {
  requestIdleCallback(() => void Promise.allSettled([code(), terminal()]), { timeout: 5000 });
}

export const CodePane = (props: ComponentProps<typeof Code>) => (
  <Suspense fallback={<div className="min-w-0 flex-1" />}>
    <Code {...props} />
  </Suspense>
);

export const TerminalPane = (props: ComponentProps<typeof Terminal>) => (
  <Suspense fallback={null}>
    <Terminal {...props} />
  </Suspense>
);

export const TerminalView = (props: ComponentProps<typeof View>) => (
  <Suspense fallback={null}>
    <View {...props} />
  </Suspense>
);
