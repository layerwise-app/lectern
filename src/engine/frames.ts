import { mix, readable } from './color';
import {
  bodyStyle,
  type Box,
  type Ctx,
  displayStyle,
  fitTitle,
  gapOf,
  labelStyle,
  line,
  onGround,
  palette,
  path,
  place,
  put,
  rect,
  type Set
} from './context';
import { cover, isCover } from './cover';
import { bodyKind, fitBody, picture, type Variant } from './forms';
import { curve, expose, exposure, MONO_CONTRAST, toLinear, toSrgb } from './tone';
import { plain, setText, span, wordCount } from './text';
import type { Block, FrameId, Inline, Item, Picture, Slide } from './types';

export type Page = { items: Item[]; bg: string; body: number; title: number; fill: number; widows: number; broken: boolean };

const ROMAN = (n: number) => {
  const t: [number, string][] = [[100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let s = '';
  for (const [v, r] of t) while (n >= v) [s, n] = [s + r, n - v];
  return s;
};

/** What each theme prints on every page: rules, folios, graph paper. */
export function furniture(c: Ctx, o: { quiet?: boolean } = {}): { back: Item[]; front: Item[] } {
  const { W, H, pal, th, k } = c;
  const back: Item[] = [];
  const front: Item[] = [];
  const small = labelStyle(c, { size: 24, role: 'furniture', whole: false, maxLines: 1 });
  const name = (w: number) => (plain(span(c.title)).length ? setText(span(c.title), w, small) : null);
  const x = c.area.x;
  const w = c.area.w;
  switch (th.id) {
    case 'timetable': {
      const y = 52 * k;
      front.push(rect(x, y, w, 12, pal.ink));
      if (o.quiet) break;
      const no = setText(span(`${c.index + 1}`), 200, { ...small, face: c.f.bold, color: pal.ink })!;
      const t = name(w - 200);
      if (t) front.push(put(t, x, y + 28));
      front.push(put(no, x + w - no.w, y + 28));
      break;
    }
    case 'almanac': {
      const a = 40 * k;
      const b = 52 * k;
      back.push(
        path(a, a, W - a * 2, H - a * 2, `M0 0H${W - a * 2}V${H - a * 2}H0Z`, { stroke: pal.ink, sw: 4 }),
        path(b, b, W - b * 2, H - b * 2, `M0 0H${W - b * 2}V${H - b * 2}H0Z`, { stroke: pal.ink, sw: 1.5 })
      );
      if (o.quiet) break;
      const no = setText(span(ROMAN(c.index + 1)), 300, { ...small, face: c.f.italic, caps: false, track: 0, size: 28, align: 'center' })!;
      front.push(put(no, W / 2 - 150, H - b - 48));
      break;
    }
    case 'observatory': {
      const step = W / (c.tall ? 10 : 20);
      const faint = mix(pal.bg, pal.ink, 0.07);
      for (let gx = step; gx < W - 1; gx += step) back.push(rect(gx, 0, 1.5, H, faint));
      for (let gy = step; gy < H - 1; gy += step) back.push(rect(0, gy, W, 1.5, faint));
      const m = 48 * k;
      for (const [cx, cy, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]] as const) front.push(line(cx, cy, cx + sx * 26, cy, pal.accent, 3), line(cx, cy, cx, cy + sy * 26, pal.accent, 3));
      if (o.quiet) break;
      const no = setText(span(`${String(c.index + 1).padStart(2, '0')}/${String(c.count).padStart(2, '0')}`), 300, small)!;
      front.push(put(no, x + w - no.w, H - m - 24));
      const t = name(w - 300);
      if (t) front.push(put(t, x, H - m - 24));
      break;
    }
    case 'atelier': {
      if (o.quiet) break;
      const no = setText(span(`${c.index + 1}`), 200, { ...small, color: pal.ink })!;
      front.push(put(no, x + w - no.w, 44 * k));
      const t = name(w - 240);
      if (t) front.push(put(t, x, 44 * k));
      break;
    }
    case 'cutout': {
      // An offcut in the corner carries the page number.
      const s = 96 * k;
      back.push(path(W - s * 2, H - s, s * 2, s, `M${s * 0.62} ${s * 0.16}L${s * 2} 0V${s}H0Z`, { fill: pal.accent }));
      const no = setText(span(`${c.index + 1}`), 90, { ...small, size: 28, color: readable(pal.bg, pal.accent, 4.6), on: pal.accent, align: 'right' })!;
      front.push(put(no, W - 90 - 28 * k, H - s * 0.6));
      break;
    }
    default:
      break;
  }
  return { back, front };
}

const shiftAll = (items: Item[], dx: number, dy: number) => items.map((i) => put(i, dx, dy));

type Head = { items: Item[]; h: number; size: number; widows: number; broken: boolean };

/** Heading with the small line above it, if there is one. */
function heading(c: Ctx, s: Slide, w: number, h: number, max: number, o: { lines?: number; min?: number; align?: 'left' | 'center' } = {}): Head | null {
  if (!s.title) return { items: [], h: 0, size: 60, widows: 0, broken: false };
  const align = o.align ?? c.th.title.align;
  const items: Item[] = [];
  let y = 0;
  if (s.kicker) {
    const kick = setText(s.kicker, w, labelStyle(c, { color: c.pal.accentText, align, whole: false }));
    if (!kick) return null;
    items.push(kick);
    y = kick.h + 22;
  }
  const t = fitTitle(c, s.title, w, h - y, max, { lines: o.lines, min: o.min, style: { align } });
  if (!t) return null;
  items.push(...place(t, 0, y));
  return { items, h: y + t.h, size: t.size, widows: t.widows ?? 0, broken: !!t.broken };
}

function page(c: Ctx, parts: Item[][], o: { body?: Set | null; head?: Head | null; fill?: number; quiet?: boolean; bare?: boolean }): Page {
  const f = o.bare ? { back: [], front: [] } : furniture(c, { quiet: o.quiet });
  return {
    items: [...f.back, ...parts.flat(), ...f.front],
    bg: c.pal.bg,
    body: o.body?.size ?? 40,
    title: o.head?.size ?? 60,
    fill: o.fill ?? 1,
    widows: (o.body?.widows ?? 0) + (o.head?.widows ?? 0) * 2,
    broken: !!o.body?.broken || !!o.head?.broken
  };
}

export function reversed(c: Ctx, base: { paper: string; ink: string; accent: string; custom: boolean }): Ctx {
  return { ...c, pal: palette(c.th.ground({ ...base, index: c.index, reverse: true })) };
}

/* Pages without pictures */

function top(c: Ctx, s: Slide, v: Variant): Page | null {
  const a = c.area;
  const center = c.th.body.align === 'center';
  const wood = c.th.title.justify;
  const kind = bodyKind(s.blocks);
  const max = c.th.title.head * c.k * (wood && kind === 'text' ? 1.5 : 1);
  const head = heading(c, s, wood ? a.w : a.w * (c.tall || center ? 1 : 0.86), a.h * (wood ? 0.42 : 0.36), max, { lines: 3 });
  if (!head) return null;
  const gap = head.h ? Math.max(46, head.size * 0.62) * (c.th.id === 'observatory' ? 1.2 : 1) : 0;
  const box = { x: a.x, y: a.y + head.h + gap, w: a.w, h: a.h - head.h - gap };
  const body = fitBody(c, s.blocks, box, v, { center });
  if (!body) return null;
  const free = box.h - body.h;
  // Centered themes float the body; signs hang it from the heading; posters stand it on the floor.
  const dy = !s.title ? free / 2 : center ? free * 0.42 : wood ? free : Math.min(free * 0.3, 90);
  const extra: Item[] = [];
  if (center && head.h) {
    const cx = a.x + a.w / 2;
    extra.push(rect(cx - 60, a.y + head.h + gap * 0.36, 120, 2, c.pal.accentText));
  }
  return page(c, [shiftAll(head.items, a.x, a.y), extra, place(body, a.x, box.y + dy)], { body, head, fill: (body.h + head.h) / a.h });
}

function rail(c: Ctx, s: Slide, v: Variant): Page | null {
  if (c.tall || !s.title) return null;
  const a = c.area;
  const wide = c.W > 1500;
  const lw = a.w * (wide ? 0.32 : 0.36);
  const gap = Math.max(c.th.grid.gap * 1.6, 54);
  const head = heading(c, s, lw, a.h * 0.8, c.th.title.head * c.k * (c.th.title.justify ? 0.9 : 0.92), { lines: 7, align: 'left', min: 36 });
  if (!head) return null;
  const box = { x: a.x + lw + gap, y: a.y, w: a.w - lw - gap, h: a.h };
  const body = fitBody(c, s.blocks, box, v);
  if (!body) return null;
  const parts = [shiftAll(head.items, a.x, a.y), place(body, box.x, box.y)];
  return page(c, parts, { body, head, fill: Math.max(body.h, head.h) / a.h });
}

function foot(c: Ctx, s: Slide, v: Variant): Page | null {
  if (!s.title) return null;
  const a = c.area;
  const wood = c.th.title.justify;
  const head = heading(c, s, wood ? a.w : a.w * 0.9, a.h * (wood ? 0.5 : 0.44), c.th.title.head * c.k * 1.45, { lines: 3 });
  if (!head) return null;
  const gap = Math.max(50, head.size * 0.5);
  const h = a.h - head.h - gap;
  const kind = bodyKind(s.blocks);
  const narrow = !c.tall && (kind === 'text' || kind === 'list' || kind === 'quote') && v !== 'columns' && v !== 'grid';
  const w = narrow ? a.w * 0.56 : a.w;
  const box = { x: a.x + a.w - w, y: a.y, w, h };
  const center = c.th.body.align === 'center' && !narrow;
  const body = fitBody(c, s.blocks, box, v, { center });
  if (!body) return null;
  return page(c, [place(body, box.x, box.y), shiftAll(head.items, a.x + (c.th.title.align === 'center' ? a.w * 0.05 : 0), a.y + a.h - head.h)], { body, head, fill: (body.h + head.h) / a.h });
}

function split(c: Ctx, s: Slide, v: Variant): Page | null {
  if (!s.title) return null;
  const { W, H, k } = c;
  const mx = c.area.x;
  const slant = c.th.picture.edge === 'cut' ? 70 * k : 0;
  const pw = c.tall ? W : Math.round(W * 0.4);
  const ph = c.tall ? Math.round(H * 0.34) : H;
  const pc = onGround(c, c.pal.panel, c.pal.onPanel);
  const inset = Math.min(mx, 110 * k) * (c.th.id === 'almanac' ? 0.72 : 1);
  const padY = 110 * k;
  const head = heading(pc, s, (c.tall ? W - mx * 2 : pw - inset * 1.5) - slant, ph - padY * 2, c.th.title.head * k * (c.tall ? 1.2 : 1.05), { lines: 7, align: 'left', min: 36 });
  if (!head) return null;
  const box = c.tall ? { x: mx, y: ph + slant + 80 * k, w: W - mx * 2, h: H - ph - slant - 80 * k - c.th.grid.bottom * k } : { x: pw + slant * 0.4 + 90 * k, y: padY + (c.th.id === 'timetable' ? 40 * k : 0), w: W - pw - slant * 0.4 - 90 * k - Math.min(mx, 110 * k), h: H - padY * 2 - (c.th.id === 'timetable' ? 40 * k : 0) };
  const body = fitBody(c, s.blocks, box, v);
  if (!body) return null;
  const panel: Item = slant
    ? c.tall
      ? path(0, 0, W, ph + slant, `M0 0H${W}V${ph - slant * 0.4}L0 ${ph + slant}Z`, { fill: c.pal.panel, panel: true })
      : path(0, 0, pw + slant, H, `M0 0H${pw + slant * 0.3}L${pw - slant} ${H}H0Z`, { fill: c.pal.panel, panel: true })
    : { t: 'rect', x: 0, y: 0, w: pw, h: ph, fill: c.pal.panel, panel: true };
  const atFoot = c.th.id === 'broadside' || c.th.id === 'atelier';
  const hy = atFoot ? ph - padY - head.h : padY;
  const free = box.h - body.h;
  const p = page(c, [[panel], shiftAll(head.items, c.tall ? mx : inset, hy), place(body, box.x, box.y + (bodyKind(s.blocks) === 'text' && !c.tall ? free / 2 : Math.min(free * 0.25, 60)))], { body, head, fill: Math.max(body.h, head.h) / box.h, bare: true });
  return p;
}

function quiet(c: Ctx, s: Slide, v: Variant): Page | null {
  const a = c.area;
  if (!s.title) {
    // No heading: the words take the lower part of the page.
    const body = fitBody(c, s.blocks, a, v, { max: c.th.body.max * 0.9 });
    return body && page(c, [place(body, a.x, a.y + a.h - body.h)], { body, fill: body.h / a.h });
  }
  const center = c.th.body.align === 'center';
  const t = setText(s.title, a.w, bodyStyle(c, 36, { face: c.f.bold, color: c.pal.accentText, balance: true, align: center ? 'center' : 'left', role: 'title', whole: false }));
  if (!t) return null;
  const gap = 52;
  const box = { x: a.x, y: a.y + t.h + gap, w: a.w, h: a.h - t.h - gap };
  const body = fitBody(c, s.blocks, box, v, { center, max: c.th.body.max * 1.25 });
  if (!body) return null;
  const items = [t, ...place(body, 0, t.h + gap + (box.h - body.h) / 2)];
  return page(c, [shiftAll(items, a.x, a.y)], { body, head: { items: [], h: t.h, size: 44, widows: 0, broken: false }, fill: (body.h + t.h) / a.h });
}

function center(c: Ctx, s: Slide, v: Variant): Page | null {
  const a = c.area;
  const cc: Ctx = { ...c, th: { ...c.th, body: { ...c.th.body, align: 'center' } } };
  const w = c.tall ? a.w : a.w * 0.84;
  const head = heading(cc, s, w, a.h * 0.4, c.th.title.head * c.k, { lines: 3, align: 'center' });
  if (!head) return null;
  const gap = head.h ? gapOf(44) : 0;
  const body = fitBody(cc, s.blocks, { x: 0, y: 0, w, h: a.h - head.h - gap }, v, { center: true });
  if (!body) return null;
  const x = a.x + (a.w - w) / 2;
  const y = a.y + (a.h - head.h - gap - body.h) / 2;
  return page(c, [shiftAll(head.items, x, y), place(body, x, y + head.h + gap)], { body, head, fill: (body.h + head.h) / a.h });
}

/* Posters: a heading, and at most a line under it */

function poster(c: Ctx, s: Slide, mode: 'poster' | 'low' | 'center' | 'quiet'): Page | null {
  const a = c.area;
  const main = s.title ?? (s.blocks[0] as { inl: Inline[] } | undefined)?.inl;
  if (!main) return null;
  const sub = s.title ? s.blocks : s.blocks.slice(1);
  const mid = mode === 'center' || (mode === 'poster' && c.th.title.align === 'center');
  const align = mid || c.th.title.align === 'center' ? ('center' as const) : ('left' as const);
  const subSize = Math.min(c.th.body.max * 1.05, 46);
  const subSet = sub.length ? fitBody(c, sub, { x: 0, y: 0, w: mid ? a.w * 0.8 : Math.min(a.w, 1050), h: a.h * 0.32 }, 'text', { max: subSize, center: align === 'center' }) : null;
  if (sub.length && !subSet) return null;
  const gap = subSet ? 64 * c.k : 0;
  const w = mid ? a.w * (c.tall ? 1 : 0.88) : a.w;
  const h = a.h - (subSet?.h ?? 0) - gap;
  const words = wordCount(main);
  const max = mode === 'quiet' ? Math.min(c.th.title.head, 76) : c.th.title.max * c.k * (mode === 'low' ? 0.94 : 1);
  const slide = s.title ? s : { ...s, title: main };
  const head = heading(c, slide, mode === 'quiet' ? w * 0.6 : w, h, max, { lines: c.tall ? 7 : words > 14 ? 6 : 4, align });
  if (!head) return null;
  const sx = align === 'center' ? a.x + (a.w - (mid ? a.w * 0.8 : Math.min(a.w, 1050))) / 2 : a.x;
  const hx = align === 'center' ? a.x + (a.w - (mode === 'quiet' ? w * 0.6 : w)) / 2 : a.x;
  let hy: number;
  let sy: number;
  if (mid) {
    hy = a.y + (h - head.h) / 2;
    sy = hy + head.h + gap;
  } else if (mode === 'poster') {
    hy = a.y;
    sy = a.y + a.h - (subSet?.h ?? 0);
  } else {
    sy = a.y + a.h - (subSet?.h ?? 0);
    hy = sy - gap - head.h;
  }
  const deco: Item[] = [];
  if (c.th.id === 'broadside' && !mid) {
    const free = h - head.h;
    if (free > 80) deco.push(rect(a.x, mode === 'poster' ? hy + head.h + 30 : hy - 30 - c.th.rule.thick, a.w, Math.min(c.th.rule.thick, free * 0.3), c.pal.ink));
  }
  if (c.th.id === 'cutout' && mode !== 'quiet') {
    const y = mode === 'poster' ? c.H * 0.72 : 0;
    if (!subSet && mode === 'poster') deco.push(path(0, y, c.W * 0.66, c.H - y, `M0 ${(c.H - y) * 0.5}L${c.W * 0.5} 0L${c.W * 0.66} ${c.H - y}H0Z`, { fill: c.pal.panel, panel: true }));
    if (mode === 'low') deco.push(path(c.W * 0.4, 0, c.W * 0.6, c.H * 0.26, `M0 0H${c.W * 0.6}V${c.H * 0.26}L${c.W * 0.14} ${c.H * 0.12}Z`, { fill: c.pal.panel, panel: true }));
  }
  // Paper shapes sit behind words only where there are no words.
  const hits = (i: Item) => head.items.some((t) => t.y + hy < i.y + i.h && t.y + hy + t.h > i.y);
  const safe = c.th.id === 'cutout' ? deco.filter((d) => !hits(d)) : deco;
  return page(c, [safe, shiftAll(head.items, hx, hy), subSet ? place(subSet, sx, sy) : []], { head, body: subSet, fill: Math.max(0.45, (head.h + (subSet?.h ?? 0)) / a.h), quiet: c.th.id === 'timetable' ? false : mode !== 'quiet' && c.index === 0 });
}

/* Pages with 1 picture */

const lumAt = (grid: string, i: number) => Number(grid.slice(i * 2, i * 2 + 2)) / 99;

/** Darkest and brightest tone behind a box, after cropping to the page. */
function toneBehind(c: Ctx, p: Picture, frame: Box, box: Box): { lo: number; hi: number } {
  const info = c.pics[p.ref];
  if (!info || info.lum.length < 512) return { lo: 0, hi: 1 };
  const s = Math.max(frame.w / info.w, frame.h / info.h);
  const ox = (info.w * s - frame.w) * p.fx;
  const oy = (info.h * s - frame.h) * p.fy;
  const gx = (x: number) => Math.min(15, Math.max(0, Math.floor(((x - frame.x + ox) / (info.w * s)) * 16)));
  const gy = (y: number) => Math.min(15, Math.max(0, Math.floor(((y - frame.y + oy) / (info.h * s)) * 16)));
  let lo = 1;
  let hi = 0;
  for (let y = gy(box.y); y <= gy(box.y + box.h); y++)
    for (let x = gx(box.x); x <= gx(box.x + box.w); x++) {
      const l = lumAt(info.lum, y * 16 + x);
      lo = Math.min(lo, l);
      hi = Math.max(hi, l);
    }
  // Cells are averages; detail inside a cell can go further.
  const tone = { lo: Math.max(0, lo - 0.12), hi: Math.min(1, hi + 0.16) };
  if (c.th.picture.kind !== 'mono') return tone;
  // The words sit on the picture as the theme prints it.
  const e = exposure(info.lum);
  const print = (l: number) => toLinear(curve(expose(toSrgb(l), e), MONO_CONTRAST));
  return { lo: print(tone.lo), hi: print(tone.hi) };
}

/** How much even shade a photo needs before text on it reaches 4.5 to 1. */
export function shadeFor(tone: { lo: number; hi: number }): { ink: string; color: string; alpha: number } {
  const need = (dark: boolean) => {
    for (let a = 0; a <= 0.86; a += 0.03) {
      const l = dark ? toLinear(toSrgb(tone.hi) * (1 - a)) : toLinear(toSrgb(tone.lo) * (1 - a) + a);
      if (dark ? 1.05 / (l + 0.05) >= 4.6 : (l + 0.05) / 0.053 >= 4.6) return a;
    }
    return 0.86;
  };
  const d = need(true);
  const l = need(false);
  return d <= l + 0.3 ? { ink: '#ffffff', color: '#000000', alpha: d } : { ink: '#0b0b0b', color: '#ffffff', alpha: l };
}

function bleed(c: Ctx, s: Slide, p: Picture, rest: Block[]): Page | null {
  if (c.pics[p.ref]?.drawing) return null;
  const { W, H } = c;
  const words = rest.reduce((a, b) => a + ('inl' in b ? wordCount(b.inl) : 99), 0);
  if (words > 40 || rest.some((b) => b.t !== 'text')) return null;
  const frame = { x: 0, y: 0, w: W, h: H };
  const boxed = c.th.picture.edge === 'flush' && c.th.id === 'timetable' ? true : c.th.picture.edge !== 'flush';
  const img = { ...picture(c, p, frame), clip: undefined } as Extract<Item, { t: 'image' }>;
  const has = !!s.title || rest.length > 0;
  if (!has) return { ...page(c, [[img]], { bare: true, fill: 1 }), body: 46 };
  const a = c.area;
  if (boxed) {
    const pc = onGround(c, c.pal.panel, c.pal.onPanel);
    const w = c.tall ? W * 0.86 : W * 0.5;
    const pad = 56 * c.k;
    const head = heading(pc, s, w - pad * 2, H * 0.4, c.th.title.head * c.k * 1.05, { lines: 4, align: 'left' });
    const body = fitBody(pc, rest, { x: 0, y: 0, w: w - pad * 2, h: H * 0.26 }, 'text', { max: 38 });
    if (!head || !body) return null;
    const g = head.h && body.h ? 36 : 0;
    const h = head.h + body.h + g + pad * 2;
    const y = H - h;
    return page(c, [[img, { t: 'rect', x: 0, y, w, h, fill: c.pal.panel, panel: true }], shiftAll(head.items, pad, y + pad), place(body, pad, y + pad + head.h + g)], { body, head, bare: true, fill: 1 });
  }
  // Try the corners; the calmest one that needs the least shade wins.
  let best: { cost: number; go: () => Page } | null = null;
  for (const low of [true, false]) {
    const probe: Ctx = { ...c };
    const w = c.tall ? a.w : a.w * 0.72;
    const head0 = heading(probe, s, w, a.h * 0.55, c.th.title.head * c.k * 1.5, { lines: 4 });
    const body0 = fitBody(probe, rest, { x: 0, y: 0, w: w * 0.8, h: a.h * 0.25 }, 'text', { max: 40 });
    if (!head0 || !body0) return null;
    const g = head0.h && body0.h ? 40 : 0;
    const h = head0.h + g + body0.h;
    const y = low ? a.y + a.h - h : a.y;
    const tone = toneBehind(c, p, frame, { x: a.x, y: y - 20, w, h: h + 40 });
    const sh = shadeFor(tone);
    const cost = sh.alpha + (low ? 0 : 0.04);
    if (best && best.cost <= cost) continue;
    best = {
      cost,
      go: () => {
        const ground = sh.color;
        const pc: Ctx = { ...c, pal: { ...c.pal, bg: ground, ink: sh.ink, soft: sh.ink, accentText: sh.ink, accent: sh.ink, rule: sh.ink } };
        const head = heading(pc, s, w, a.h * 0.55, c.th.title.head * c.k * 1.5, { lines: 4 })!;
        const body = fitBody(pc, rest, { x: 0, y: 0, w: w * 0.8, h: a.h * 0.25 }, 'text', { max: 40 })!;
        const im = { ...img, shade: { color: sh.color, alpha: Math.round(sh.alpha * 100) / 100 } };
        return page(pc, [[im], shiftAll(head.items, a.x, y), place(body, a.x, y + head.h + g)], { body, head, bare: true, fill: 1 });
      }
    };
  }
  return best!.go();
}

function beside(c: Ctx, s: Slide, p: Picture, rest: Block[], side: 'left' | 'right', v: Variant): Page | null {
  if (c.tall) return null;
  const { W, H } = c;
  const a = c.area;
  const drawing = !!c.pics[p.ref]?.drawing;
  const edge = drawing ? 'plate' : c.th.picture.edge;
  const iw = Math.round(W * (rest.length > 1 || bodyKind(rest) !== 'text' ? 0.44 : 0.5));
  const flush = edge === 'flush' || edge === 'block';
  const inset = flush ? 0 : edge === 'cut' ? 60 * c.k : a.y * 0.9;
  const ibox = { x: side === 'left' ? inset : W - iw + (flush ? 0 : 0), y: inset, w: iw - inset, h: H - inset * 2 };
  if (side === 'right' && !flush) ibox.x = W - iw;
  const gap = Math.max(70 * c.k, c.th.grid.gap);
  const m = flush || edge === 'cut' ? a.x : Math.max(a.x * 0.6, 100);
  const tx = side === 'left' ? iw + gap : m;
  const tw = W - iw - gap - m;
  const cap: Block[] = p.caption.length ? [{ t: 'text', inl: p.caption, tight: false, from: p.from, to: p.from }] : [];
  const top = c.th.id === 'timetable' ? a.y : Math.max(a.y, 96 * c.k);
  const h = H - top - c.th.grid.bottom * c.k;
  const few = rest.reduce((n, b) => n + ('inl' in b ? wordCount(b.inl) : 40), 0) <= 10;
  const head = heading(c, s, tw, h * (few ? 0.72 : 0.55), c.th.title.head * c.k * (few ? 1.75 : 1.12), { lines: 5, align: 'left' });
  if (!head) return null;
  const g = head.h ? Math.max(44, head.size * 0.45) : 0;
  const capSet = cap.length ? setText(p.caption, tw, bodyStyle(c, 26, { color: c.pal.soft, whole: false, role: 'label' })) : null;
  const capH = capSet ? capSet.h + 40 : 0;
  const words = rest.reduce((n, b) => n + ('inl' in b ? wordCount(b.inl) : 60), 0);
  const body = fitBody(c, rest, { x: tx, y: 0, w: tw, h: h - head.h - g - capH }, v, words <= 45 && v !== 'large' ? { max: c.th.body.max * 1.25 } : {});
  if (!body) return null;
  const parts: Item[] = [picture(c, p, ibox, drawing)];
  if (edge === 'plate' && !drawing) parts.push(path(ibox.x - 14, ibox.y - 14, ibox.w + 28, ibox.h + 28, `M0 0H${ibox.w + 28}V${ibox.h + 28}H0Z`, { stroke: c.pal.ink, sw: 2 }));
  if (edge === 'ticks') parts.push(...ticks(c, ibox));
  const low = c.th.id === 'atelier' || c.th.id === 'broadside';
  const by = low || !head.h ? top + h - capH - body.h : top + head.h + g;
  const text = [...shiftAll(head.items, tx, top), ...place(body, tx, by)];
  if (capSet) text.push(put(capSet, tx, top + h - capSet.h));
  // The running head would cross a flush picture, so it stays off.
  return page(c, [parts, text], { body, head, bare: flush || side === 'left' || c.th.id === 'observatory' || c.th.id === 'cutout', fill: Math.max(0.6, (head.h + body.h) / h) });
}

const ticks = (c: Ctx, b: Box): Item[] =>
  [[b.x, b.y, -1, -1], [b.x + b.w, b.y, 1, -1], [b.x, b.y + b.h, -1, 1], [b.x + b.w, b.y + b.h, 1, 1]].flatMap(([x, y, sx, sy]) => [line(x! + sx! * 8, y! + sy! * 8, x! + sx! * 30, y! + sy! * 8, c.pal.accent, 3), line(x! + sx! * 8, y! + sy! * 8, x! + sx! * 8, y! + sy! * 30, c.pal.accent, 3)]);

function strip(c: Ctx, s: Slide, p: Picture, rest: Block[], v: Variant, below = false): Page | null {
  const { W, H } = c;
  const a = c.area;
  if (c.pics[p.ref]?.drawing && !c.tall) return null;
  const ih = Math.round(H * (c.tall ? 0.42 : 0.54));
  const cut = c.th.picture.edge === 'cut';
  const inset = c.th.picture.edge === 'flush' || c.th.picture.edge === 'block' ? 0 : cut ? 44 * c.k : a.x * 0.6;
  const ibox = { x: inset, y: inset, w: W - inset * 2, h: ih - inset };
  const y = ih + 60 * c.k;
  const h = H - y - c.th.grid.bottom * c.k * (c.th.id === 'almanac' ? 1 : 0.9);
  const side = !c.tall && !!s.title && rest.length > 0 && !c.th.title.justify;
  const cap: Block[] = p.caption.length ? [...rest, { t: 'text', inl: p.caption, tight: false, from: p.from, to: p.from }] : rest;
  const hw = side ? a.w * 0.5 : a.w;
  const head = heading(c, s, hw, h * (cap.length && !side ? 0.52 : 1), c.th.title.head * c.k * (cap.length ? 0.9 : 1.2), { lines: 4, align: side ? 'left' : undefined });
  if (!head) return null;
  const g = head.h ? 40 : 0;
  const box = side ? { x: a.x + a.w * 0.56, y, w: a.w * 0.44, h } : { x: a.x, y: y + head.h + g, w: a.w, h: h - head.h - g };
  const body = fitBody(c, cap, box, cap === rest ? v : bodyKind(cap) === 'mixed' ? 'stack' : 'text', { max: c.tall ? 52 : 40, center: !side && c.th.body.align === 'center' });
  if (!body) return null;
  // The same page upside down: words first, the picture on the floor.
  const up = below ? y - Math.max(c.area.y, 90 * c.k) : 0;
  if (below) ibox.y = H - ih;
  if (below && Math.max(y + head.h, box.y + body.h) - up > ibox.y - 50) return null;
  const pic: Item[] = [picture(c, p, ibox)];
  if (c.th.picture.edge === 'plate') pic.push(path(ibox.x - 12, ibox.y - 12, ibox.w + 24, ibox.h + 24, `M0 0H${ibox.w + 24}V${ibox.h + 24}H0Z`, { stroke: c.pal.ink, sw: 2 }));
  if (c.th.picture.edge === 'ticks') pic.push(...ticks(c, ibox));
  return page(c, [pic, shiftAll(head.items, a.x, y - up), place(body, box.x, box.y - up)], { body, head, bare: true, fill: 0.9 });
}

/** The whole picture, uncropped, with its words around it like a plate in a book. */
function plate(c: Ctx, s: Slide, p: Picture, rest: Block[], v: Variant): Page | null {
  const a = c.area;
  const info = c.pics[p.ref];
  const ratio = info ? info.w / info.h : 1.5;
  const head = heading(c, s, a.w, a.h * 0.26, c.th.title.head * c.k * 0.92, { lines: 2 });
  if (!head) return null;
  const cc = c.th.body.align === 'center';
  const words: Block[] = p.caption.length ? [...rest, { t: 'text', inl: p.caption, tight: false, from: p.from, to: p.from }] : rest;
  const body = fitBody(c, words, { x: 0, y: 0, w: a.w, h: a.h * 0.3 }, words === rest ? v : bodyKind(words) === 'mixed' ? 'stack' : 'text', { max: 36, center: cc });
  if (!body) return null;
  const g1 = head.h ? 46 : 0;
  const g2 = body.h ? 48 : 0;
  const room = a.h - head.h - body.h - g1 - g2;
  if (room < 240) return null;
  const w = Math.min(a.w, room * ratio);
  const h = w / ratio;
  const left = cc ? a.x + (a.w - w) / 2 : a.x;
  const box = { x: left, y: a.y + head.h + g1 + (room - h) / 2, w, h };
  const parts: Item[] = [picture(c, p, box, true)];
  if (!info?.drawing) {
    if (c.th.picture.edge === 'plate') parts.push(path(box.x - 12, box.y - 12, w + 24, h + 24, `M0 0H${w + 24}V${h + 24}H0Z`, { stroke: c.pal.ink, sw: 2 }));
    if (c.th.picture.edge === 'ticks') parts.push(...ticks(c, box));
  }
  return page(c, [parts, shiftAll(head.items, a.x, a.y), place(body, a.x, a.y + a.h - body.h)], { body, head, fill: 0.9 });
}

/* The list of settings for a slide */

export type Setting = { id: string; frame: FrameId; variant: Variant; base: number; build: () => Page | null };

export function settingsFor(c: Ctx, s: Slide, variantsOf: (c: Ctx, b: Block[]) => [Variant, number][], reverse: (c: Ctx) => Ctx): Setting[] {
  const out: Setting[] = [];
  const add = (frame: FrameId, variant: Variant, base: number, build: () => Page | null) => out.push({ id: variant === 'none' || variant === 'poster' ? frame : `${frame} ${variant}`, frame, variant, base, build });
  const pics = s.blocks.filter((b): b is Picture => b.t === 'picture');
  const rest = s.blocks.filter((b) => b.t !== 'picture');
  const kind = bodyKind(s.blocks);

  if (pics.length === 1) {
    const p = pics[0]!;
    const words = rest.reduce((a, b) => a + ('inl' in b ? wordCount(b.inl) : 30), 0);
    const portrait = (c.pics[p.ref]?.w ?? 3) < (c.pics[p.ref]?.h ?? 2);
    const v = variantsOf(c, rest).sort((x, y) => y[1] - x[1])[0]![0];
    add('bleed', 'none', (words <= 14 ? 1.9 : -0.2) + (s.index === 0 ? 1.4 : 0), () => bleed(c, s, p, rest));
    if (!c.tall && (s.title || rest.length || p.caption.length)) {
      add('right', 'none', 1.5 + (portrait ? 0.5 : 0), () => beside(c, s, p, rest, 'right', v));
      add('left', 'none', 1.4 + (portrait ? 0.5 : 0), () => beside(c, s, p, rest, 'left', v));
    }
    add('strip', 'none', portrait && !c.tall ? 0 : c.tall ? 1.8 : 0.9, () => strip(c, s, p, rest, v));
    add('sill', 'none', portrait && !c.tall ? -0.4 : 0.5, () => strip(c, s, p, rest, v, true));
    add('plate', 'none', words <= 24 ? 1 : 0.3, () => plate(c, s, p, rest, v));
  }

  // A title with a line or 2 opens the deck on a page made for it.
  if (isCover(s)) add('cover', 'poster', s.index === 0 ? 7 : 0.9, () => cover(c, s));
  const statement = (kind === 'none' && s.title) || (kind === 'text' && s.blocks.length <= (s.title ? 1 : 2) && s.blocks.reduce((a, b) => a + ('inl' in b ? wordCount(b.inl) : 0), 0) <= (s.title ? 16 : 14));
  if (statement) {
    const b = (kind === 'none' || !s.title ? 2.4 : 1.3) + (s.index === 0 ? 1.2 : 0);
    add('poster', 'poster', b, () => poster(c, s, 'poster'));
    add('low', 'poster', b - 0.2, () => poster(c, s, 'low'));
    if (c.th.title.align !== 'center') add('center', 'poster', b - 0.6, () => poster(c, s, 'center'));
    // Now and then a statement turns the page dark, or bright.
    add('reverse', 'poster', b - (s.index % 3 === 0 && s.index > 0 ? -0.8 : 0.4), () => poster(reverse(c), s, c.th.title.align === 'center' ? 'poster' : 'low'));
    add('quiet', 'poster', b - 1.2, () => poster(c, s, 'quiet'));
    if (kind === 'none' || !s.title) return out;
  }

  if (pics.length === 1 && kind === 'gallery') return out;
  const mixedPic = pics.length === 1 ? -2.4 : 0;
  for (const [v, w] of variantsOf(c, s.blocks)) {
    add('top', v, w + 0.6 + mixedPic, () => top(c, s, v));
    if (s.title) {
      const tight = v === 'columns' || v === 'across' || v === 'grid' || v === 'beside' ? -0.8 : 0.3;
      add('rail', v, w + tight + mixedPic, () => rail(c, s, v));
      add('split', v, w + tight * 0.8 + mixedPic, () => split(c, s, v));
      add('foot', v, w - 0.2 + mixedPic, () => foot(c, s, v));
      add('band', v, w - 0.5 + mixedPic, () => top(reverse(c), s, v));
    } else add('band', v, w - 0.3 + mixedPic, () => top(reverse(c), s, v));
    if (v === 'text' || v === 'large' || v === 'display' || v === 'italic' || v === 'row' || v === 'plain' || v === 'table' || v === 'code') {
      add('quiet', v, w - (s.title ? 0.7 : 0.4) + mixedPic, () => quiet(c, s, v));
      if (v !== 'plain') add('center', v, w - 0.6 + mixedPic, () => center(c, s, v));
    }
  }
  return out;
}

export { displayStyle };
