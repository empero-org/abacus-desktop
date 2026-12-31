// What the pet shows of every window's app servers together: one waiting for
// the person comes first, then one working, then how the last turn ended,
// for a few seconds.

import type { PetView } from "@abacus/ui/bridge";
import type { ForwardedFrame } from "./appServer.js";

export type Mood = PetView["mood"];

/** How long a finished turn is celebrated, or a failed one mourned. */
export const AFTERWARDS_MS = 4_000;

/** Requests the person answers; the app answers the others itself. */
const asksPerson = (method: string) =>
  method === "tool/requestUserInput" || method.endsWith("/requestApproval");

export class PetMood {
  readonly #working = new Set<number>();
  /** The open requests of each server, by server. */
  readonly #asked = new Map<number, Set<string | number>>();
  #after: Mood | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly changed: (mood: Mood) => void) {}

  get mood(): Mood {
    if (this.#asked.size > 0) return "waiting";
    if (this.#working.size > 0) return "working";
    return this.#after ?? "idle";
  }

  hear(server: number, frame: ForwardedFrame): void {
    this.#update(() => {
      if (frame.kind === "request") {
        if (!asksPerson(frame.method)) return;
        const asked = this.#asked.get(server) ?? new Set();
        this.#asked.set(server, asked.add(frame.id));
      } else if (frame.method === "turn/started") {
        this.#clearAfter();
        this.#working.add(server);
      } else if (frame.method === "turn/completed") {
        const { status, continues } = (frame.params ?? {}) as {
          status?: string;
          continues?: boolean;
        };
        this.#working.delete(server);
        this.#asked.delete(server);
        // A goal's next turn follows straight on: nothing ended yet.
        if (continues) return;
        this.#clearAfter();
        if (status === "completed") this.#afterwards("done");
        else if (status === "failed") this.#afterwards("failed");
      }
    });
  }

  answered(server: number, id: string | number): void {
    this.#update(() => {
      const asked = this.#asked.get(server);
      asked?.delete(id);
      if (asked?.size === 0) this.#asked.delete(server);
    });
  }

  /** The server stopped, whatever it was doing. */
  gone(server: number): void {
    this.#update(() => {
      this.#working.delete(server);
      this.#asked.delete(server);
    });
  }

  dispose(): void {
    this.#clearAfter();
    this.#working.clear();
    this.#asked.clear();
  }

  #clearAfter(): void {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    this.#after = null;
  }

  #afterwards(mood: Mood): void {
    this.#clearAfter();
    this.#after = mood;
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#update(() => (this.#after = null));
    }, AFTERWARDS_MS);
  }

  #update(change: () => void): void {
    const before = this.mood;
    change();
    if (this.mood !== before) this.changed(this.mood);
  }
}
