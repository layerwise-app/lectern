import type { PictureInfo, Pictures, Treatment } from '~/engine/types';
import { pictureRefs } from '~/engine/parse';
import { myPictures } from './api.functions';
import { idb } from './idb';
import { cleanSvg } from './importers';
import { limits, megabytes } from './limits';
import { samplePictures } from './samples';
import { createStore } from './store';
import { luminanceGrid, treatmentKey } from './treat';

/** Sizes and tones of every known picture; `version` changes when one arrives. */
export const pictureStore = createStore<{ infos: Pictures; version: number }>({ infos: samplePictures, version: 0 });

/** Where pictures that are not in this browser come from. */
let source: ((hash: string) => string) | null = null;
export const setPictureSource = (fn: typeof source) => {
  source = fn;
};

export const isSample = (ref: string) => ref in samplePictures;
export const isHash = (ref: string) => /^[0-9a-f]{32}$/.test(ref);

let bumping = 0;
/** Pictures often arrive together; they are drawn together too. */
const bump = () => {
  bumping ||= window.setTimeout(() => {
    bumping = 0;
    pictureStore.set({ version: pictureStore.get().version + 1 });
  }, 50);
};

export function addInfos(more: Pictures) {
  pictureStore.set({ infos: { ...pictureStore.get().infos, ...more }, version: pictureStore.get().version + 1 });
}

const blobs = new Map<string, Promise<Blob | null>>();

