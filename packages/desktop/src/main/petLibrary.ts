// The pets there are: the built-in one, those in the app's pets folder, and
// those Codex keeps in ~/.codex/pets. A pet is a folder with a `pet.json` and
// a sprite sheet beside it. What a pet says about itself is a stranger's
// words: its texts are cut to size, its sheet has to be a picture of the
// right shape in the pet's own folder, and nothing in it is ever run.

import { mkdir, open, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { CatalogPet, Pet } from "@abacus/ui/bridge";
import { sheetVersion } from "@abacus/ui/pets";

export const BUILT_IN: Pet = {
  id: "bead",
  name: "Bead",
  description: "Slides along its rod while Abacus works.",
  author: "Empero",
  source: "builtin",
  version: 2,
};

const MAX_MANIFEST = 64 * 1024;
const MAX_SHEET = 12 * 1024 * 1024;
const MAX_POSTER = 400 * 1024;
const MAX_PREVIEW = 128 * 1024;
const CATALOG = "https://codex-pets.net";
const PAGE = 12;

type Bytes = Uint8Array<ArrayBuffer> | Buffer;

interface Manifest {
  id: string;
  name: string;
  description: string;
  author: string | null;
  sheet: string;
}

const text = (value: unknown, longest: number): string =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, longest) : "";

