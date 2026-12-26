import { curve, expose, exposure, MONO_CONTRAST, toLinear } from '~/engine/tone';
import type { Treatment } from '~/engine/types';

/** Pixel work that makes a picture belong to a theme. Runs in workers. */

type RGB = [number, number, number];
const rgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum = (d: Uint8ClampedArray, i: number) => (d[i]! * 0.299 + d[i + 1]! * 0.587 + d[i + 2]! * 0.114) / 255;

export const treatmentKey = (t: Treatment, drawing: boolean) => (drawing ? `d${t.dark}${t.light}${t.accent}` : t.kind === 'color' ? 'color' : t.kind === 'mono' ? 'mono' : `${t.kind}${t.dark}${t.light}`);

export function treatPixels(data: Uint8ClampedArray, w: number, h: number, t: Treatment, drawing: boolean, grid: string, small = false): void {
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
        data[i + k] = base * (1 - red) + accent[k]! * red;
      }
    }
    return;
  }
  if (t.kind === 'color') return;
  const e = exposure(grid);
  const tones = new Float32Array(w * h);
  for (let i = 0; i < tones.length; i++) tones[i] = expose(lum(data, i * 4), e);
  if (t.kind === 'mono') {
    for (let i = 0; i < tones.length; i++) {
      const v = curve(tones[i]!, MONO_CONTRAST) * 255;
      data[i * 4] = v;
      data[i * 4 + 1] = v;
      data[i * 4 + 2] = v * 0.985;
    }
    return;
  }
  // 2 inks hold fewer tones, so shapes are set off from what is around them.
  separate(tones, w, h, t.kind === 'duotone' ? 0.25 : 0.6);
  const ink = (i: number, v: number) => {
    for (let k = 0; k < 3; k++) data[i * 4 + k] = dark[k]! + (light[k]! - dark[k]!) * v;
  };
  if (small && t.kind !== 'duotone') {
    // Lines and dots are too fine to see here, and would shimmer. Their tone is the same.
    for (let i = 0; i < tones.length; i++) ink(i, t.kind === 'scan' ? tones[i]! * 0.92 : tones[i]!);
  } else if (t.kind === 'duotone') {
    for (let i = 0; i < tones.length; i++) ink(i, curve(tones[i]!, 1.05));
  } else if (t.kind === 'scan') {
    // Horizontal lines that swell where the picture is bright.
    const pitch = Math.max(5, Math.round(Math.max(w, h) / 260));
    for (let y = 0; y < h; y++) {
      const d = Math.abs(((y % pitch) + 0.5) / pitch - 0.5) * 2;
      for (let x = 0; x < w; x++) {
        const v = tones[y * w + x]!;
        const on = Math.min(1, Math.max(0, (v * 1.15 - d) * 3 + 0.5));
        ink(y * w + x, Math.min(1, v * 0.6 + on * 0.36));
      }
    }
  } else {
    // Dots on a grid turned 45 degrees, sized by the tone under them.
    const cell = Math.max(6, Math.max(w, h) / 215);
    const s = Math.SQRT1_2;
    const at = (x: number, y: number) => tones[Math.min(h - 1, Math.max(0, y | 0)) * w + Math.min(w - 1, Math.max(0, x | 0))]!;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const u = ((x + y) * s) / cell;
        const v = ((y - x) * s) / cell;
        const cu = Math.floor(u) + 0.5;
        const cv = Math.floor(v) + 0.5;
        const tone = 1 - at((cu - cv) * s * cell, (cu + cv) * s * cell);
        // Dots cover as much paper as the tone asks for; past 3 quarters they join.
        const r = tone < 0.7 ? Math.sqrt(tone / Math.PI) : 0.472 + ((tone - 0.7) / 0.3) * 0.25;
        const on = Math.min(1, Math.max(0, (r - Math.hypot(u - cu, v - cv)) * cell * 0.9 + 0.5));
        ink(y * w + x, 1 - on);
      }
  }
}

/** Raises local contrast: each tone moves away from the average around it. */
function separate(tones: Float32Array, w: number, h: number, amount: number): void {
  const r = Math.max(4, Math.round(w / 28));
  const sums = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += tones[y * w + x]!;
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1]! + row;
    }
  }
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const mean = (sums[y1 * (w + 1) + x1]! - sums[y0 * (w + 1) + x1]! - sums[y1 * (w + 1) + x0]! + sums[y0 * (w + 1) + x0]!) / ((y1 - y0) * (x1 - x0));
      const i = y * w + x;
      tones[i] = Math.min(1, Math.max(0, tones[i]! + (tones[i]! - mean) * amount));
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
  let out = '';
  for (let i = 0; i < 256; i++) {
    const l = 0.2126 * toLinear(data[i * 4]! / 255) + 0.7152 * toLinear(data[i * 4 + 1]! / 255) + 0.0722 * toLinear(data[i * 4 + 2]! / 255);
    out += String(Math.round(l * 99)).padStart(2, '0');
  }
  return out;
}

/** The longest side of a picture in the strip and on the shelf. */
export const SMALL = 640;

/** Draws, treats, and encodes a picture. Needs OffscreenCanvas. */
export async function treatBlob(blob: Blob, t: Treatment, drawing: boolean, max: number, grid: string, small = false): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k));
  const h = Math.max(1, Math.round(bmp.height * k));
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const px = g.getImageData(0, 0, w, h);
  treatPixels(px.data, w, h, t, drawing, grid, small);
  g.putImageData(px, 0, 0);
  return drawing ? canvas.convertToBlob({ type: 'image/png' }) : canvas.convertToBlob({ type: 'image/webp', quality: 0.86 });
}
