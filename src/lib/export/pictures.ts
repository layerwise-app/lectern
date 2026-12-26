import type { Item, Pictures } from '~/engine/types';
import { treatBlob, treatmentKey } from '../treat';

export type ImageItem = Extract<Item, { t: 'image' }>;
export type Sources = Record<string, Blob>;

/** Treated pictures, made once per look. */
export function studio(sources: Sources, infos: Pictures) {
  const made = new Map<string, Promise<ImageBitmap | null>>();
  const blobs = new Map<string, Promise<Blob | null>>();
  const keyOf = (i: ImageItem) => `${i.ref}|${treatmentKey(i.treat, !!infos[i.ref]?.drawing)}`;
  const blobOf = (i: ImageItem): Promise<Blob | null> => {
    const key = keyOf(i);
    let p = blobs.get(key);
    if (!p) {
      const src = sources[i.ref];
      const drawing = !!infos[i.ref]?.drawing;
      p = !src ? Promise.resolve(null) : i.treat.kind === 'color' && !drawing ? Promise.resolve(src) : treatBlob(src, i.treat, drawing, 2000, infos[i.ref]?.lum ?? '');
      blobs.set(key, p);
    }
    return p;
  };
  return {
    keyOf,
    blobOf,
    bitmap(i: ImageItem): Promise<ImageBitmap | null> {
      const key = keyOf(i);
      let p = made.get(key);
      if (!p) {
        p = blobOf(i).then((b) => (b ? createImageBitmap(b) : null));
        made.set(key, p);
      }
      return p;
    },
    /** The picture exactly as the slide shows it: cut, clipped, and shaded. */
    async cut(i: ImageItem, k = 1.25): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: 'image/png' | 'image/jpeg' } | null> {
      const bmp = await this.bitmap(i);
      if (!bmp) return null;
      const canvas = new OffscreenCanvas(Math.max(1, Math.round(i.w * k)), Math.max(1, Math.round(i.h * k)));
      const g = canvas.getContext('2d')!;
      g.scale(canvas.width / i.w, canvas.height / i.h);
      paintPicture(g, { ...i, x: 0, y: 0 }, bmp);
      const type = i.clip || i.fit === 'contain' ? 'image/png' : 'image/jpeg';
      const blob = await canvas.convertToBlob({ type, quality: 0.88 });
      return { bytes: new Uint8Array(await blob.arrayBuffer()), type };
    }
  };
}
export type Studio = ReturnType<typeof studio>;

export function paintPicture(g: OffscreenCanvasRenderingContext2D, i: ImageItem, bmp: ImageBitmap): void {
  g.save();
  g.translate(i.x, i.y);
  g.beginPath();
  if (i.clip) {
    i.clip.forEach((p, n) => (n ? g.lineTo(p[0] * i.w, p[1] * i.h) : g.moveTo(p[0] * i.w, p[1] * i.h)));
    g.closePath();
  } else g.rect(0, 0, i.w, i.h);
  g.clip();
  g.imageSmoothingQuality = 'high';
  const k = (i.fit === 'contain' ? Math.min : Math.max)(i.w / bmp.width, i.h / bmp.height);
  const w = bmp.width * k;
  const h = bmp.height * k;
  g.drawImage(bmp, (i.w - w) * i.fx, (i.h - h) * i.fy, w, h);
  if (i.shade && i.shade.alpha > 0) {
    g.globalAlpha = i.shade.alpha;
    g.fillStyle = i.shade.color;
    g.fillRect(0, 0, i.w, i.h);
  }
  g.restore();
}
