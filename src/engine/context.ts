import { contrast, mix, readable } from './color';
import { widthEm } from './measure';
import { moveItem, setText, type SetText, type TextStyle } from './text';
import type { FontSet, Inline, Item, Palette, Pictures, Theme } from './types';

export type Box = { x: number; y: number; w: number; h: number };

/** A group of set items: positioned from a box's top left corner. */
export type Set = { items: Item[]; h: number; size: number; widows?: number; broken?: boolean };

export type Ctx = {
  th: Theme;
  f: FontSet;
  pal: Palette;
  W: number;
  H: number;
  /** Tall pages stack what wide pages put side by side. */
  tall: boolean;
  k: number;
  area: Box;
  pics: Pictures;
  title: string;
  index: number;
  count: number;
};

export const MIN = 24;
export const SIZES = [112, 98, 84, 72, 64, 56, 50, 46, 42, 38, 35, 32, 30, 28, 26, 24];

export function palette(g: { bg: string; ink: string; accent: string; panel: string }): Palette {
  const ink = readable(g.ink, g.bg, 7);
  const on = contrast(ink, g.panel) >= contrast(g.bg, g.panel) ? ink : g.bg;
  return {
    bg: g.bg,
    ink,
    soft: readable(mix(ink, g.bg, 0.3), g.bg, 4.6),
    rule: ink,
    accent: g.accent,
    // A pale accent darkened until it reads turns to mud; plain ink is better.
    accentText: contrast(g.accent, g.bg) < 2.2 ? ink : readable(g.accent, g.bg, 4.6),
    panel: g.panel,
    onPanel: readable(on, g.panel, 4.6)
  };
}

/** The same theme on another ground, such as a colored panel. */
export const onGround = (c: Ctx, bg: string, ink: string): Ctx => ({
  ...c,
  pal: palette({
    bg,
    ink,
    accent: contrast(c.pal.accent, bg) > 1.6 ? c.pal.accent : ink,
    panel: mix(bg, ink, 0.14)
  })
});

export const bodyStyle = (c: Ctx, size: number, over: Partial<TextStyle> = {}): TextStyle => ({
  face: c.f.text,
  bold: c.f.bold,
  italic: c.f.italic,
  code: c.f.code,
  size,
  lh: c.th.body.lh,
  color: c.pal.ink,
  on: c.pal.bg,
  whole: size > MIN,
  ...over
});

export const labelStyle = (c: Ctx, over: Partial<TextStyle> = {}): TextStyle => ({
  face: c.f.label,
  code: c.f.code,
  size: c.th.label.size,
  lh: 1.25,
  track: c.th.label.track,
  caps: c.th.label.caps,
  color: c.pal.soft,
  on: c.pal.bg,
  role: 'label',
  ...over
});

export const displayStyle = (c: Ctx, size: number, over: Partial<TextStyle> = {}): TextStyle => ({
  face: c.f.display,
  size,
  lh: size < 80 ? Math.max(1.06, c.th.title.lh) : c.th.title.lh,
  track: c.th.title.track * Math.min(1, size / 110),
  caps: c.th.title.caps,
  color: c.pal.ink,
  on: c.pal.bg,
  balance: true,
  whole: true,
  role: 'title',
  align: c.th.title.align,
  ...over
});

export const put = <T extends Item>(item: T, x: number, y: number): T => moveItem(item, x, y);

export const place = (s: Set, x: number, y: number): Item[] => s.items.map((i) => moveItem(i, x, y));

export const rect = (x: number, y: number, w: number, h: number, fill: string, chart = false): Item => ({
  t: 'rect',
  x,
  y,
  w,
  h,
  fill,
  ...(chart ? { chart } : {})
});

export const path = (x: number, y: number, w: number, h: number, d: string, o: { fill?: string; stroke?: string; sw?: number; dash?: string; chart?: boolean; panel?: boolean }): Item => ({
  t: 'path',
  x,
  y,
  w,
  h,
  d,
  ...o
});

export const n1 = (v: number) => Math.round(v * 10) / 10;

export const circle = (cx: number, cy: number, r: number, o: { fill?: string; stroke?: string; sw?: number; chart?: boolean }): Item =>
  path(cx - r, cy - r, r * 2, r * 2, `M0 ${n1(r)}A${n1(r)} ${n1(r)} 0 1 1 ${n1(r * 2)} ${n1(r)}A${n1(r)} ${n1(r)} 0 1 1 0 ${n1(r)}Z`, o);

export const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, sw: number, chart = false, dash?: string): Item =>
  path(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1), `M${n1(x1 - Math.min(x1, x2))} ${n1(y1 - Math.min(y1, y2))}L${n1(x2 - Math.min(x1, x2))} ${n1(y2 - Math.min(y1, y2))}`, { stroke, sw, chart, ...(dash ? { dash } : {}) });

/** Vertical room between stacked blocks at a body size. */
export const gapOf = (size: number) => Math.round(size * 0.85 + 6);

export function stackText(parts: (SetText | null)[], gap: number): Set | null {
  const items: Item[] = [];
  let y = 0;
  let size = 0;
  let widows = 0;
  let broken = false;
  for (const p of parts) {
    if (!p) return null;
    if (items.length) y += gap;
    items.push(put(p, 0, y));
    y += p.h;
    size = Math.max(size, p.size);
    if (p.widow) widows++;
    if (p.broken) broken = true;
  }
  return { items, h: y, size, widows, broken };
}

