import { bodyStyle, type Ctx, palette, type Set } from './context';
import { fitBody, variants } from './forms';
import { furniture, type Page, reversed, settingsFor } from './frames';
import { joinUnits, parseDeck, parseSlide, slideUnits } from './parse';
import { moveItem, setText, wordCount } from './text';
import { headingFonts, textFonts, themeById } from './themes';
import type { Block, Deck, DeckMeta, FormatId, Inline, Item, Pictures, Scene, Slide } from './types';

export const FORMATS: Record<FormatId, { w: number; h: number; name: string }> = {
  '16:9': { w: 1920, h: 1080, name: 'Wide, 16:9' },
  '4:3': { w: 1440, h: 1080, name: 'Classic, 4:3' },
  '9:16': { w: 1080, h: 1920, name: 'Tall, 9:16' }
};

export function context(meta: DeckMeta, index: number, count: number, pics: Pictures): Ctx {
  const th = themeById(meta.theme);
  const { w: W, h: H } = FORMATS[meta.format];
  const tall = H > W;
  const k = tall ? 0.92 : W < 1500 ? 0.82 : 1;
  const custom = !!(meta.paper || meta.accent);
  const base = { paper: meta.paper ?? th.colors.paper, ink: th.colors.ink, accent: meta.accent ?? th.colors.accent, custom };
  const head = meta.display ? headingFonts[meta.display] : undefined;
  const text = meta.text ? textFonts[meta.text] : undefined;
  const f = {
    ...th.fonts,
    ...(head ? { display: head.face } : {}),
    ...(text ? { text: text.text, bold: text.bold, italic: text.italic, label: th.fonts.label === th.fonts.bold ? text.bold : text.text } : {})
  };
  const mx = Math.round(th.grid.mx * (tall ? 0.72 : W < 1500 ? 0.72 : 1));
  const top = Math.round(th.grid.top * k * (tall ? 1.15 : 1));
  const bottom = Math.round(th.grid.bottom * k * (tall ? 1.15 : 1));
  return {
    th: head && !['gothic-400'].includes(head.face) && th.title.justify ? { ...th, title: { ...th.title, lh: 0.96, max: 300, head: 120 } } : th,
    f,
    pal: palette(th.ground({ ...base, index, reverse: false })),
    W,
    H,
    tall,
    k,
    area: { x: mx, y: top, w: W - mx * 2, h: H - top - bottom },
    pics,
    title: meta.title,
    index,
    count
  };
}

const baseColors = (meta: DeckMeta) => {
  const th = themeById(meta.theme);
  return { paper: meta.paper ?? th.colors.paper, ink: th.colors.ink, accent: meta.accent ?? th.colors.accent, custom: !!(meta.paper || meta.accent) };
};

function score(c: Ctx, base: number, frame: string, p: Page): number {
  const pref = c.th.prefer[(frame === 'band' ? 'reverse' : frame) as 'top'] ?? 0;
  const size = Math.max(-1.2, Math.min(0.8, Math.log2(p.body / (c.th.body.max * 0.86)))) * 2;
  const title = Math.max(-1.5, Math.min(0.5, Math.log2(p.title / c.th.title.head))) * 0.7;
  const empty = Math.max(0, 0.5 - p.fill) * 1.6;
  return base + pref + size + title - empty - p.widows * 0.18 - (p.broken ? 4 : 0);
}

export type Laid = {
  /** The pages the slide needs: 1, unless it holds too much. */
  scenes: Scene[];
  /** Every setting that works, best first. */
  options: Scene[];
  over: boolean;
  /** The pinned setting could not hold the words. */
  pinFailed: boolean;
};

const toScene = (c: Ctx, id: string, p: Page, s: number): Scene => ({ w: c.W, h: c.H, bg: p.bg, items: p.items, setting: id, score: s, bodySize: p.body });

/** Everything at the smallest sizes, for slides no other setting can hold. */
function manuscript(c: Ctx, s: Slide): Page | null {
  const a = c.area;
  const items: Item[] = [];
  let y = 0;
  if (s.title) {
    const t = setText(s.title, a.w, bodyStyle(c, wordCount(s.title) > 40 ? 28 : 40, { face: c.f.bold, whole: false, balance: true, role: 'title', lh: 1.18 }));
    if (!t || t.h > a.h) return null;
    items.push(t);
    y = t.h + 40;
  }
  const small: Ctx = { ...c, th: { ...c.th, body: { ...c.th.body, align: 'left', max: 30, lh: 1.32 }, title: { ...c.th.title, caps: false, justify: false } } };
  if (s.blocks.length) {
    let done: Set | null = null;
    for (const [v] of variants(small, s.blocks)) {
      done = fitBody(small, s.blocks, { x: 0, y: 0, w: a.w, h: a.h - y }, v);
      if (done) break;
    }
    if (!done) return null;
    items.push(...done.items.map((i) => moveItem(i, 0, y)));
    y += done.h;
  }
  items.forEach((i) => moveItem(i, a.x, a.y));
  const f = furniture(c);
  return { items: [...f.back, ...items, ...f.front], bg: c.pal.bg, body: 24, title: 40, fill: 1, widows: 0, broken: false };
}

function blank(c: Ctx): Scene {
  const f = furniture(c);
  return { w: c.W, h: c.H, bg: c.pal.bg, items: [...f.back, ...f.front], setting: 'blank', score: 0, bodySize: 40 };
}