/** `value` as an id that is safe as a folder name; empty when nothing is left of it. */
export function petId(value: unknown): string {
  return text(value, 80)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** What a `pet.json` says, cleaned up; null when it does not describe a pet. */
export function readManifest(value: unknown, fallbackId = ""): Manifest | null {
  if (typeof value !== "object" || value === null) return null;
  const said = value as Record<string, unknown>;
  const id = petId(said.id) || petId(fallbackId);
  const sheet = said.spritesheetPath ?? "spritesheet.webp";
  if (!id || typeof sheet !== "string" || !/^(\.\/)?[\w .-]+\.(webp|png)$/i.test(sheet))
    return null;
  return {
    id,
    name: text(said.displayName, 60) || id,
    description: text(said.description, 200),
    author: text(said.ownerName, 60) || null,
    sheet: basename(sheet),
  };
}

/** The size and type a PNG or WebP says it has; null for anything else. */
export function pictureOf(
  bytes: Bytes,
): { type: "image/png" | "image/webp"; width: number; height: number } | null {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.length < 30) return null;
  if (data.readUInt32BE(0) === 0x89504e47 && data.toString("latin1", 12, 16) === "IHDR") {
    return { type: "image/png", width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  }
  if (data.toString("latin1", 0, 4) !== "RIFF" || data.toString("latin1", 8, 12) !== "WEBP") {
    return null;
  }
  const type = "image/webp";
  switch (data.toString("latin1", 12, 16)) {
    case "VP8X":
      return { type, width: data.readUIntLE(24, 3) + 1, height: data.readUIntLE(27, 3) + 1 };
    case "VP8L": {
      const bits = data.readUInt32LE(21);
      return { type, width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case "VP8 ":
      return {
        type,
        width: data.readUInt16LE(26) & 0x3fff,
        height: data.readUInt16LE(28) & 0x3fff,
      };
    default:
      return null;
  }
}

async function readAtMost(path: string, most: number): Promise<Buffer | null> {
  const info = await stat(path).catch(() => null);
  return info?.isFile() && info.size <= most ? readFile(path) : null;
}

/** A sheet as a data: URL with its version; null when it is not one. */
function sheetUrl(bytes: Bytes): { url: string; version: 1 | 2 } | null {
  const picture = pictureOf(bytes);
  const version = picture && sheetVersion(picture.width, picture.height);
  if (!picture || !version) return null;
  return { url: `data:${picture.type};base64,${Buffer.from(bytes).toString("base64")}`, version };
}

const NOT_A_SHEET =
  "its sprite sheet is not a 1536×1872 or 1536×2288 WebP or PNG picture of at most 12 MB";

export class PetLibrary {
  constructor(
    /** The app's own pets folder. */
    readonly folder: string,
    readonly codexFolder: string,
    readonly fetcher: typeof fetch = fetch,
    readonly localFolder: string | null = null,
  ) {}

  #roots(): readonly [string, Pet["source"]][] {
    const roots: [string, Pet["source"]][] = [[this.folder, "abacus"]];
    if (this.localFolder) roots.push([this.localFolder, "local"]);
    roots.push([this.codexFolder, "codex"]);
    return roots;
  }

  /** Every pet, the built-in one first, then by name. */
  async list(): Promise<Pet[]> {
    const pets = new Map<string, Pet>([[BUILT_IN.id, BUILT_IN]]);
    for (const [root, source] of this.#roots()) {
      const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
      const found = await Promise.all(
        entries
          .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
          .map((entry) => this.#inspect(join(root, entry.name))),
      );
      for (const item of found) {
        if (!item || pets.has(item.manifest.id)) continue;
        const { id, name, description, author } = item.manifest;
        pets.set(id, {
          id,
          name,
          description,
          author,
          source,
          version: item.version,
          preview: item.preview,
        });
      }
    }
    const [builtIn, ...others] = pets.values();
    return [builtIn!, ...others.sort((a, b) => a.name.localeCompare(b.name))];
  }

  async #inspect(
    folder: string,
  ): Promise<{ manifest: Manifest; version: 1 | 2; preview: string | null } | null> {
    const manifest = await this.#read(folder);
    if (!manifest) return null;
    const version = await sheetVersionIn(folder, manifest);
    if (!version) return null;
    const preview = await readPosterUrl(folder);
    return { manifest, version, preview };
  }

  async #read(folder: string): Promise<Manifest | null> {
    try {
      const bytes = await readAtMost(join(folder, "pet.json"), MAX_MANIFEST);
      return bytes && readManifest(JSON.parse(bytes.toString("utf8")), basename(folder));
    } catch {
      return null;
    }
  }

  /** The folder `id` lives in; null for the built-in pet and one that is gone. */
  async #folderOf(id: string): Promise<{ folder: string; manifest: Manifest } | null> {
    for (const [root] of this.#roots()) {
      for (const entry of await readdir(root).catch(() => [])) {
        const folder = join(root, entry);
        const manifest = await this.#read(folder);
        if (manifest?.id === id) return { folder, manifest };
      }
    }
    return null;
  }

  /** The sheet of the pet `id`; null for the built-in one, and for one that will not load. */
  async sheet(id: string): Promise<{ url: string; version: 1 | 2 } | null> {
    if (id === BUILT_IN.id) return null;
    const found = await this.#folderOf(id);
    const bytes = found && (await sheetIn(found.folder, found.manifest));
    return bytes ? sheetUrl(bytes) : null;
  }

  /** Validated sheet file path and metadata without loading multi-MB bytes into Main RAM. */
  async sheetFile(id: string): Promise<{ path: string; version: 1 | 2; mtimeMs: number } | null> {
    if (id === BUILT_IN.id) return null;
    const found = await this.#folderOf(id);
    if (!found) return null;
    const path = await resolveInsideFolder(found.folder, found.manifest.sheet);
    if (!path) return null;
    const version = await sheetVersionIn(found.folder, found.manifest);
    if (!version) return null;
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) return null;
    return { path, version, mtimeMs: info.mtimeMs };
  }

  /** Copy the pet in `folder` into the app's own; its id. */
  async importFrom(folder: string): Promise<string> {
    const manifest = await this.#read(folder);
    if (!manifest) throw new Error("that folder has no pet.json that describes a pet");
    const bytes = await sheetIn(folder, manifest);
    if (!bytes) throw new Error(NOT_A_SHEET);
    const poster = await readPosterBytes(folder);
    return this.#keep(manifest, bytes, poster);
  }

  async remove(id: string): Promise<void> {
    // Only from the app's folder: Codex's and ~/.abacus/pets are the user's own.
    if (!petId(id) || petId(id) !== id) return;
    for (const entry of await readdir(this.folder).catch(() => [])) {
      const folder = join(this.folder, entry);
      const manifest = await this.#read(folder);
      if (manifest?.id === id) {
        await rm(folder, { recursive: true, force: true });
        return;
      }
    }
    await rm(join(this.folder, id), { recursive: true, force: true });
  }

  /** A page of the online catalog, with a still picture of each pet. */
  async catalog(page: number, search: string): Promise<{ pets: CatalogPet[]; pages: number }> {
    const query = new URLSearchParams({
      page: String(Math.max(1, Math.trunc(page) || 1)),
      pageSize: String(PAGE),
      sort: "popular",
    });
    if (search.trim()) query.set("q", search.trim().slice(0, 80));
    const answer = await this.#fetchJson(`${CATALOG}/api/pets?${query}`);
    const { pets, totalPages } = answer as { pets?: unknown; totalPages?: unknown };
    const installed = new Set((await this.list()).map((pet) => pet.id));
    const listed = (Array.isArray(pets) ? pets : []).slice(0, PAGE).flatMap((entry: unknown) => {
      const manifest = readManifest(entry);
      return manifest ? [{ manifest, poster: (entry as { posterUrl?: unknown }).posterUrl }] : [];
    });
    return {
      pages: typeof totalPages === "number" ? Math.max(1, Math.trunc(totalPages)) : 1,
      pets: await Promise.all(
        listed.map(async ({ manifest: { id, name, description, author }, poster }) => {
          const bytes = await this.#fetchBytes(poster, MAX_POSTER).catch(() => null);
          const picture = bytes && pictureOf(bytes);
          return {
            id,
            name,
            description,
            author,
            picture: picture
              ? `data:${picture.type};base64,${Buffer.from(bytes).toString("base64")}`
              : null,
            installed: installed.has(id),
          };
        }),
      ),
    };
  }

  /** Fetch the catalog's pet `id` into the app's folder; its id. */
  async install(id: string): Promise<string> {
    if (!petId(id) || petId(id) !== id) throw new Error("there is no such pet");
    const { pet } = (await this.#fetchJson(`${CATALOG}/api/pets/${id}`)) as { pet?: unknown };
    const manifest = readManifest(pet);
    if (!manifest || manifest.id !== id) throw new Error("the catalog has no such pet");
    const data = pet as { spritesheetUrl?: unknown; posterUrl?: unknown };
    const bytes = await this.#fetchBytes(data.spritesheetUrl, MAX_SHEET);
    if (!sheetUrl(bytes)) throw new Error(NOT_A_SHEET);
    const poster = await this.#fetchBytes(data.posterUrl, MAX_POSTER).catch(() => null);
    return this.#keep(manifest, bytes, poster && pictureOf(poster) ? poster : null);
  }

  async #keep(manifest: Manifest, bytes: Bytes, poster: Bytes | null = null): Promise<string> {
    if (manifest.id === BUILT_IN.id) throw new Error("the built-in pet already has that name");
    const folder = join(this.folder, manifest.id);
    await rm(folder, { recursive: true, force: true });
    await mkdir(folder, { recursive: true });
    const sheet = `spritesheet.${pictureOf(bytes)?.type === "image/png" ? "png" : "webp"}`;
    await writeFile(join(folder, sheet), bytes);
    const posterType = poster ? pictureOf(poster)?.type : null;
    if (poster && posterType) {
      await writeFile(
        join(folder, `poster.${posterType === "image/png" ? "png" : "webp"}`),
        poster,
      );
    }
    const kept = {
      id: manifest.id,
      displayName: manifest.name,
      description: manifest.description,
      ownerName: manifest.author ?? undefined,
      spritesheetPath: sheet,
    };
    await writeFile(join(folder, "pet.json"), JSON.stringify(kept, null, 2));
    return manifest.id;
  }

  async #fetchJson(url: string): Promise<unknown> {
    return JSON.parse(Buffer.from(await this.#fetchBytes(url, 1024 * 1024)).toString("utf8"));
  }

  /** What the catalog serves at `url`: only its own host, and at most `most` bytes. */
  async #fetchBytes(url: unknown, most: number): Promise<Bytes> {
    if (typeof url !== "string" || new URL(url, CATALOG).origin !== CATALOG) {
      throw new Error("the catalog pointed somewhere else");
    }
    const answer = await this.fetcher(new URL(url, CATALOG), {
      headers: { "user-agent": "abacus-desktop" },
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    if (!answer.ok || !answer.body) throw new Error(`the catalog answered ${answer.status}`);
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of answer.body) {
      size += part.byteLength;
      if (size > most) throw new Error("the catalog sent more than a pet needs");
      parts.push(part);
    }
    return Buffer.concat(parts);
  }
}

