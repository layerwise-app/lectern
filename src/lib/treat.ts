import type { Treatment } from '~/engine/types';

/** Pixel work that makes a picture belong to a theme. Runs in workers. */

type RGB = [number, number, number];
const rgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum = (d: Uint8ClampedArray, i: number) => (d[i]! * 0.299 + d[i + 1]! * 0.587 + d[i + 2]! * 0.114) / 255;
const curve = (v: number, k: number) => {
  const c = Math.min(1, Math.max(0, (v - 0.5) * k + 0.5));
  return c * c * (3 - 2 * c);
};

export const treatmentKey = (t: Treatment, drawing: boolean) => (drawing ? `d${t.dark}${t.light}${t.accent}` : t.kind === 'color' ? 'color' : t.kind === 'mono' ? 'mono' : `${t.kind}${t.dark}${t.light}`);

export function treatPixels(data: Uint8ClampedArray, w: number, h: number, t: Treatment, drawing: boolean): void {
  const dark = rgb(t.dark);
  const light = rgb(t.light);
  if (drawing) {
    // Black lines take the ink, red marks take the accent, white takes paper.
    const accent = rgb(t.accent);
    const pale = t.light;
    const paper = mixTo(rgb(pale), [255, 255, 255], luminanceOf(pale) > 0.5 ? 0.72 : 0);
    for (let i = 0; i < data.length; i += 4) {
      const [r, g] = [data[i]! / 255, data[i + 1]! / 255];
      const red = Math.max(0, r - g);
      for (let k = 0; k < 3; k++) {
        const base = dark[k]! + (paper[k]! - dark[k]!) * g;
        data[i + k] = base * (1 - red) + accent[k]! * red + (dark[k]! - base) * 0;
      }
    }
    return;
  }
  switch (t.kind) {
    case 'color':
      return;
    case 'mono':
      for (let i = 0; i < data.length; i += 4) {
        const v = curve(lum(data, i), 1.35) * 255;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v * 0.985;
      }
      return;
    case 'duotone':
      for (let i = 0; i < data.length; i += 4) {
        const v = curve(lum(data, i), 1.15);
        for (let k = 0; k < 3; k++) data[i + k] = dark[k]! + (light[k]! - dark[k]!) * v;
      }
      return;
    case 'scan': {
      // Horizontal lines that swell where the picture is bright.
      const pitch = Math.max(5, Math.round(w / 260));
      for (let y = 0; y < h; y++) {
        const d = Math.abs(((y % pitch) + 0.5) / pitch - 0.5) * 2;
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const v = curve(lum(data, i), 1.1);
          const on = Math.min(1, Math.max(0, (v * 1.15 - d) * 3 + 0.5));
          const m = v * 0.42 + on * 0.5;
          for (let k = 0; k < 3; k++) data[i + k] = dark[k]! + (light[k]! - dark[k]!) * Math.min(1, m);
        }
      }
      return;
    }
    case 'halftone': {
      // Dots on a grid turned 45 degrees, sized by the tone under them.
      const cell = Math.max(7, w / 150);
      const src = new Float32Array(w * h);
      for (let i = 0; i < src.length; i++) src[i] = curve(lum(data, i * 4), 1.25);
      const s = Math.SQRT1_2;
      const at = (x: number, y: number) => src[Math.min(h - 1, Math.max(0, y | 0)) * w + Math.min(w - 1, Math.max(0, x | 0))]!;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const u = ((x + y) * s) / cell;
          const v = ((y - x) * s) / cell;
          const cu = Math.floor(u) + 0.5;
          const cv = Math.floor(v) + 0.5;
          const cx = (cu - cv) * s * cell;
          const cy = (cu + cv) * s * cell;
          const tone = 1 - at(cx, cy);
          const r = Math.sqrt(tone) * 0.78;
          const dist = Math.hypot(u - cu, v - cv);
          const on = Math.min(1, Math.max(0, (r - dist) * cell * 0.9 + 0.5));
          const i = (y * w + x) * 4;
          for (let k = 0; k < 3; k++) data[i + k] = light[k]! + (dark[k]! - light[k]!) * on;
        }
    }
  }
}

const luminanceOf = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return (r * 0.299 + g * 0.587 + b * 0.114) / 255;
};
const mixTo = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((k) => a[k]! + (b[k]! - a[k]!) * t) as RGB;

/** 16 x 16 grid of luminance the engine uses to place words on photos. */
export function luminanceGrid(data: Uint8ClampedArray): string {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  let out = '';
  for (let i = 0; i < 256; i++) {
    const l = 0.2126 * lin(data[i * 4]! / 255) + 0.7152 * lin(data[i * 4 + 1]! / 255) + 0.0722 * lin(data[i * 4 + 2]! / 255);
    out += String(Math.round(l * 99)).padStart(2, '0');
  }
  return out;
}

/** Draws, treats, and encodes a picture. Needs OffscreenCanvas. */
export async function treatBlob(blob: Blob, t: Treatment, drawing: boolean, max: number): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k));
  const h = Math.max(1, Math.round(bmp.height * k));
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const px = g.getImageData(0, 0, w, h);
  treatPixels(px.data, w, h, t, drawing);
  g.putImageData(px, 0, 0);
  return drawing ? canvas.convertToBlob({ type: 'image/png' }) : canvas.convertToBlob({ type: 'image/webp', quality: 0.86 });
}
