import { mix } from './color';
import { bodyStyle, type Box, circle, type Ctx, fitTitle, labelStyle, line, onGround, path, put, rect, type Set } from './context';
import { furniture, type Page } from './frames';
import { plain, setText, type SetText, type TextStyle, wordCount } from './text';
import type { Inline, Item, Slide } from './types';

/** Title pages: a short title, large, on a composition of the theme's own. */

export const isCover = (s: Slide) => !!s.title && wordCount(s.title) <= 12 && (!s.kicker || wordCount(s.kicker) <= 16) && s.blocks.length <= 3 && s.blocks.every((b) => b.t === 'text' && wordCount(b.inl) <= 16);

const shift = (items: Item[], dx: number, dy: number) => items.map((i) => put(i, dx, dy));

type Lines = { items: Item[]; h: number };

/** Short lines, 1 under the other, at the largest of a few sizes that fits. */
function lines(c: Ctx, all: Inline[][], w: number, h: number, sizes: number[], style: Partial<TextStyle> = {}): Lines | null {
  if (!all.length) return { items: [], h: 0 };
  for (const [n, size] of sizes.entries()) {
    const last = n === sizes.length - 1;
    const set = all.map((inl) => setText(inl, w, bodyStyle(c, size, { lh: 1.24, balance: true, whole: !last, maxLines: last ? undefined : 2, role: 'label', ...style })));
    if (set.some((t) => !t)) continue;
    const gap = size * 0.4;
    let y = 0;
    const items = (set as SetText[]).map((t) => {
      const i = put(t, 0, y);
      y += t.h + gap;
      return i;
    });
    if (y - gap <= h) return { items, h: y - gap };
  }
  return null;
}

type Parts = { c: Ctx; s: Slide; title: Inline[]; above: Inline[][]; below: Inline[][]; a: Box };

const COVERS: Record<string, (p: Parts) => Item[] | null> = { timetable: sign, almanac: titlePage, observatory: chart, broadside: bill, atelier: masthead, cutout: collage };

export function cover(c: Ctx, s: Slide): Page | null {
  const make = COVERS[c.th.id];
  if (!make || !s.title) return null;
  const below = s.blocks.flatMap((b) => (b.t === 'text' ? [b.inl] : []));
  const items = make({ c, s, title: s.title, above: s.kicker ? [s.kicker] : [], below, a: c.area });
  return items && { items, bg: c.pal.bg, body: 44, title: c.th.title.head * 1.4, fill: 1, widows: 0, broken: false };
}

const title = (c: Ctx, inl: Inline[], w: number, h: number, max: number, style: Partial<TextStyle> = {}): Set | null =>
  // A title of 1 short word can fill the page on its own.
  fitTitle(c, inl, w, h, max * c.k * (plain(inl).length <= 9 ? 1.7 : 1), { min: 48, lines: c.tall ? 6 : 4, style });

/** Timetable: a platform sign over the line it stands on. */
function sign({ c, title: t, above, below, a }: Parts): Item[] | null {
  const { W, H, k } = c;
  const pc = onGround(c, c.pal.panel, c.pal.onPanel);
  const cols = !c.tall && above.length > 0 && below.length > 0;
  const w = cols ? a.w / 2 - 40 : a.w;
  const sizes = [50, 44, 38, 32, 28];
  const one = lines(pc, cols ? above : [...above, ...below], w, H * 0.3, sizes, { face: c.f.bold });
  const two = lines(pc, cols ? below : [], w, H * 0.3, sizes, { face: c.f.bold });
  if (!one || !two) return null;
  const words = Math.max(one.h, two.h);
  const band = words ? Math.max(H * (c.tall ? 0.2 : 0.24), words + 150 * k) : H * 0.13;
  const y = H - band;
  const top = 120 * k;
  const head = title(c, t, a.w, y - top - 90 * k, c.tall ? 230 : 300);
  if (!head) return null;
  const r = 34 * k;
  const ty = y + 14 + (band - 14 - words) / 2 + 8 * k;
  return [
    { t: 'rect', x: 0, y, w: W, h: band, fill: c.pal.panel, panel: true },
    rect(0, y - 7, W, 14, c.pal.ink),
    circle(a.x + r, y, r, { fill: c.pal.bg, stroke: c.pal.ink, sw: 14 }),
    ...(cols ? [circle(a.x + a.w / 2 + 40 + r, y, r, { fill: c.pal.bg, stroke: c.pal.ink, sw: 14 })] : []),
    rect(a.x, 52 * k, a.w, 12, c.pal.ink),
    ...shift(head.items, a.x, top),
    ...shift(one.items, a.x, ty),
    ...shift(two.items, a.x + a.w / 2 + 40, ty)
  ];
}

