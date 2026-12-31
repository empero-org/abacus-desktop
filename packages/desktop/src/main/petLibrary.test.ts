import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUILT_IN, petId, PetLibrary, pictureOf, readManifest } from "./petLibrary.js";

/** Enough of a PNG for its size to be read. */
function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(40);
  bytes.writeUInt32BE(0x89504e47, 0);
  bytes.write("IHDR", 12, "latin1");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

function webp(kind: "VP8X" | "VP8L", width: number, height: number): Buffer {
  const bytes = Buffer.alloc(40);
  bytes.write("RIFF", 0, "latin1");
  bytes.write(`WEBP${kind}`, 8, "latin1");
  if (kind === "VP8X") {
    bytes.writeUIntLE(width - 1, 24, 3);
    bytes.writeUIntLE(height - 1, 27, 3);
  } else {
    bytes.writeUInt32LE((width - 1) | ((height - 1) << 14), 21);
  }
  return bytes;
}

describe("the pet library", () => {
  let root: string;
  let own: string;
  let codex: string;
  const pet = (folder: string, id: string, sheet = png(1536, 1872), extra = {}) => {
    mkdirSync(join(folder, id), { recursive: true });
    writeFileSync(join(folder, id, "spritesheet.png"), sheet);
    const manifest = { id, displayName: id.toUpperCase(), spritesheetPath: "spritesheet.png" };
    writeFileSync(join(folder, id, "pet.json"), JSON.stringify({ ...manifest, ...extra }));
  };
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "pets-"));
    own = join(root, "own");
    codex = join(root, "codex");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("reads the size of each kind of sheet", () => {
    expect(pictureOf(png(1536, 1872))).toEqual({ type: "image/png", width: 1536, height: 1872 });
    for (const kind of ["VP8X", "VP8L"] as const) {
      expect(pictureOf(webp(kind, 1536, 2288))).toMatchObject({ width: 1536, height: 2288 });
    }
    expect(pictureOf(Buffer.from("<svg onload=alert(1)></svg>".padEnd(64)))).toBeNull();
  });

  it("takes only a sheet beside the manifest, and ids that are folder names", () => {
    expect(petId("../../Etc Passwd")).toBe("etc-passwd");
    for (const sheet of ["../x.webp", "/etc/x.png", "a/b.webp", "x.svg", 7]) {
      expect(readManifest({ id: "x", spritesheetPath: sheet })).toBeNull();
    }
    expect(readManifest({ id: "x", displayName: "a\nb".repeat(99) })?.name.length).toBe(60);
  });

  it("lists the built-in pet first, then both folders by name, each id once", async () => {
    pet(own, "zoe");
    pet(own, "ada");
    pet(codex, "ada");
    pet(codex, "max");
    mkdirSync(join(own, "broken"));
    writeFileSync(join(own, "broken", "pet.json"), "{");
    const listed = await new PetLibrary(own, codex).list();
    expect(listed.map((one) => `${one.id}:${one.source}`)).toEqual([
      `${BUILT_IN.id}:builtin`,
      "ada:abacus",
      "max:codex",
      "zoe:abacus",
    ]);
  });

  it("does not follow a sheet out of the pet's folder, or take another shape", async () => {
    pet(own, "wide", png(4000, 4000));
    mkdirSync(join(own, "sly"), { recursive: true });
    writeFileSync(join(root, "secret.png"), png(1536, 1872));
    symlinkSync(join(root, "secret.png"), join(own, "sly", "spritesheet.png"));
    writeFileSync(join(own, "sly", "pet.json"), '{"spritesheetPath":"spritesheet.png"}');
    const library = new PetLibrary(own, codex);
    expect(await library.sheet("wide")).toBeNull();
    expect(await library.sheet("sly")).toBeNull();
    pet(own, "fine");
    expect((await library.sheet("fine"))?.version).toBe(1);
  });

  it("imports a copy, and removes only its own", async () => {
    pet(join(root, "elsewhere"), "kit");
    pet(codex, "max");
    const library = new PetLibrary(own, codex);
    expect(await library.importFrom(join(root, "elsewhere", "kit"))).toBe("kit");
    rmSync(join(root, "elsewhere"), { recursive: true });
    expect((await library.sheet("kit"))?.version).toBe(1);
    await library.remove("max");
    await library.remove("../codex/max");
    await library.remove("kit");
    expect((await library.list()).map((one) => one.id)).toEqual([BUILT_IN.id, "max"]);
    await expect(library.importFrom(root)).rejects.toThrow("no pet.json");
  });

  it("installs from the catalog, and from nowhere the catalog points to", async () => {
    const answers: Record<string, () => Response> = {
      "https://codex-pets.net/api/pets/guga": () =>
        Response.json({ pet: { id: "guga", spritesheetUrl: "/assets/guga.png", ownerName: "C" } }),
      "https://codex-pets.net/assets/guga.png": () => new Response(new Uint8Array(png(1536, 2288))),
      "https://codex-pets.net/api/pets/sly": () =>
        Response.json({ pet: { id: "sly", spritesheetUrl: "http://127.0.0.1:1/x.png" } }),
    };
    const fetcher = vi.fn(async (url: string | URL | Request) => answers[String(url)]!());
    const library = new PetLibrary(own, codex, fetcher as typeof fetch);
    expect(await library.install("guga")).toBe("guga");
    expect((await library.sheet("guga"))?.version).toBe(2);
    expect(JSON.parse(readFileSync(join(own, "guga", "pet.json"), "utf8")).ownerName).toBe("C");
    await expect(library.install("sly")).rejects.toThrow("somewhere else");
    await expect(library.install("../x")).rejects.toThrow("no such pet");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("discovers local ~/.abacus/pets, skips broken sheets, reads previews, and removes by manifest id", async () => {
    const local = join(root, "local");
    pet(local, "yuki", png(1536, 2288));
    writeFileSync(join(local, "yuki", "poster.webp"), webp("VP8X", 192, 208));
    pet(own, "broken", png(400, 400));
    mkdirSync(join(own, "renamed-folder"), { recursive: true });
    writeFileSync(join(own, "renamed-folder", "spritesheet.png"), png(1536, 1872));
    writeFileSync(
      join(own, "renamed-folder", "pet.json"),
      JSON.stringify({
        id: "actual-id",
        displayName: "Actual",
        spritesheetPath: "spritesheet.png",
      }),
    );

    const library = new PetLibrary(own, codex, fetch, local);
    const listed = await library.list();
    expect(listed.map((one) => `${one.id}:${one.source}`)).toEqual([
      `${BUILT_IN.id}:builtin`,
      "actual-id:abacus",
      "yuki:local",
    ]);
    expect(listed.find((one) => one.id === "yuki")?.version).toBe(2);
    expect(listed.find((one) => one.id === "yuki")?.preview).toMatch(/^data:image\/webp;base64,/);

    const fileMeta = await library.sheetFile("yuki");
    expect(fileMeta?.version).toBe(2);
    expect(fileMeta?.path).toContain("spritesheet.png");
    expect(await library.sheetFile("bead")).toBeNull();
    expect(await library.sheetFile("broken")).toBeNull();

    await library.remove("actual-id");
    expect((await library.list()).map((one) => one.id)).toEqual([BUILT_IN.id, "yuki"]);
  });
});