async function svgToPng(svg: string, max: number): Promise<{ blob: Blob; w: number; h: number }> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w0 = img.naturalWidth || 1200;
    const h0 = img.naturalHeight || 900;
    const k = max / Math.max(w0, h0);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w0 * k);
    canvas.height = Math.round(h0 * k);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('This SVG could not be drawn.');
    return { blob, w: canvas.width, h: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The picture as it was added, wherever it is kept. */
export function pictureBlob(ref: string): Promise<Blob | null> {
  let p = blobs.get(ref);
  if (!p) {
    p = (async () => {
      if (isSample(ref)) {
        const drawing = samplePictures[ref]!.drawing;
        const r = await fetch(drawing ? `/drawings/${ref}.svg` : `/photos/${ref}.webp`);
        if (!r.ok) return null;
        return drawing ? (await svgToPng(await r.text(), 1280)).blob : r.blob();
      }
      if (!isHash(ref)) return null;
      const local = await idb.picture(ref).catch(() => undefined);
      if (local) return local.blob;
      if (!source) return null;
      const r = await fetch(source(ref));
      if (!r.ok) return null;
      const blob = await r.blob();
      const info = pictureStore.get().infos[ref];
      if (info && source(ref).startsWith('/api/pictures/')) await idb.putPicture({ hash: ref, blob, type: blob.type, w: info.w, h: info.h, lum: info.lum, addedAt: Date.now() }).catch(() => undefined);
      return blob;
    })().catch(() => null);
    blobs.set(ref, p);
    // A failed download is tried again next time.
    void p.then((b) => b ?? blobs.delete(ref));
  }
  return p;
}

let worker: Worker | null = null;
let jobs = 0;
const waiting = new Map<number, { ok: (b: Blob) => void; fail: (e: Error) => void }>();

function treat(blob: Blob, t: Treatment, drawing: boolean, max: number): Promise<Blob> {
  worker ??= (() => {
    const w = new Worker(new URL('../workers/picture.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ id: number; blob?: Blob; error?: string }>) => {
      const j = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.blob) j?.ok(e.data.blob);
      else j?.fail(new Error(e.data.error));
    };
    return w;
  })();
  const id = ++jobs;
  return new Promise((ok, fail) => {
    waiting.set(id, { ok, fail });
    worker!.postMessage({ id, blob, treat: t, drawing, max });
  });
}

const urls = new Map<string, string | null>();

/**
 * Address of a picture in a theme's treatment. Undefined while it is being
 * made; the store's version changes when it is ready.
 */
export function pictureUrl(item: { ref: string; treat: Treatment }, small = false): string | undefined {
  const info = pictureStore.get().infos[item.ref];
  const plain = item.treat.kind === 'color' && !info?.drawing;
  if (isSample(item.ref) && plain) return `/photos/${item.ref}${small ? '-800' : ''}.webp`;
  const key = `${item.ref}|${plain ? '' : treatmentKey(item.treat, !!info?.drawing)}`;
  const hit = urls.get(key);
  if (hit !== undefined) return hit ?? undefined;
  if (typeof window === 'undefined' || (!info && !isHash(item.ref))) return undefined;
  urls.set(key, null);
  void (async () => {
    const blob = await pictureBlob(item.ref);
    if (!blob) {
      setTimeout(() => urls.delete(key), 15000);
      return;
    }
    const done = plain ? blob : await treat(blob, item.treat, !!info?.drawing, 1600);
    urls.set(key, URL.createObjectURL(done));
    bump();
  })().catch(() => urls.delete(key));
  return undefined;
}

/** Waits until every picture on these scenes can be shown. */
export async function picturesReady(items: { ref: string; treat: Treatment }[], ms = 4000): Promise<void> {
  const until = Date.now() + ms;
  while (items.some((i) => pictureStore.get().infos[i.ref] && !pictureUrl(i)) && Date.now() < until) await new Promise((r) => setTimeout(r, 40));
}

/** Finds sizes for the pictures in a deck: in this browser first, then the account. */
export async function loadInfos(text: string, signedIn: boolean): Promise<void> {
  const known = pictureStore.get().infos;
  const missing = pictureRefs(text).filter((r) => isHash(r) && !known[r]);
  if (!missing.length) return;
  const found: Record<string, PictureInfo> = {};
  for (const hash of missing) {
    const p = await idb.picture(hash).catch(() => undefined);
    if (p) found[hash] = { w: p.w, h: p.h, lum: p.lum };
  }
  const left = missing.filter((h) => !found[h]);
  if (left.length && signedIn) for (const p of await myPictures({ data: { hashes: left } }).catch(() => [])) found[p.hash] = { w: p.w, h: p.h, lum: p.lum };
  if (Object.keys(found).length) addInfos(found);
}

const hashOf = async (blob: Blob) => {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  return Array.from(d.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
};

/**
 * Adds a picture file. It is drawn again at a sensible size, which also drops
 * the camera's location data and anything hidden in the file.
 */
export async function addPicture(file: Blob & { name?: string }): Promise<string> {
  if (file.size > limits.pictureBytes) throw new Error(`This picture is ${megabytes(file.size)}. The limit is ${megabytes(limits.pictureBytes)}.`);
  let src: Blob = file;
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name ?? '')) {
    const svg = cleanSvg(await file.text());
    if (!svg) throw new Error('This SVG has nothing in it that can be drawn.');
    src = (await svgToPng(svg, 2000)).blob;
  }
  const bmp = await createImageBitmap(src).catch(() => {
    throw new Error('This file is not a picture this browser can read. Use JPEG, PNG, WebP, or SVG.');
  });
  const k = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k));
  const h = Math.max(1, Math.round(bmp.height * k));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const encode = (type: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  let blob = await encode('image/webp', 0.88);
  // Safari writes PNG when it cannot write WebP; JPEG is far smaller.
  if (blob?.type !== 'image/webp') blob = await encode('image/jpeg', 0.88);
  if (!blob) throw new Error('This picture could not be saved.');
  const tiny = document.createElement('canvas');
  tiny.width = tiny.height = 16;
  const g = tiny.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, 0, 0, 16, 16);
  const lum = luminanceGrid(g.getImageData(0, 0, 16, 16).data);
  const hash = await hashOf(blob);
  await idb.putPicture({ hash, blob, type: blob.type, w, h, lum, addedAt: Date.now() });
  blobs.set(hash, Promise.resolve(blob));
  addInfos({ [hash]: { w, h, lum } });
  return hash;
}

/** Puts back a picture from a Markdown file under the name the deck uses. */
export async function restorePicture(ref: string, url: string): Promise<string> {
  if (isSample(ref)) return ref;
  const blob = await (await fetch(url)).blob();
  if (isHash(ref) && (await hashOf(blob)) === ref) {
    const bmp = await createImageBitmap(blob);
    const tiny = document.createElement('canvas');
    tiny.width = tiny.height = 16;
    const g = tiny.getContext('2d')!;
    g.drawImage(bmp, 0, 0, 16, 16);
    const lum = luminanceGrid(g.getImageData(0, 0, 16, 16).data);
    await idb.putPicture({ hash: ref, blob, type: blob.type, w: bmp.width, h: bmp.height, lum, addedAt: Date.now() });
    blobs.set(ref, Promise.resolve(blob));
    addInfos({ [ref]: { w: bmp.width, h: bmp.height, lum } });
    return ref;
  }
  return addPicture(blob);
}

export const dataUrl = async (ref: string): Promise<string | null> => {
  const blob = await pictureBlob(ref);
  if (!blob) return null;
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error('This picture could not be read.'));
    r.readAsDataURL(blob);
  });
};
