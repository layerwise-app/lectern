import type { PictureInfo, Pictures, Treatment } from '~/engine/types';
import { pictureRefs } from '~/engine/parse';
import { myPictures } from './api.functions';
import { idb } from './idb';
import { cleanSvg } from './importers';
import { limits, megabytes } from './limits';
import { samplePictures } from './samples';
import { createStore } from './store';
import { luminanceGrid, SMALL, treatmentKey } from './treat';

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

type Job = { id: number; key: string; blob: Blob; treat: Treatment; drawing: boolean; max: number; grid: string };
type Hand = { worker: Worker; busy: number };

let jobs = 0;
let pumping = 0;
const hands: Hand[] = [];
const queue: Job[] = [];
const waiting = new Map<number, { ok: (b: Blob) => void; fail: (e: Error) => void }>();

/** Pictures that someone is looking at right now, still in their plain form. */
function awaited(): Set<string> {
  const keys = new Set<string>();
  for (const el of document.querySelectorAll<HTMLElement>('[data-wait]')) {
    const r = el.getBoundingClientRect();
    if (r.width && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth) keys.add(el.dataset.wait!);
  }
  return keys;
}

function hire(): Hand {
  const hand: Hand = { worker: new Worker(new URL('../workers/picture.worker.ts', import.meta.url), { type: 'module' }), busy: 0 };
  const settle = (blob?: Blob, error?: string) => {
    const j = waiting.get(hand.busy);
    waiting.delete(hand.busy);
    hand.busy = 0;
    if (blob) j?.ok(blob);
    else j?.fail(new Error(error ?? 'The picture could not be drawn.'));
    pump();
  };
  hand.worker.onmessage = (e: MessageEvent<{ blob?: Blob; error?: string }>) => settle(e.data.blob, e.data.error);
  hand.worker.onerror = () => settle();
  hands.push(hand);
  return hand;
}

/** Hands out work: what is on screen first, then the rest in order. */
function pump(): void {
  if (!queue.length) return;
  const most = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
  let seen: Set<string> | null = null;
  while (queue.length) {
    const hand = hands.find((h) => !h.busy) ?? (hands.length < most ? hire() : null);
    if (!hand) return;
    seen ??= awaited();
    const [job] = queue.splice(Math.max(0, queue.findIndex((j) => seen!.has(j.key))), 1);
    hand.busy = job!.id;
    hand.worker.postMessage(job);
  }
}

function treat(key: string, blob: Blob, t: Treatment, drawing: boolean, max: number, grid: string): Promise<Blob> {
  const id = ++jobs;
  return new Promise((ok, fail) => {
    waiting.set(id, { ok, fail });
    queue.push({ id, key, blob, treat: t, drawing, max, grid });
    // By then the slides that asked are on the page, so their order is known.
    pumping ||= window.setTimeout(() => {
      pumping = 0;
      pump();
    }, 24);
  });
}

const urls = new Map<string, string | null>();

const isPlain = (item: { ref: string; treat: Treatment }) => item.treat.kind === 'color' && !pictureStore.get().infos[item.ref]?.drawing;
const keyOf = (item: { ref: string; treat: Treatment }, small: boolean) => {
  const drawing = !!pictureStore.get().infos[item.ref]?.drawing;
  return `${item.ref}|${isPlain(item) ? '' : treatmentKey(item.treat, drawing) + (small && !drawing ? '|small' : '')}`;
};

/**
 * What to show while a picture is being made: its small version if there is
 * one, or the picture as it was added, to be toned in the theme's colors.
 */
export function plainPicture(item: { ref: string; treat: Treatment }, small = false): { url: string; key: string; toned: boolean } | undefined {
  const info = pictureStore.get().infos[item.ref];
  if (isPlain(item)) return undefined;
  const key = keyOf(item, small);
  const done = urls.get(keyOf(item, true));
  if (done) return { url: done, key, toned: true };
  if (isSample(item.ref)) return { url: info?.drawing ? `/drawings/${item.ref}.svg` : `/photos/${item.ref}-800.webp`, key, toned: false };
  const url = pictureUrl({ ref: item.ref, treat: { ...item.treat, kind: 'color' } });
  return url && !info?.drawing ? { url, key, toned: false } : undefined;
}

/** The sample's own small file, so a thumbnail does not unpack the large one. */
const smallBlob = async (ref: string) => {
  const r = isSample(ref) ? await fetch(`/photos/${ref}-800.webp`).catch(() => null) : null;
  return r?.ok ? r.blob() : pictureBlob(ref);
};

/**
 * Address of a picture in a theme's treatment. Undefined while it is being
 * made; the store's version changes when it is ready.
 */
export function pictureUrl(item: { ref: string; treat: Treatment }, small = false): string | undefined {
  const info = pictureStore.get().infos[item.ref];
  const plain = isPlain(item);
  if (isSample(item.ref) && plain) return `/photos/${item.ref}${small ? '-800' : ''}.webp`;
  const key = keyOf(item, small);
  const hit = urls.get(key);
  if (hit !== undefined) return hit ?? undefined;
  if (typeof window === 'undefined' || (!info && !isHash(item.ref))) return undefined;
  urls.set(key, null);
  const tiny = key.endsWith('|small');
  void (async () => {
    const blob = await (tiny ? smallBlob(item.ref) : pictureBlob(item.ref));
    if (!blob) {
      setTimeout(() => urls.delete(key), 15000);
      return;
    }
    const done = plain ? blob : await treat(key, blob, item.treat, !!info?.drawing, tiny ? SMALL : 1600, info?.lum ?? '');
    const url = URL.createObjectURL(done);
    // Unpacked before it is swapped in, so the slide never blinks.
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => undefined);
    urls.set(key, url);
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