function normalizeRealPath(value: string): string {
  const stripped = value.startsWith("\\\\?\\") ? value.slice(4) : value;
  return process.platform === "win32" ? stripped.toLowerCase() : stripped;
}

async function resolveInsideFolder(folder: string, filename: string): Promise<string | null> {
  const path = await realpath(join(folder, filename)).catch(() => null);
  const root = await realpath(folder).catch(() => null);
  if (!path || !root) return null;
  return normalizeRealPath(dirname(path)) === normalizeRealPath(root) ? path : null;
}

/** Fast header check for `list()` without reading up to 12 MB per pet. */
async function sheetVersionIn(folder: string, manifest: Manifest): Promise<1 | 2 | null> {
  const path = await resolveInsideFolder(folder, manifest.sheet);
  if (!path) return null;
  const info = await stat(path).catch(() => null);
  if (!info?.isFile() || info.size < 30 || info.size > MAX_SHEET) return null;
  const handle = await open(path, "r").catch(() => null);
  if (!handle) return null;
  try {
    const head = Buffer.alloc(64);
    const { bytesRead } = await handle.read(head, 0, 64, 0);
    const picture = pictureOf(head.subarray(0, bytesRead));
    return picture ? sheetVersion(picture.width, picture.height) : null;
  } finally {
    await handle.close().catch(() => {});
  }
}

async function readPosterBytes(folder: string): Promise<Buffer | null> {
  for (const name of ["poster.webp", "poster.png"]) {
    const path = await resolveInsideFolder(folder, name);
    if (!path) continue;
    const bytes = await readAtMost(path, MAX_POSTER);
    if (bytes && pictureOf(bytes)) return bytes;
  }
  return null;
}

async function readPosterUrl(folder: string): Promise<string | null> {
  for (const name of ["poster.webp", "poster.png"]) {
    const path = await resolveInsideFolder(folder, name);
    if (!path) continue;
    const bytes = await readAtMost(path, MAX_PREVIEW);
    const picture = bytes && pictureOf(bytes);
    if (bytes && picture) {
      return `data:${picture.type};base64,${bytes.toString("base64")}`;
    }
  }
  return null;
}

/** The sheet beside `manifest`, if it is one; a link out of the pet's folder is not followed. */
async function sheetIn(folder: string, manifest: Manifest): Promise<Buffer | null> {
  const path = await resolveInsideFolder(folder, manifest.sheet);
  if (!path) return null;
  const bytes = await readAtMost(path, MAX_SHEET);
  return bytes && sheetUrl(bytes) ? bytes : null;
}