function settle(c: Ctx, s: Slide, meta: DeckMeta, all: boolean): { options: Scene[]; pinFailed: boolean } {
  const base = baseColors(meta);
  const list = settingsFor(c, s, variants, (x) => reversed(x, base));
  if (s.pin && !all) {
    const pinned = list.find((o) => o.id === s.pin);
    const p = pinned?.build();
    if (p) return { options: [toScene(c, pinned!.id, p, 99)], pinFailed: false };
  }
  const options: Scene[] = [];
  let best = -Infinity;
  // Most promising first, so hopeless settings can be skipped while typing.
  const guess = (o: (typeof list)[number]) => o.base + (c.th.prefer[(o.frame === 'band' ? 'reverse' : o.frame) as 'top'] ?? 0);
  for (const o of list.sort((a, b) => guess(b) - guess(a))) {
    if (!all && guess(o) + 2 < best) break;
    const p = o.build();
    if (!p) continue;
    const sc = score(c, o.base, o.frame, p);
    best = Math.max(best, sc);
    options.push(toScene(c, o.id, p, sc));
  }
  options.sort((a, b) => b.score - a.score);
  if (!options.length || (options[0]!.score < -2 && options.length < 2)) {
    const m = manuscript(c, s);
    if (m) options.push(toScene(c, 'manuscript', m, -9));
  }
  return { options, pinFailed: !!s.pin && !all };
}

const isEmpty = (s: Slide) => !s.title && !s.blocks.length;

/**
 * Sets 1 slide. When the words cannot fit at 24 px or more, the slide runs on
 * to more pages, so nothing is ever cut off.
 */
export function layoutSlide(text: string, s: Slide, meta: DeckMeta, count: number, pics: Pictures, all = false): Laid {
  const c = context(meta, s.index, count, pics);
  if (isEmpty(s)) return { scenes: [blank(c)], options: [blank(c)], over: false, pinFailed: false };
  const { options, pinFailed } = settle(c, s, meta, all);
  if (options.length) {
    const pinned = s.pin ? options.find((o) => o.setting === s.pin) : undefined;
    return { scenes: [pinned ?? options[0]!], options, over: false, pinFailed: pinFailed && !pinned };
  }
  const parts = splitText(text, s, meta, count, pics);
  const scenes = parts.map((p) => {
    const ps = detached(p, s.index);
    const r = settle(c, ps, meta, false).options[0];
    return r ?? blank(c);
  });
  return { scenes, options: scenes.slice(0, 1), over: true, pinFailed: false };
}

/** A part of a slide, parsed on its own; it has no place in the source yet. */
function detached(src: string, index: number): Slide {
  const s = parseSlide(src, 0, src.length, index);
  const strip = (inl: Inline[]) => inl.forEach((i) => (i.from = -1));
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) {
      if (v.length && typeof v[0] === 'object' && v[0] && 'text' in v[0] && 'from' in v[0]) strip(v as Inline[]);
      else v.forEach(walk);
    } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(s);
  return s;
}

/** Splits a slide that holds too much into sources that each fit. */
export function splitText(text: string, s: Slide, meta: DeckMeta, count: number, pics: Pictures): string[] {
  const c = context(meta, s.index, count, pics);
  const words = s.title ? wordCount(s.title) : 0;
  let title = s.titleRange ? text.slice(...s.titleRange) : '';
  const units = slideUnits(text, s);
  if (words > 40) {
    // A heading this long is really text.
    const inner = title.replace(/^#+\s*/, '');
    title = '';
    units.unshift(...slideUnits(inner, parseSlide(inner, 0, inner.length, 0)).map((u) => ({ ...u, kind: 'p-1' })));
  }
  const source = (part: typeof units) => (title ? `${title}\n\n` : '') + joinUnits(part);
  const fits = (part: typeof units) => {
    const r = settle(c, detached(source(part), s.index), meta, false).options[0];
    return !!r && r.bodySize >= 28;
  };
  const out: string[] = [];
  let at = 0;
  while (at < units.length) {
    // Largest run of units that fits, found by halving.
    let lo = 1;
    let hi = Math.min(units.length - at, 60);
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(units.slice(at, at + mid))) lo = mid;
      else hi = mid - 1;
    }
    out.push(source(units.slice(at, at + lo)));
    at += lo;
  }
  if (!out.length) out.push(title);
  return out;
}

export type PageRef = {
  slide: number;
  part: number;
  parts: number;
  scene: Scene;
  /** Add this to a run's `from` to find it in the text as it is now. */
  shift: number;
};

const memo = new Map<string, Laid & { at: number }>();

/** Sets a slide, reusing the result while its words and the theme are the same. */
export function layoutCached(text: string, s: Slide, meta: DeckMeta, count: number, pics: Pictures): Laid & { at: number } {
  const marks = s.blocks.map((b: Block) => (b.t === 'picture' ? (pics[b.ref]?.lum.slice(0, 8) ?? '-') : '')).join('');
  const key = [text.slice(s.from, s.notesFrom >= 0 ? s.notesFrom : s.to), s.index, count, meta.theme, meta.format, meta.paper, meta.accent, meta.display, meta.text, meta.title, marks].join('\u0001');
  let r = memo.get(key);
  if (!r) {
    r = { ...layoutSlide(text, s, meta, count, pics), at: s.from };
    if (memo.size > 900) for (const k of [...memo.keys()].slice(0, 300)) memo.delete(k);
    memo.set(key, r);
  }
  return r;
}

/** All pages of a deck, in order. */
export function layoutDeck(text: string, pics: Pictures, deck: Deck = parseDeck(text)): PageRef[] {
  return deck.slides.flatMap((s) => {
    const { scenes, at } = layoutCached(text, s, deck.meta, deck.slides.length, pics);
    return scenes.map((scene, part) => ({ slide: s.index, part, parts: scenes.length, scene, shift: s.from - at }));
  });
}
