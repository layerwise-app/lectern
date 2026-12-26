import type { Item, Scene, TextItem } from '~/engine/types';
import { paintPicture, type Studio } from './pictures';

/** Draws items on a canvas, for PNG files and for charts in PowerPoint. */
export async function paint(g: OffscreenCanvasRenderingContext2D, items: Item[], studio: Studio): Promise<void> {
  for (const i of items) {
    if (i.t === 'rect') {
      g.fillStyle = i.fill;
      g.fillRect(i.x, i.y, i.w, i.h);
    } else if (i.t === 'path') {
      g.save();
      g.translate(i.x, i.y);
      const p = new Path2D(i.d);
      if (i.fill) {
        g.fillStyle = i.fill;
        g.fill(p);
      }
      if (i.stroke && i.sw) {
        g.strokeStyle = i.stroke;
        g.lineWidth = i.sw;
        g.setLineDash(i.dash ? i.dash.split(/[ ,]+/).map(Number) : []);
        g.stroke(p);
      }
      g.restore();
    } else if (i.t === 'image') {
      const bmp = await studio.bitmap(i);
      if (bmp) paintPicture(g, i, bmp);
    } else paintText(g, i);
  }
}

export function paintText(g: OffscreenCanvasRenderingContext2D, i: TextItem): void {
  g.textBaseline = 'alphabetic';
  g.fontKerning = 'normal';
  const spaced = 'letterSpacing' in g;
  for (const l of i.lines)
    for (const r of l.runs) {
      g.font = `${i.size}px '${r.face}', sans-serif`;
      g.fillStyle = r.color;
      if (spaced) g.letterSpacing = `${i.track * i.size}px`;
      g.fillText(r.text, l.x + r.x, l.y);
      if (r.href) g.fillRect(l.x + r.x, l.y + i.size * 0.12, g.measureText(r.text).width, Math.max(1, i.size * 0.05));
    }
}

export async function scenePng(scene: Scene, studio: Studio, k = 1): Promise<Blob> {
  const canvas = new OffscreenCanvas(scene.w * k, scene.h * k);
  const g = canvas.getContext('2d')!;
  g.scale(k, k);
  g.fillStyle = scene.bg;
  g.fillRect(0, 0, scene.w, scene.h);
  await paint(g, scene.items, studio);
  return canvas.convertToBlob({ type: 'image/png' });
}

/** Some items on a clear ground, cut to their edges. */
export async function itemsPng(items: Item[], studio: Studio, k = 2): Promise<{ x: number; y: number; w: number; h: number; blob: Blob } | null> {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const i of items) {
    const pad = i.t === 'path' ? (i.sw ?? 0) + 2 : i.t === 'text' ? i.size * 0.35 : 0;
    const left = i.t === 'text' ? Math.min(...i.lines.map((l) => l.x)) : i.x;
    const right = i.t === 'text' ? Math.max(...i.lines.map((l) => l.x + l.w)) : i.x + i.w;
    x0 = Math.min(x0, left - pad);
    y0 = Math.min(y0, i.y - pad);
    x1 = Math.max(x1, right + pad);
    y1 = Math.max(y1, i.y + i.h + pad);
  }
  if (!(x1 > x0)) return null;
  x0 = Math.floor(x0);
  y0 = Math.floor(y0);
  const w = Math.ceil(x1 - x0);
  const h = Math.ceil(y1 - y0);
  const canvas = new OffscreenCanvas(w * k, h * k);
  const g = canvas.getContext('2d')!;
  g.scale(k, k);
  g.translate(-x0, -y0);
  await paint(g, items, studio);
  return { x: x0, y: y0, w, h, blob: await canvas.convertToBlob({ type: 'image/png' }) };
}

export const facesIn = (scenes: Scene[]): string[] => [...new Set(scenes.flatMap((s) => s.items.flatMap((i) => (i.t === 'text' ? i.lines.flatMap((l) => l.runs.map((r) => r.face)) : []))))];