const TITLE_STEPS = [520, 460, 400, 350, 310, 275, 245, 220, 200, 184, 168, 154, 140, 128, 118, 108, 98, 90, 82, 75, 68, 62, 56, 52, 48, 44, 40, 36, 32];

/** Largest heading that fits the box; null when even the smallest does not. */
export function fitTitle(c: Ctx, inl: Inline[], w: number, h: number, max: number, o: { min?: number; lines?: number; style?: Partial<TextStyle>; justify?: boolean } = {}): Set | null {
  const min = o.min ?? 40;
  if (o.justify ?? c.th.title.justify) return woodType(c, inl, w, h, max, min, o.style);
  for (const size of TITLE_STEPS) {
    if (size > max || size < min) continue;
    const t = setText(inl, w, displayStyle(c, size, { ...o.style, maxLines: o.lines ?? 5 }));
    if (t && t.h <= h) return { items: [t], h: t.h, size, widows: t.widow ? 1 : 0 };
  }
  const t = setText(inl, w, displayStyle(c, min, { ...o.style, whole: false }));
  return t && t.h <= h ? { items: [t], h: t.h, size: min, broken: t.broken } : null;
}

/** Each line is scaled to the full measure, the way a job printer would. */
function woodType(c: Ctx, inl: Inline[], w: number, h: number, max: number, min: number, style?: Partial<TextStyle>): Set | null {
  const one = setText(inl, 1e6, displayStyle(c, 100, { ...style, align: 'left', balance: false }));
  if (!one?.lines[0]) return null;
  const runs = one.lines[0].runs;
  const words = runs.length;
  if (words > 16) return plainTitle(c, inl, w, h, max, min, style);
  const width = (a: number, b: number) => {
    const text = runs.slice(a, b).map((r) => r.text).join('').trimEnd();
    return Math.max(0.2, widthEm(text, c.f.display));
  };
  const cap = 0.735;
  const lead = 0.115;
  let best: { cuts: number[]; sizes: number[]; score: number } | null = null;
  const tryCuts = (cuts: number[]) => {
    const sizes: number[] = [];
    for (let i = 0; i < cuts.length - 1; i++) sizes.push(Math.min(max, (w * 0.998) / width(cuts[i]!, cuts[i + 1]!)));
    let total = sizes.reduce((s, v) => s + v * (cap + lead), 0);
    if (total > h) {
      const f = h / total;
      for (let i = 0; i < sizes.length; i++) sizes[i]! *= f;
      total = h;
    }
    const lo = Math.min(...sizes);
    const hi = Math.max(...sizes);
    if (lo < min || hi / lo > 3) return;
    let fill = 0;
    sizes.forEach((s, i) => (fill += (s * width(cuts[i]!, cuts[i + 1]!) * s * cap) / (w * h)));
    const clings = cuts.slice(1, -1).filter((k) => /^(?:a|an|the|of|to|in|and|or|for|on|is|with|at|by)\s*$/i.test(runs[k - 1]!.text)).length;
    // A line that cannot reach the measure looks like a mistake.
    const short = Math.max(...sizes.map((s, i) => 1 - (s * width(cuts[i]!, cuts[i + 1]!)) / w)) - Math.min(...sizes.map((s, i) => 1 - (s * width(cuts[i]!, cuts[i + 1]!)) / w));
    const score = fill - clings * 0.06 - (hi / lo > 2.2 ? 0.05 : 0) - short * 0.5;
    if (!best || score > best.score) best = { cuts, sizes, score };
  };
  const walk = (at: number, cuts: number[]) => {
    if (cuts.length > 6) return;
    tryCuts([...cuts, words]);
    for (let k = at + 1; k < words; k++) if (cuts.length < 6) walk(k, [...cuts, k]);
  };
  if (words <= 11) walk(0, [0]);
  else
    for (let lines = 1; lines <= 6; lines++) {
      const cuts = [0];
      const total = width(0, words);
      for (let l = 1; l < lines; l++) {
        let k = cuts[cuts.length - 1]! + 1;
        while (k < words && width(0, k) < (total * l) / lines) k++;
        if (k < words) cuts.push(k);
      }
      tryCuts([...cuts, words]);
    }
  if (!best) return plainTitle(c, inl, w, h, max, min, style);
  const { cuts, sizes } = best as { cuts: number[]; sizes: number[] };
  const items: Item[] = [];
  let y = 0;
  for (let i = 0; i < sizes.length; i++) {
    const size = Math.floor(sizes[i]! * 10) / 10;
    const part = runs.slice(cuts[i]!, cuts[i + 1]!);
    const t = setText(
      part.map((r) => ({ text: r.text, from: r.from })),
      w * 1.02,
      displayStyle(c, size, { ...style, align: 'left', balance: false, whole: false, flush: true })
    )!;
    t.h = size * (cap + 0.02);
    items.push(put(t, 0, y));
    y += size * (cap + lead);
  }
  return { items, h: y - sizes[sizes.length - 1]! * lead, size: Math.max(...sizes) * 0.62 };
}

function plainTitle(c: Ctx, inl: Inline[], w: number, h: number, max: number, min: number, style?: Partial<TextStyle>): Set | null {
  return fitTitle(c, inl, w, h, max, { min, justify: false, lines: 9, style: { ...style, lh: 0.96, flush: true } });
}
