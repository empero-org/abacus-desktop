// The picture behind the conversation. IndexedDB keeps it, scaled down once,
// because it is too big for localStorage and every window shares it there.

import { changeAppearance } from "./appearance.js";

const DATABASE = "abacus";
const STORE = "pictures";
const PICTURE = "wallpaper";

/** The longest side kept: enough for a 1440p window, a tenth of a phone photo. */
const LONGEST = 2560;

/** What the picker takes: what Chromium decodes, without SVG, which has no size of its own. */
export const WALLPAPER_TYPES = "image/png,image/jpeg,image/webp,image/avif,image/gif,image/bmp";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("the picture store did not open"));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  act: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = act(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () =>
        reject(transaction.error ?? new Error("the picture could not be kept"));
    });
  } finally {
    database.close();
  }
}

export async function readWallpaper(): Promise<Blob | null> {
  const picture: unknown = await withStore("readonly", (store) => store.get(PICTURE));
  return picture instanceof Blob ? picture : null;
}

/** The size a picture is kept at: never larger than it is. */
export function fitted(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, LONGEST / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Put `file` behind the conversation; rejects when it is not a picture. */
export async function setWallpaper(file: Blob): Promise<void> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("that file is not a picture this window can show");
  });
  const { width, height } = fitted(bitmap.width, bitmap.height);
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const picture = await canvas.convertToBlob({ type: "image/webp", quality: 0.86 });
  await withStore("readwrite", (store) => store.put(picture, PICTURE));
  changeAppearance({ wallpaper: String(Date.now()) });
}

export async function removeWallpaper(): Promise<void> {
  changeAppearance({ wallpaper: null });
  await withStore("readwrite", (store) => store.delete(PICTURE));
}