/** Almanac: the title page of a small book. */
function titlePage({ c, title: t, above, below }: Parts): Item[] | null {
  const { W, H, k } = c;
  const mx = 120 * k;
  const w = W - mx * 2;
  const edge = 112 * k;
  const top = lines(c, above, w * 0.86, H * 0.14, [34, 30, 26, 24], { ...labelStyle(c), color: c.pal.accentText, align: 'center' });
  const foot = lines(c, below, w * 0.86, H * 0.2, [60, 52, 44, 36, 30], { face: c.f.italic, align: 'center' });
  if (!top || !foot) return null;
  const y0 = edge + (top.h ? top.h + 34 * k : 0);
  const y1 = H - edge - (foot.h ? foot.h + 34 * k : 0);
  const head = title(c, t, w, y1 - y0 - 130 * k, c.tall ? 230 : 300, { align: 'center' });
  if (!head) return null;
  const cx = W / 2;
  const half = (c.tall ? 300 : 430) * k;
  // A lozenge between 2 swelled rules, as printers set under a title.
  const ornament = (y: number): Item[] => {
    const d = 13 * k;
    const g = 34 * k;
    const swell = (x: number, flip: boolean) => path(x, y - 4, half - g, 8, flip ? `M0 0L${half - g} 4L0 8Z` : `M${half - g} 0V8L0 4Z`, { fill: c.pal.accentText });
    return [path(cx - d, y - d, d * 2, d * 2, `M${d} 0L${d * 2} ${d}L${d} ${d * 2}L0 ${d}Z`, { fill: c.pal.accentText }), swell(cx - half, false), swell(cx + g, true)];
  };
  return [
    ...furniture(c, { quiet: true }).back,
    ...shift(top.items, cx - w * 0.43, edge),
    ...ornament(y0 + 20 * k),
    ...shift(head.items, mx, y0 + (y1 - y0 - head.h) / 2 - head.size * 0.03),
    ...ornament(y1 - 20 * k),
    ...shift(foot.items, cx - w * 0.43, H - edge - foot.h)
  ];
}

/** Observatory: a plotted sky, with the title in the foreground. */
function chart({ c, title: t, above, below, a }: Parts): Item[] | null {
  const { W, H, k } = c;
  const top = lines(c, above, a.w * (c.tall ? 0.9 : 0.56), H * 0.16, [34, 30, 26, 24], { ...labelStyle(c), color: c.pal.accentText });
  const foot = lines(c, below, a.w * 0.9, H * 0.2, [40, 34, 30, 26]);
  if (!top || !foot) return null;
  const f = furniture(c, { quiet: true });
  const gap = foot.h ? 60 * k : 0;
  const head = title(c, t, a.w, H * 0.56, c.tall ? 130 : 210, { lh: 1.02, track: -0.055 });
  if (!head) return null;
  const floor = a.y + a.h;
  const ty = floor - foot.h - gap - head.h;
  const cx = c.tall ? W * 0.62 : W * 0.76;
  // The sun stays above the words.
  const cy = Math.min(H * 0.3, ty - 70 * k);
  const faint = mix(c.pal.bg, c.pal.ink, 0.2);
  const u = Math.min(W, H) * 0.105;
  const rings = [1, 2, 3.2, 4.8, 6.8].map((n) => circle(cx, cy, n * u, { stroke: faint, sw: 2 }));
  const dot = (n: number, deg: number, r: number, fill: string) => {
    const [x, y] = [cx + Math.cos((deg * Math.PI) / 180) * n * u, cy + Math.sin((deg * Math.PI) / 180) * n * u];
    return y > r && y < ty - 20 ? [circle(x, y, r * k, { fill })] : [];
  };
  return [
    ...f.back,
    ...rings,
    line(cx - u * 1.5, cy, cx + u * 1.5, cy, faint, 2),
    line(cx, cy - u * 1.5, cx, cy + u * 1.5, faint, 2),
    circle(cx, cy, 26 * k, { fill: c.pal.accent }),
    ...dot(1, 214, 9, c.pal.ink),
    ...dot(2, -38, 14, c.pal.ink),
    ...dot(3.2, 196, 11, c.pal.accent),
    ...f.front,
    ...shift(top.items, a.x, a.y),
    ...shift(head.items, a.x, ty),
    ...(foot.h ? [rect(a.x, floor - foot.h - gap / 2 - 2, 120 * k, 4, c.pal.accent)] : []),
    ...shift(foot.items, a.x, floor - foot.h)
  ];
}

/** Broadside: a playbill, wood type from edge to edge. */
function bill({ c, title: t, above, below, a }: Parts): Item[] | null {
  const { W, H, k } = c;
  const top = lines(c, above, a.w, H * 0.16, [56, 50, 44, 38, 32], { face: c.f.bold });
  const pc = onGround(c, c.pal.panel, c.pal.onPanel);
  const foot = lines(pc, below, a.w, H * 0.2, [64, 56, 48, 40, 32], { face: c.f.bold });
  if (!top || !foot) return null;
  const thick = c.th.rule.thick * k;
  const y0 = 60 * k + top.h + (top.h ? 26 * k : 0);
  const band = foot.h ? foot.h + 72 * k : 0;
  const box = { y: y0 + thick + 44 * k, h: 0 };
  box.h = H - band - (band ? 50 : 72) * k - box.y;
  const head = fitTitle(c, t, a.w, box.h, 620, { min: 48, lines: 6 });
  if (!head) return null;
  return [
    ...shift(top.items, a.x, 60 * k),
    rect(a.x, y0, a.w, thick, c.pal.ink),
    ...shift(head.items, a.x, box.y + (box.h - head.h) / 2),
    ...(band ? [{ t: 'rect', x: 0, y: H - band, w: W, h: band, fill: c.pal.panel, panel: true } as Item] : []),
    ...shift(foot.items, a.x, H - band + 36 * k)
  ];
}

/** Atelier: a masthead as large as the page takes, and hairlines. */
function masthead({ c, title: t, above, below, a }: Parts): Item[] | null {
  const { W, H, k } = c;
  const mx = c.tall ? a.x : 84 * k;
  const w = W - mx * 2;
  const cols = !c.tall && above.length > 0 && below.length > 0;
  const cw = cols ? w * 0.46 : w * 0.8;
  const top = lines(c, above, cw, H * 0.16, [44, 38, 32, 28]);
  const side = lines(c, below, cw, H * 0.16, [44, 38, 32, 28], { color: c.pal.accentText });
  if (!top || !side) return null;
  const y = 84 * k;
  const used = cols ? Math.max(top.h, side.h) : top.h + side.h + (top.h && side.h ? 24 : 0);
  const rule = y + used + (used ? 40 * k : 0);
  const head = title(c, t, w, H - rule - 150 * k, 460, { track: -0.045, lh: 0.98 });
  if (!head) return null;
  const mid = mx + w / 2;
  return [
    ...shift(top.items, mx, y),
    ...shift(side.items, cols ? mid + 28 * k : mx, cols || !top.h ? y : y + top.h + 24),
    rect(mx, rule, w, 2, c.pal.ink),
    ...(cols ? [rect(mid, y - 84 * k, 2, rule - y + 84 * k, c.pal.ink)] : []),
    ...shift(head.items, mx, H - 78 * k - head.h),
    rect(mx, H - 52 * k, w, 14 * k, c.pal.accent)
  ];
}

/** Cutout: a sheet laid over 3 scraps, each cut by hand. */
function collage({ c, title: t, above, below }: Parts): Item[] | null {
  const { W, H, k } = c;
  const pc = onGround(c, c.pal.panel, c.pal.onPanel);
  const [x0, y0, x1, y1] = c.tall ? [60, 210, W - 60, H - 230] : [92 * k, 120 * k, W - 112 * k, H - 112 * k];
  const sw = x1 - x0;
  const sh = y1 - y0;
  const pad = 84 * k;
  const w = sw - pad * 2;
  const top = lines(pc, above, w, sh * 0.2, [46, 40, 34, 28], { face: c.f.bold, color: pc.pal.accentText });
  const foot = lines(pc, below, w, sh * 0.24, [50, 44, 38, 32, 28]);
  if (!top || !foot) return null;
  const inner = sh - pad * 1.7;
  const g = (h: number) => (h ? 40 * k : 0);
  const head = title(pc, t, w, inner - top.h - foot.h - g(top.h) - g(foot.h), c.tall ? 220 : 300);
  if (!head) return null;
  const y = y0 + pad * 0.85;
  const cut = (x: number, yy: number, cw: number, ch: number, p: [number, number][], fill: string, panel = false): Item => path(x, yy, cw, ch, `M${p.map(([px, py]) => `${Math.round(px * cw)} ${Math.round(py * ch)}`).join('L')}Z`, { fill, panel });
  return [
    cut(W - W * 0.36, 0, W * 0.36, H * 0.42, [[0.18, 0], [1, 0], [1, 0.9], [0, 0.55]], c.pal.accent),
    cut(0, H * 0.66, W * 0.5, H * 0.34, [[0, 0.1], [1, 0.45], [0.86, 1], [0, 1]], c.pal.ink),
    cut(x0, y0, sw, sh, [[0.004, 0.03], [0.996, 0], [0.985, 0.97], [0, 1]], pc.pal.bg, true),
    ...shift(top.items, x0 + pad, y),
    ...shift(head.items, x0 + pad, foot.h || top.h ? y + top.h + g(top.h) + Math.max(0, inner - top.h - foot.h - g(top.h) - g(foot.h) - head.h) * (top.h ? 0.5 : 0.1) : y0 + (sh - head.h) / 2),
    ...shift(foot.items, x0 + pad, y1 - pad * 0.85 - foot.h)
  ];
}

