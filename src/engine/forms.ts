import { chartForm } from './charts';
import { mix, readable } from './color';
import {
  bodyStyle,
  type Box,
  circle,
  type Ctx,
  displayStyle,
  fitTitle,
  gapOf,
  labelStyle,
  line,
  MIN,
  n1,
  onGround,
  path,
  place,
  put,
  rect,
  type Set,
  SIZES
} from './context';
import { advance, face, widthEm } from './measure';
import { plain, setText, span, type SetText, wordCount } from './text';
import type { Block, ChartKind, Inline, Item, Picture, TextItem, Treatment } from './types';

export type Variant = string;

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx'];

const bold = (inl: Inline[]): Inline[] => inl.map((i) => ({ ...i, b: true }));

/** "Lead" and "rest" as one run of text, the lead in bold. */
const leadIn = (head: Inline[], sep: string, body: Inline[]): Inline[] => [...bold([...head, { text: sep, from: -1 }]), ...body];

/** Text that lost its lead starts with a capital. */
const sentence = (inl: Inline[]): Inline[] => inl.map((x, i) => (i ? x : { ...x, text: x.text.charAt(0).toUpperCase() + x.text.slice(1) }));

const measureCap = (c: Ctx, size: number) => widthEm('nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', c.f.text) * size * 1.02;

/* Text */

function textForm(c: Ctx, inls: Inline[][], w: number, size: number, center: boolean, cap = true): Set | null {
  const mw = cap ? Math.min(w, Math.max(measureCap(c, size), 620)) : w;
  const items: Item[] = [];
  let y = 0;
  let widows = 0;
  let broken = false;
  for (const inl of inls) {
    const t = setText(inl, mw, bodyStyle(c, size, { align: center ? 'center' : 'left', balance: center }));
    if (!t) return null;
    if (items.length) y += size * 0.62;
    items.push(put(t, center ? (w - mw) / 2 : 0, y));
    y += t.h;
    if (t.widow) widows++;
    broken ||= t.broken;
  }
  return { items, h: y, size, widows, broken };
}

/** Long text in 2 or 3 even columns, broken between lines. */
function textColumns(c: Ctx, inls: Inline[][], box: Box, size: number, n: number): Set | null {
  const gap = Math.max(c.th.grid.gap, size * 1.4);
  const cw = (box.w - gap * (n - 1)) / n;
  if (cw < size * 9) return null;
  const all: { t: SetText; line: number; before: number }[] = [];
  let broken = false;
  inls.forEach((inl, p) => {
    const t = setText(inl, cw, bodyStyle(c, size));
    if (!t) return (broken = true);
    broken ||= t.broken;
    t.lines.forEach((_, k) => all.push({ t, line: k, before: k === 0 && p > 0 ? size * 0.62 : 0 }));
    return undefined;
  });
  if (!all.length) return null;
  const step = size * c.th.body.lh;
  const per = Math.ceil(all.length / n);
  const items: Item[] = [];
  let maxH = 0;
  let at = 0;
  const cap = face(c.f.text).cap * size;
  for (let col = 0; col < n && at < all.length; col++) {
    let y = 0;
    let take = Math.min(per, all.length - at);
    // Never leave 1 line of a paragraph alone at the foot of a column.
    const next = all[at + take];
    if (next && next.line === 1 && take > 1 && (all.length - at - take + 1) <= (n - col - 1) * per) take--;
    let cur: TextItem | null = null;
    for (let k = 0; k < take; k++, at++) {
      const l = all[at]!;
      if (k && l.before) y += l.before;
      const src = l.t.lines[l.line]!;
      if (!cur || l.line === 0) {
        cur = { ...l.t, lines: [], x: col * (cw + gap), y, w: cw, h: 0 };
        items.push(cur);
      }
      cur.lines.push({ ...src, x: src.x + cur.x, y: y + cap, runs: src.runs });
      cur.h = y + cap + size * 0.24 - cur.y;
      y += step;
      maxH = Math.max(maxH, y - step + cap + size * 0.24);
    }
  }
  if (at < all.length) return null;
  return { items, h: maxH, size, broken };
}

/* Lists */

type ListBlock = Extract<Block, { t: 'list' }>;

/** The mark in front of a list item, in the theme's manner. */
function marker(c: Ctx, ordered: boolean, i: number, size: number, level: number): { items: Item[]; w: number } {
  const kind = c.th.list;
  const cap = face(c.f.text).cap * size;
  if (ordered) {
    const label = kind === 'roman' ? `${ROMAN[i] ?? i + 1}.` : `${i + 1}`;
    const st = kind === 'number' || kind === 'none' ? displayStyle(c, Math.max(MIN, size * 1.02), { color: c.pal.accentText, role: 'label', align: 'left', whole: false }) : bodyStyle(c, size, { face: kind === 'roman' ? c.f.italic : c.f.bold, color: c.pal.accentText, role: 'label', whole: false });
    const t = setText(span(label), 1e4, st)!;
    return { items: [put(t, 0, t.size === size ? 0 : cap - t.lines[0]!.y)], w: Math.max(t.w + size * 0.5, size * (kind === 'roman' ? 1.7 : 1.3)) };
  }
  if (level > 0 || kind === 'dash' || kind === 'roman') return { items: [rect(0, cap * 0.5 - 1.5, size * 0.42, Math.max(2, size * 0.05), c.pal.accentText)], w: size * 0.9 };
  if (kind === 'number') return { items: [path(0, cap * 0.12, size * 0.5, cap * 0.8, `M${n1(size * 0.06)} 0L${n1(size * 0.5)} ${n1(cap * 0.12)}L${n1(size * 0.42)} ${n1(cap * 0.8)}L0 ${n1(cap * 0.66)}Z`, { fill: c.pal.accent })], w: size * 0.95 };
  if (kind === 'bar') return { items: [rect(0, 0, Math.max(8, size * 0.24), cap, c.pal.ink)], w: size * 0.85 };
  if (kind === 'square') return { items: [path(0, cap * 0.5 - size * 0.24, size * 0.48, size * 0.48, `M1.5 1.5H${n1(size * 0.48 - 1.5)}V${n1(size * 0.48 - 1.5)}H1.5Z`, { stroke: c.pal.accent, sw: 3 })], w: size * 1.1 };
  return { items: [], w: 0 };
}

function listPlain(c: Ctx, b: ListBlock, w: number, size: number, center: boolean, ruled: boolean): Set | null {
  const items: Item[] = [];
  let y = 0;
  let n = 0;
  let widows = 0;
  let broken = false;
  let widest = 0;
  const gap = ruled ? size * 0.55 : size * 0.62;
  const both = ruled && b.items.every((i) => i.head && i.body && i.level === 0) && w > size * 22;
  const mw = ruled ? w : Math.min(w, Math.max(measureCap(c, size) * 1.05, 640));
  for (const it of b.items) {
    const s = it.level ? Math.max(MIN, size * 0.84) : size;
    const indent = it.level ? size * 1.3 : 0;
    if (items.length) y += it.level ? gap * 0.6 : gap;
    if (ruled && !it.level) {
      items.push(rect(0, y, w, c.th.rule.thin, c.pal.ink));
      y += c.th.rule.thin + gap;
    }
    const m = marker(c, b.ordered && !it.level, it.level ? 0 : n, s, it.level);
    if (!it.level) n++;
    const x = indent + m.w;
    let h = 0;
    if (both) {
      const lw = w * 0.34;
      const a = setText(bold(it.head!), lw - x, bodyStyle(c, s));
      const d = setText(sentence(it.body!), w - lw - size, bodyStyle(c, s));
      if (!a || !d) return null;
      items.push(put(a, x, y), put(d, lw + size, y));
      h = Math.max(a.h, d.h);
      widest = w;
    } else {
      const t = setText(it.head && it.body ? leadIn(it.head, it.sep ?? ' ', it.body) : it.inl, mw - x, bodyStyle(c, s));
      if (!t) return null;
      items.push(put(t, x, y));
      h = t.h;
      widest = Math.max(widest, x + t.w);
      if (t.widow) widows++;
      broken ||= t.broken;
    }
    for (const mi of m.items) items.push(put(mi, indent, y));
    y += h;
  }
  if (ruled) {
    y += gap;
    items.push(rect(0, y, w, c.th.rule.thin, c.pal.ink));
    y += c.th.rule.thin;
  }
  if (center && !ruled) items.forEach((i) => put(i, (w - widest) / 2, 0));
  return { items, h: y, size, widows, broken };
}

/** Parallel points side by side, each under its own rule. */
function listColumns(c: Ctx, b: ListBlock, box: Box, size: number, cols: number, big: boolean): Set | null {
  if (b.items.some((i) => i.level)) return null;
  const n = b.items.length;
  const gap = Math.max(c.th.grid.gap, size);
  const cw = (box.w - gap * (cols - 1)) / cols;
  if (cw < size * (size > 34 ? 9.4 : 5.6)) return null;
  const items: Item[] = [];
  const rows = Math.ceil(n / cols);
  const pics = b.items.some((i) => i.pic);
  const center = c.th.body.align === 'center' && !pics;
  let y = 0;
  let widows = 0;
  let broken = false;
  // Set the text first so every row shares its baselines.
  const cells = b.items.map((it, i) => {
    const align = center ? ('center' as const) : ('left' as const);
    const head = it.head ? setText(bold(it.head), cw, bodyStyle(c, Math.min(SIZES[0]!, size * (big ? 1.35 : 1.16)), { align, balance: true, lh: 1.14 })) : null;
    const t = setText(it.body ? sentence(it.body) : it.inl, cw, bodyStyle(c, size, { align, balance: !it.head }));
    const numbered = b.ordered;
    const label = numbered
      ? setText(span(c.th.list === 'roman' ? `${ROMAN[i] ?? i + 1}` : `${i + 1}`), cw, displayStyle(c, Math.min(size * (big ? 3.4 : 2.2), 150), { role: 'label', align, color: c.pal.accentText, whole: false }))
      : null;
    if (!t || (it.head && !head)) return null;
    if (t.widow) widows++;
    broken ||= t.broken || !!head?.broken;
    return { head, t, label, pic: it.pic };
  });
  if (cells.some((x) => !x)) return null;
  const textH = cells.map((x) => (x!.label ? x!.label.h + size * 0.5 : 0) + (x!.head ? x!.head.h + size * 0.42 : 0) + x!.t.h);
  const rule = c.th.rule.thick;
  const topPad = rule + size * 0.7;
  const rowGap = size * 1.3;
  let need = 0;
  for (let r = 0; r < rows; r++) need += topPad + Math.max(...textH.slice(r * cols, r * cols + cols)) + (r ? rowGap : 0);
  let picH = 0;
  if (pics) {
    picH = Math.min((box.h - need) / rows - size * 0.6, cw * 0.95);
    if (picH < 150) return null;
  }
  for (let r = 0; r < rows; r++) {
    if (r) y += rowGap;
    const row = cells.slice(r * cols, r * cols + cols);
    const labelH = Math.max(0, ...row.map((x) => x!.label?.h ?? 0));
    const headH = Math.max(0, ...row.map((x) => x!.head?.h ?? 0));
    let deep = 0;
    row.forEach((cell, i) => {
      const x = i * (cw + gap);
      let cy = y;
      if (cell!.pic) items.push(picture(c, cell!.pic, { x, y: cy, w: cw, h: picH }, true));
      if (pics) cy += picH + size * 0.6;
      items.push(rect(x, cy, cw, rule, c.th.chart === 'solid' ? c.pal.ink : c.pal.accent));
      cy += topPad;
      if (labelH) {
        if (cell!.label) items.push(put(cell!.label, x, cy));
        cy += labelH + size * 0.5;
      }
      if (headH) {
        if (cell!.head) items.push(put(cell!.head, x, cy + headH - cell!.head.h));
        cy += headH + size * 0.42;
      }
      items.push(put(cell!.t, x, cy));
      deep = Math.max(deep, cy + cell!.t.h - y);
    });
    y += deep;
  }
  return { items, h: y, size, widows, broken };
}

/** Rows with a large number in front, for steps. */
function listLedger(c: Ctx, b: ListBlock, w: number, size: number): Set | null {
  if (b.items.some((i) => i.level || i.pic)) return null;
  const big = Math.min(size * 2.3, 150);
  const labels = b.items.map((_, i) => setText(span(c.th.list === 'roman' ? (ROMAN[i] ?? `${i + 1}`) : `${i + 1}`), 1e4, displayStyle(c, big, { role: 'label', color: c.pal.accentText, align: 'left', whole: false }))!);
  const lw = Math.max(...labels.map((l) => l.w)) + size;
  const items: Item[] = [];
  let y = 0;
  let widows = 0;
  let broken = false;
  for (const [i, it] of b.items.entries()) {
    const head = it.head ? setText(bold(it.head), w - lw, bodyStyle(c, size * 1.12, { lh: 1.15 })) : null;
    const t = setText(it.body ? sentence(it.body) : it.inl, Math.min(w - lw, Math.max(measureCap(c, size), 600)), bodyStyle(c, size));
    if (!t || (it.head && !head)) return null;
    items.push(rect(0, y, w, c.th.rule.thin, c.pal.ink));
    y += c.th.rule.thin + size * 0.55;
    const th = (head ? head.h + size * 0.34 : 0) + t.h;
    const l = labels[i]!;
    items.push(put(l, 0, y));
    let ty = y + (th < l.h ? (l.h - th) / 2 : 0);
    if (head) {
      items.push(put(head, lw, ty));
      ty += head.h + size * 0.34;
    }
    items.push(put(t, lw, ty));
    y += Math.max(th, l.h) + size * 0.5;
    if (t.widow) widows++;
    broken ||= t.broken;
  }
  return { items, h: y, size, widows, broken };
}

/* Numbers */

type Figures = Extract<Block, { t: 'figures' }>;

function figureRow(c: Ctx, b: Figures, box: Box, size: number, cols: number): Set | null {
  const n = b.items.length;
  const gap = Math.max(c.th.grid.gap, size);
  const cw = (box.w - gap * (cols - 1)) / cols;
  if (cw < 170) return null;
  const rows = Math.ceil(n / cols);
  const center = c.th.body.align === 'center';
  const align = center ? ('center' as const) : ('left' as const);
  const labels = b.items.map((i) => setText(i.label, n === 1 ? Math.min(cw, size * 24) : cw, bodyStyle(c, size, { align, balance: true, lh: Math.min(1.25, c.th.body.lh) })));
  if (labels.some((l) => !l)) return null;
  const labH = Math.max(...labels.map((l) => l!.h));
  const rowGap = size * 1.5;
  const room = (box.h - rowGap * (rows - 1)) / rows - labH - size * 0.8 - (n > 1 ? c.th.rule.thick + size * 0.7 : 0);
  // All numbers share 1 size, so their baselines and heights line up.
  let vs: (SetText | null)[] = [];
  let v = 0;
  for (const s of [640, 560, 480, 420, 360, 310, 270, 235, 205, 180, 158, 138, 120, 104, 90, 78, 68, 58, 50]) {
    if (s < size * 1.5) break;
    vs = b.items.map((i) => setText(i.value, cw, displayStyle(c, s, { align, role: 'figure', color: n === 1 ? c.pal.accentText : c.pal.ink, maxLines: 1 })));
    if (vs.every((t) => t && t.h <= room)) {
      v = s;
      break;
    }
  }
  if (!v) return null;
  const vh = Math.max(...vs.map((t) => t!.h));
  const items: Item[] = [];
  let y = 0;
  let broken = false;
  for (let r = 0; r < rows; r++) {
    if (r) y += rowGap;
    if (n > 1) {
      for (let i = 0; i < Math.min(cols, n - r * cols); i++) items.push(rect(i * (cw + gap), y, cw, c.th.rule.thick, c.pal.accent));
      y += c.th.rule.thick + size * 0.7;
    }
    for (let i = 0; i < cols && r * cols + i < n; i++) {
      const k = r * cols + i;
      const x = i * (cw + gap);
      items.push(put(vs[k]!, x, y + vh - vs[k]!.h));
      items.push(put(labels[k]!, center && n === 1 ? x + (cw - Math.min(cw, size * 24)) / 2 : x, y + vh + size * 0.45));
      broken ||= labels[k]!.broken;
    }
    y += vh + size * 0.45 + labH;
  }
  return { items, h: y, size: Math.max(size, Math.min(v * 0.3, 70)), broken };
}

function figureLedger(c: Ctx, b: Figures, box: Box, size: number): Set | null {
  const n = b.items.length;
  const pad = size * 0.55;
  const room = box.h / n - pad * 2 - c.th.rule.thin;
  for (const s of [300, 260, 220, 190, 165, 142, 124, 108, 94, 82, 72, 62, 54, 46]) {
    if (s < size * 1.2) break;
    const vs = b.items.map((i) => setText(i.value, box.w * 0.55, displayStyle(c, s, { align: 'left', role: 'figure', maxLines: 1 })));
    if (vs.some((t) => !t || t.h > room)) continue;
    const vw = Math.max(...vs.map((t) => t!.w)) + size * 1.4;
    const ls = b.items.map((i) => setText(i.label, box.w - vw, bodyStyle(c, size)));
    if (box.w - vw < size * 6 || ls.some((t) => !t || t.h > room)) continue;
    const items: Item[] = [];
    let y = 0;
    const vh = Math.max(...vs.map((t) => t!.h));
    vs.forEach((t, i) => {
      items.push(rect(0, y, box.w, c.th.rule.thin, c.pal.ink));
      y += c.th.rule.thin + pad;
      items.push(put(t!, vw - size * 1.4 - t!.w, y));
      const l = ls[i]!;
      items.push(put(l, vw, l.lines.length === 1 ? y + t!.lines[0]!.y - (t!.y || 0) - l.lines[0]!.y : y + Math.max(0, (vh - l.h) / 2)));
      y += Math.max(vh, l.h) + pad;
    });
    if (y > box.h) continue;
    return { items, h: y, size: Math.max(size, s * 0.3) };
  }
  return null;
}

/* Quotes */

function quoteForm(c: Ctx, b: Extract<Block, { t: 'quote' }>, box: Box, size: number, display: boolean, center: boolean): Set | null {
  const first = plain(b.inl)[0] ?? '';
  const marked = /["“‘']/.test(first);
  const inl = marked ? b.inl : [{ text: '“', from: -1 }, ...b.inl.map((i) => ({ ...i })), { text: '”', from: -1 }];
  const align = center ? ('center' as const) : ('left' as const);
  // The marks hang outside the text, so the words keep a straight edge.
  const wood = display && c.th.title.justify ? fitTitle(c, inl, box.w, box.h * 0.72, 330) : null;
  if (wood) {
    const src = b.source.length ? setText(b.source, box.w, labelStyle(c, { size: 34, color: c.pal.accentText, whole: false })) : null;
    const items = [...wood.items];
    if (src) items.push(put(src, 0, wood.h + 48));
    return { items, h: wood.h + (src ? 48 + src.h : 0), size };
  }
  const t = display
    ? setText(inl, box.w, displayStyle(c, size * 1.25, { align, role: 'text', caps: false, lh: 1.08, track: c.th.title.track * 0.4, flush: c.th.title.justify }))
    : setText(inl, Math.min(box.w, measureCap(c, size) * 0.9), bodyStyle(c, size, { face: c.f.italic, balance: true, align, lh: 1.26 }));
  if (!t) return null;
  const items: Item[] = [put(t, center && !display ? (box.w - Math.min(box.w, measureCap(c, size) * 0.9)) / 2 : 0, 0)];
  let h = t.h;
  if (b.source.length) {
    const s = setText(b.source, center ? box.w : box.w - 100, labelStyle(c, { size: Math.max(c.th.label.size, Math.min(size * 0.62, 36)), color: c.pal.accentText, align, whole: false }));
    if (!s) return null;
    h += size * 0.9;
    if (center) items.push(put(s, 0, h));
    else {
      items.push(rect(0, h + s.size * 0.3, 56, Math.max(2, c.th.rule.thin), c.pal.accentText));
      items.push(put(s, 80, h));
    }
    h += s.h;
  }
  return { items, h, size: display ? size * 1.1 : size, widows: t.widow ? 1 : 0, broken: t.broken };
}

/* Tables */

type Table = Extract<Block, { t: 'table' }>;

function tableForm(c: Ctx, b: Table, box: Box, size: number): Set | null {
  const cols = b.head.length;
  const padX = size * 0.9;
  const natural = (inl: Inline[], strong: boolean) => setText(strong ? bold(inl) : inl, 1e5, bodyStyle(c, size, { whole: false }))?.w ?? 0;
  const want = b.head.map((h, i) => Math.max(natural(h, true), ...b.rows.map((r) => natural(r[i]!, i === 0))) + padX);
  const total = want.reduce((a, v) => a + v, 0);
  let widths = want;
  if (total > box.w) {
    // Numbers keep their width; words share what is left.
    const fixed = want.map((w, i) => (b.numeric[i] || w < size * 5 ? w : 0));
    const left = box.w - fixed.reduce((a, v) => a + v, 0);
    const loose = want.reduce((a, w, i) => a + (fixed[i] ? 0 : Math.sqrt(w)), 0);
    widths = want.map((w, i) => fixed[i] || (left * Math.sqrt(w)) / loose);
    if (widths.some((w) => w < size * 2) || widths.reduce((a, v) => a + v, 0) > box.w + 1) return null;
  } else {
    const extra = (Math.min(box.w, total * 1.7) - total) / cols;
    widths = want.map((w) => w + extra);
  }
  const tw = widths.reduce((a, v) => a + v, 0);
  const items: Item[] = [];
  let y = 0;
  let broken = false;
  const padY = size * 0.46;
  const row = (cells: Inline[][], head: boolean) => {
    let x = 0;
    let deep = 0;
    const set: { t: SetText; x: number }[] = [];
    for (let i = 0; i < cols; i++) {
      const num = b.numeric[i];
      const t = setText(head || i === 0 ? bold(cells[i]!) : cells[i]!, widths[i]! - padX * 0.5, bodyStyle(c, size, { align: num ? 'right' : 'left', lh: 1.2, color: head ? c.pal.soft : c.pal.ink, whole: size > MIN }));
      if (!t) return false;
      if (cells[i]!.length) set.push({ t, x });
      deep = Math.max(deep, t.h);
      broken ||= t.broken;
      x += widths[i]!;
    }
    y += padY;
    set.forEach((s) => items.push(put(s.t, s.x, y)));
    y += deep + padY;
    return true;
  };
  if (!row(b.head, true)) return null;
  items.push(rect(0, y, tw, Math.max(c.th.rule.thin, Math.min(c.th.rule.thick, 6)), c.pal.ink));
  y += c.th.rule.thin;
  for (const [i, r] of b.rows.entries()) {
    if (!row(r, false)) return null;
    if (i < b.rows.length - 1) items.push(rect(0, y, tw, 1.5, mix(c.pal.bg, c.pal.ink, 0.4)));
    y += 1.5;
  }
  items.push(rect(0, y, tw, c.th.rule.thin, c.pal.ink));
  y += c.th.rule.thin;
  if (c.th.body.align === 'center') items.forEach((i) => put(i, (box.w - tw) / 2, 0));
  return { items, h: y, size, broken };
}

/* Code */

function codeForm(c: Ctx, b: Extract<Block, { t: 'code' }>, w: number, size: number): Set | null {
  const f = face(c.f.code);
  const cw = (advance(f, 'n') / 1000) * size;
  const pad = size * 0.9;
  const per = Math.floor((w - pad * 2) / cw);
  if (per < 12) return null;
  const longest = Math.max(...b.lines.map((l) => l.text.length));
  if (longest > per && size > MIN) return null;
  const step = size * 1.5;
  const items: Item[] = [];
  const box: TextItem = { t: 'text', role: 'code', x: pad, y: pad, w: 0, h: 0, size, lh: 1.5, track: 0, align: 'left', lines: [], on: c.pal.panel };
  const ink = readable(c.pal.ink, c.pal.panel, 7);
  const quiet = readable(mix(ink, c.pal.panel, 0.34), c.pal.panel, 4.6);
  const marked = new Set(b.marks);
  let y = pad + f.cap * size;
  b.lines.forEach((l, i) => {
    const on = marked.has(i + 1);
    const indent = /^\s*/.exec(l.text)![0].length;
    const text = l.text.trimEnd();
    let at = 0;
    const top = y;
    do {
      const lead = at ? Math.min(indent + 2, per - 10) : 0;
      const part = text.slice(at, at + per - lead);
      box.lines.push({
        x: pad + lead * cw,
        y,
        w: part.length * cw,
        runs: part ? [{ text: part, face: on ? c.f.code : c.f.code, color: marked.size && !on ? quiet : ink, x: 0, from: l.from < 0 ? -1 : l.from + at }] : []
      });
      box.w = Math.max(box.w, (lead + part.length) * cw);
      at += part.length || 1;
      y += step;
    } while (at < text.length);
    if (on) items.push(rect(0, top - step * 0.72, Math.max(8, size * 0.3), y - top, c.pal.accent));
  });
  box.h = y - step + size * 0.24 - pad;
  const h = y - step + size * 0.24 + pad;
  return { items: [rect(0, 0, w, h, c.pal.panel), ...items, box], h, size };
}

/* Timelines */

type Timeline = Extract<Block, { t: 'timeline' }>;

function timelineAcross(c: Ctx, b: Timeline, box: Box, size: number): Set | null {
  const n = b.items.length;
  if (n > 7) return null;
  const gap = size * 0.9;
  const cw = (box.w - gap * (n - 1)) / n;
  if (cw < size * (size > 34 ? 8 : 5)) return null;
  const dated = (k: number, lines: number) => b.items.map((i) => setText(i.date, cw, displayStyle(c, Math.min(size * k, 90), { role: 'label', align: 'left', lh: 1, maxLines: lines })));
  let dates = dated(1.7, 1);
  for (const k of [1.5, 1.3, 1.12]) if (dates.some((d) => !d)) dates = dated(k, 1);
  if (dates.some((d) => !d)) dates = dated(1.4, 3);
  const texts = b.items.map((i) => setText(sentence(i.inl), cw, bodyStyle(c, size, { lh: Math.min(1.3, c.th.body.lh) })));
  if (dates.some((d) => !d) || texts.some((t) => !t)) return null;
  const dh = Math.max(...dates.map((d) => d!.h));
  const items: Item[] = [];
  const ay = dh + size * 0.7;
  items.push(rect(0, ay, box.w, c.th.rule.thin, c.pal.ink));
  b.items.forEach((_, i) => {
    const x = i * (cw + gap);
    items.push(put(dates[i]!, x, dh - dates[i]!.h));
    items.push(rect(x, ay, Math.max(c.th.rule.thin * 1.6, 4), size * 0.8, c.pal.accent));
    items.push(put(texts[i]!, x, ay + size * 1.2));
  });
  return { items, h: ay + size * 1.2 + Math.max(...texts.map((t) => t!.h)), size, broken: texts.some((t) => t!.broken) };
}

function timelineDown(c: Ctx, b: Timeline, w: number, size: number, ruled: boolean): Set | null {
  const dates = b.items.map((i) => setText(i.date, w * 0.34, ruled ? bodyStyle(c, size, { face: c.f.bold }) : displayStyle(c, Math.min(size * 1.3, 90), { role: 'label', align: 'left', lh: 1.04 })));
  if (dates.some((d) => !d)) return null;
  const dw = Math.max(...dates.map((d) => d!.w));
  const x0 = dw + size * (ruled ? 1.2 : 2.6);
  const items: Item[] = [];
  let y = 0;
  let broken = false;
  const axis = dw + size * 1.3;
  const cap = face(c.f.text).cap * size;
  for (const [i, it] of b.items.entries()) {
    const t = setText(sentence(it.inl), Math.min(w - x0, Math.max(measureCap(c, size) * 1.1, 600)), bodyStyle(c, size));
    if (!t || w - x0 < size * 7) return null;
    const d = dates[i]!;
    if (ruled) {
      items.push(rect(0, y, w, c.th.rule.thin, c.pal.ink));
      y += c.th.rule.thin + size * 0.5;
    }
    const drop = Math.max(0, d.lines[0]!.y - cap);
    items.push(put(d, ruled ? 0 : dw - d.w, y));
    items.push(put(t, x0, y + drop));
    if (!ruled) items.push(rect(axis - size * 0.24, y + drop + cap / 2 - size * 0.12, size * 0.48, Math.max(5, size * 0.24), c.pal.accent));
    y += Math.max(d.h, t.h + drop) + size * (ruled ? 0.45 : 0.75);
    broken ||= t.broken;
  }
  if (!ruled) items.unshift(rect(axis - c.th.rule.thin / 2, 0, c.th.rule.thin, y - size * 0.75, c.pal.ink));
  return { items, h: y, size, broken };
}

/* Comparisons */

function compareForm(c: Ctx, b: Extract<Block, { t: 'compare' }>, box: Box, size: number, variant: 'columns' | 'rows' | 'ground'): Set | null {
  const items: Item[] = [];
  const headSize = Math.min(size * 1.9, 110);
  if (variant === 'rows') {
    let y = 0;
    for (const s of b.sides) {
      const lw = box.w * 0.32;
      const head = setText(s.head, lw - size, displayStyle(c, headSize, { role: 'text', align: 'left' }));
      const body = stackForm(c, s.blocks, { x: 0, y: 0, w: box.w - lw, h: box.h / 2 - size * 1.6 }, size, false);
      if (!head || !body) return null;
      items.push(rect(0, y, box.w, c.th.rule.thick, c.pal.ink));
      y += c.th.rule.thick + size * 0.7;
      items.push(put(head, 0, y), ...place(body, lw, y));
      y += Math.max(head.h, body.h) + size * 1.1;
    }
    return { items, h: y - size * 1.1, size };
  }
  const pad = variant === 'ground' ? size * 1.1 : 0;
  const gap = variant === 'ground' ? 0 : Math.max(size * 2, c.th.grid.gap);
  const cw = (box.w - gap) / 2;
  const sides = b.sides.map((s, i) => {
    const cc = variant === 'ground' && i ? onGround(c, c.pal.panel, c.pal.onPanel) : c;
    const head = setText(s.head, cw - pad * 2, displayStyle(cc, headSize, { role: 'text', align: 'left' }));
    const body = stackForm(cc, s.blocks, { x: 0, y: 0, w: cw - pad * 2, h: box.h - headSize * 1.6 }, size, false);
    return head && body ? { head, body } : null;
  });
  if (sides.some((s) => !s)) return null;
  const hh = Math.max(...sides.map((s) => s!.head.h));
  const top = variant === 'ground' ? pad : c.th.rule.thick + size * 0.8;
  const h = top + hh + size * 0.9 + Math.max(...sides.map((s) => s!.body.h)) + pad;
  if (variant === 'ground') items.push(rect(cw, 0, cw, Math.max(h, 0), c.pal.panel), rect(0, 0, cw, c.th.rule.thin, c.pal.ink), rect(0, h - c.th.rule.thin, cw, c.th.rule.thin, c.pal.ink));
  sides.forEach((s, i) => {
    const x = i * (cw + gap) + pad;
    if (variant !== 'ground') items.push(rect(x, 0, cw, c.th.rule.thick, i ? c.pal.accent : c.pal.ink));
    items.push(put(s!.head, x, top + hh - s!.head.h));
    items.push(...place(s!.body, x, top + hh + size * 0.9));
  });
  return { items, h, size, broken: sides.some((s) => s!.body.broken) };
}

/* Pictures */

export const treatment = (c: Ctx): Treatment => ({
  kind: c.th.picture.kind,
  dark: c.th.picture.kind === 'duotone' || c.th.picture.kind === 'halftone' || c.th.picture.kind === 'scan' ? darker(c) : c.pal.ink,
  light: lighter(c),
  accent: c.pal.accent
});
const darker = (c: Ctx) => (lum(c.pal.ink) < lum(c.pal.bg) ? c.pal.ink : c.pal.bg);
const lighter = (c: Ctx) => (lum(c.pal.ink) < lum(c.pal.bg) ? c.pal.bg : c.pal.ink);
const lum = (hex: string) => parseInt(hex.slice(1, 3), 16) * 0.3 + parseInt(hex.slice(3, 5), 16) * 0.59 + parseInt(hex.slice(5, 7), 16) * 0.11;

export function picture(c: Ctx, p: Picture, box: Box, contain = false): Item {
  const info = c.pics[p.ref];
  const drawing = !!info?.drawing;
  const cut = c.th.picture.edge === 'cut' && !drawing;
  // A slightly crooked cut, different for every picture but always the same.
  let s = 0;
  for (const ch of p.ref) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const j = (k: number) => (((s >> (k * 3)) & 7) / 7) * 0.05;
  return {
    t: 'image',
    ref: p.ref,
    alt: p.alt,
    ...box,
    fx: p.fx,
    fy: p.fy,
    fit: contain || drawing ? 'contain' : 'cover',
    // Line drawings take the slide's own ink, on light and dark grounds.
    treat: drawing ? { kind: 'color', dark: c.pal.ink, light: c.pal.bg, accent: c.pal.accent } : treatment(c),
    ...(cut ? { clip: [[j(0), j(1)], [1 - j(2), j(3) * 0.6], [1 - j(4) * 0.5, 1 - j(5)], [j(6) * 0.8, 1 - j(7) * 0.7]] as [number, number][] } : {})
  };
}

/** Pictures in a row at 1 height, each with its caption. */
function gallery(c: Ctx, pics: Picture[], box: Box, size: number): Set | null {
  const n = pics.length;
  const cols = c.tall ? (n > 2 ? 2 : 1) : n > 4 ? 3 : n;
  const rows = Math.ceil(n / cols);
  const gap = c.th.grid.gap * 0.8;
  const ratio = (p: Picture) => {
    const i = c.pics[p.ref];
    return i ? Math.min(1.9, Math.max(0.6, i.w / i.h)) : 1.4;
  };
  const items: Item[] = [];
  const rowH = (box.h - gap * (rows - 1)) / rows;
  const cap = Math.max(MIN, Math.min(size * 0.8, 30));
  let y = 0;
  for (let r = 0; r < rows; r++) {
    const row = pics.slice(r * cols, r * cols + cols);
    const sum = row.reduce((a, p) => a + ratio(p), 0);
    const free = box.w - gap * (row.length - 1);
    const ws = row.map((p) => (free * ratio(p)) / sum);
    const caps = row.map((p, i) => (p.caption.length ? setText(p.caption, ws[i]!, bodyStyle(c, cap, { role: 'label', color: c.pal.soft, whole: cap > MIN })) : null));
    if (row.some((p, i) => p.caption.length && !caps[i])) return null;
    const ch = Math.max(0, ...caps.map((t) => (t ? t.h + cap * 0.6 : 0)));
    const ph = Math.min(rowH - ch, free / sum);
    if (ph < 140) return null;
    let x = 0;
    row.forEach((p, i) => {
      const info = c.pics[p.ref];
      items.push(picture(c, p, { x, y, w: ws[i]!, h: ph }, !!info?.drawing));
      if (caps[i]) items.push(put(caps[i]!, x, y + ph + cap * 0.6));
      x += ws[i]! + gap;
    });
    y += ph + ch + gap;
  }
  return { items, h: y - gap, size: Math.max(size, 34) };
}

/* Everything together */

const isFlexible = (b: Block) => b.t === 'picture' || (b.t === 'table' && !!b.chart);

/** Several blocks, one after another, at one size. */
export function stackForm(c: Ctx, blocks: Block[], box: Box, size: number, center: boolean): Set | null {
  const items: Item[] = [];
  const gap = gapOf(size);
  let widows = 0;
  let broken = false;
  type Part = { set: Set | null; flex: Block[] | null; before: number };
  const parts: Part[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    if (isFlexible(b)) {
      const run = [b];
      while (b.t === 'picture' && blocks[i + 1]?.t === 'picture') run.push(blocks[++i]!);
      parts.push({ set: null, flex: run, before: gap });
      continue;
    }
    const set = oneBlock(c, b, { ...box, h: box.h * (blocks.length > 1 ? 0.6 : 1) }, size, center);
    if (!set) return null;
    widows += set.widows ?? 0;
    broken ||= !!set.broken;
    parts.push({ set, flex: null, before: b.t === 'text' && b.tight ? size * 0.5 : gap });
  }
  const fixed = parts.reduce((a, p, i) => a + (p.set?.h ?? 0) + (i ? p.before : 0), 0);
  const flexN = parts.filter((p) => p.flex).length;
  const flexH = flexN ? (box.h - fixed) / flexN : 0;
  if (flexN && flexH < 220) return null;
  let y = 0;
  for (const [i, p] of parts.entries()) {
    if (i) y += p.before;
    const set = p.set ?? (p.flex![0]!.t === 'picture' ? gallery(c, p.flex as Picture[], { ...box, h: flexH }, size) : chartForm(c, p.flex![0] as Table, { ...box, h: flexH }, Math.max(MIN, size * 0.8), (p.flex![0] as Table).chart!));
    if (!set) return null;
    items.push(...place(set, 0, y));
    y += set.h;
  }
  return { items, h: y, size, widows, broken };
}

function oneBlock(c: Ctx, b: Block, box: Box, size: number, center: boolean): Set | null {
  switch (b.t) {
    case 'text':
      return textForm(c, [b.inl], box.w, size, center);
    case 'sub': {
      const t = setText(b.inl, box.w, bodyStyle(c, size * 1.15, { face: c.f.bold, align: center ? 'center' : 'left', balance: true }));
      return t && { items: [t], h: t.h, size };
    }
    case 'list':
      if (b.items.some((i) => i.pic)) return listColumns(c, b, box, size, Math.min(b.items.length, 3), false);
      return listPlain(c, b, box.w, size, center, false);
    case 'figures':
      return box.w > size * 5.5 * b.items.length ? figureRow(c, b, box, size, b.items.length) : figureLedger(c, b, box, size);
    case 'timeline':
      return timelineDown(c, b, box.w, size, true);
    case 'quote':
      return quoteForm(c, b, box, size, false, center);
    case 'table':
      return tableForm(c, b, box, size);
    case 'code':
      return codeForm(c, b, box.w, size);
    case 'compare':
      return compareForm(c, b, box, size, box.w > size * 20 ? 'columns' : 'rows');
    case 'picture':
      return gallery(c, [b], box, size);
  }
}

export type BodyKind = 'none' | 'text' | 'list' | 'steps' | 'figures' | 'quote' | 'table' | 'chart' | 'code' | 'timeline' | 'compare' | 'gallery' | 'mixed';

export function bodyKind(blocks: Block[]): BodyKind {
  if (!blocks.length) return 'none';
  if (blocks.every((b) => b.t === 'text')) return 'text';
  if (blocks.every((b) => b.t === 'picture')) return 'gallery';
  if (blocks.length > 1) return 'mixed';
  const b = blocks[0]!;
  if (b.t === 'list') return b.ordered || b.items.some((i) => i.pic) ? 'steps' : 'list';
  if (b.t === 'table') return b.chart ? 'chart' : 'table';
  if (b.t === 'sub' || b.t === 'picture' || b.t === 'text') return 'text';
  return b.t;
}

/** Ways to set a body, best guess first, with how well each suits it. */
export function variants(c: Ctx, blocks: Block[]): [Variant, number][] {
  const kind = bodyKind(blocks);
  const b = blocks[0];
  switch (kind) {
    case 'none':
      return [['none', 0]];
    case 'text': {
      const words = blocks.reduce((a, x) => a + ('inl' in x ? wordCount(x.inl) : 0), 0);
      const out: [Variant, number][] = [['text', 1]];
      if (words <= 34) out.push(['large', words <= 8 ? 0.6 : words <= 22 ? 1.8 : 0.9]);
      if (blocks.length > 1 && words > 14) out.push(['lead', 0.9]);
      if (words > 45) out.push(['columns', words > 80 ? 1.5 : 0.7]);
      if (words > 160) out.push(['narrow', 0.6]);
      return out;
    }
    case 'list':
    case 'steps': {
      const items = (b as ListBlock).items;
      const n = items.length;
      const flat = items.every((i) => !i.level);
      const lens = items.map((i) => plain(i.inl).length);
      const even = Math.max(...lens) <= Math.max(24, Math.min(...lens)) * 2.6;
      const out: [Variant, number][] = [];
      if (items.some((i) => i.pic)) {
        out.push(['columns', 2.4]);
        if (n > 3) out.push(['grid', 1.6]);
        out.push(['beside', 1]);
        return out;
      }
      if (flat && n >= 2 && n <= 5) out.push(['columns', n === 3 && even ? 2.2 : n <= 4 && even ? 1.4 : 0.2]);
      if (flat && n >= 4 && n <= 8) out.push(['grid', even ? (n % 2 ? 0.4 : 1) : 0]);
      out.push(['ruled', n >= 4 ? 1 : 0.6], ['plain', 0.7]);
      if (flat && n <= 7) out.push(['ledger', kind === 'steps' ? 1.4 : 0.1]);
      return out;
    }
    case 'figures': {
      const n = (b as Figures).items.length;
      const out: [Variant, number][] = [['row', 2]];
      if (n >= 3) out.push(['grid', n >= 4 ? 1.6 : 0.4]);
      out.push(['ledger', n >= 2 ? 1 : 0.6]);
      return out;
    }
    case 'quote':
      return [['display', 1.6], ['italic', 1.4]];
    case 'table':
      return [['table', 1.5]];
    case 'chart': {
      const t = b as Table;
      const all: ChartKind[] = ['bar', 'line', 'dots', 'share'];
      const vals = chartValues(t);
      return [
        [`${t.chart}`, 2.4],
        ...all.filter((k) => k !== t.chart && (k !== 'share' || (t.head.length === 2 && vals.every((v) => v >= 0) && t.rows.length <= 6)) && (k !== 'line' || t.rows.length > 2)).map((k) => [k, -0.8] as [Variant, number]),
        ['table', -0.4]
      ];
    }
    case 'code':
      return [['code', 1.5]];
    case 'timeline': {
      const n = (b as Timeline).items.length;
      return [['across', n <= 5 ? 1.8 : 0.8], ['down', 1.1], ['ruled', 0.7]];
    }
    case 'compare':
      return c.tall ? [['rows', 1.6]] : [['columns', 1.6], ['ground', 1.4], ['rows', 0.6]];
    case 'gallery':
      return [['gallery', 1.6]];
    case 'mixed':
      return [['stack', 1], ['beside', blocks.some((x) => isFlexible(x) || x.t === 'table' || x.t === 'code' || x.t === 'figures') ? 1.9 : 0.8]];
  }
}

const chartValues = (t: Table) => t.rows.map((r) => Number(plain(r[1] ?? []).replace(/[^\d.-]/g, '')) || 0);

function build(c: Ctx, blocks: Block[], box: Box, size: number, v: Variant, center: boolean): Set | null {
  const kind = bodyKind(blocks);
  const b = blocks[0]!;
  switch (kind) {
    case 'none':
      return { items: [], h: 0, size: 40 };
    case 'text': {
      const inls = blocks.map((x) => (x as { inl: Inline[] }).inl);
      if (v === 'large') return textForm(c, inls, box.w, size, center, false);
      if (v === 'lead') {
        const a = setText(inls[0]!, box.w, bodyStyle(c, size * 1.4, { lh: 1.2, balance: true, align: center ? 'center' : 'left' }));
        const r = textForm(c, inls.slice(1), box.w, size, center);
        if (!a || !r) return null;
        return { items: [a, ...place(r, 0, a.h + size * 1.1)], h: a.h + size * 1.1 + r.h, size, widows: r.widows, broken: a.broken || r.broken };
      }
      if (v === 'columns') return textColumns(c, inls, box, size, box.w > 1500 && inls.map(wordCount).reduce((a, x) => a + x, 0) > 170 ? 3 : 2);
      if (v === 'narrow') return textColumns(c, inls, box, size, 3);
      return textForm(c, inls, box.w, size, center);
    }
    case 'list':
    case 'steps': {
      const l = b as ListBlock;
      const n = l.items.length;
      if (v === 'columns') return listColumns(c, l, box, size, c.tall ? (n > 3 ? 2 : 1) : Math.min(n, l.items.some((i) => i.pic) ? 4 : 5), n <= 3 && !c.tall);
      if (v === 'grid') return listColumns(c, l, box, size, n > 4 && !c.tall ? 3 : 2, false);
      if (v === 'ledger') return listLedger(c, l, box.w, size);
      if (v === 'beside') return besidePictures(c, l, box, size);
      return listPlain(c, l, box.w, size, center, v === 'ruled');
    }
    case 'figures': {
      const f = b as Figures;
      const n = f.items.length;
      if (v === 'ledger') return figureLedger(c, f, box, size);
      if (v === 'grid') return figureRow(c, f, box, size, n > 4 && !c.tall ? 3 : 2);
      return figureRow(c, f, box, size, c.tall && n > 1 ? (n > 3 ? 2 : 1) : n);
    }
    case 'quote':
      return quoteForm(c, b as Extract<Block, { t: 'quote' }>, box, size, v === 'display', center);
    case 'table':
      return tableForm(c, b as Table, box, size);
    case 'chart':
      return v === 'table' ? tableForm(c, b as Table, box, size) : chartForm(c, b as Table, box, size, v as ChartKind);
    case 'code':
      return codeForm(c, b as Extract<Block, { t: 'code' }>, box.w, size);
    case 'timeline': {
      const t = b as Timeline;
      if (v === 'across') return c.tall ? null : timelineAcross(c, t, box, size);
      return timelineDown(c, t, box.w, size, v === 'ruled');
    }
    case 'compare':
      return compareForm(c, b as Extract<Block, { t: 'compare' }>, box, size, c.tall ? 'rows' : (v as 'columns'));
    case 'gallery':
      return gallery(c, blocks as Picture[], box, size);
    case 'mixed': {
      if (v === 'stack') return stackForm(c, blocks, box, size, center);
      // Words on one side; the chart, picture, or numbers on the other.
      const heavy = blocks.findIndex((x) => isFlexible(x) || x.t === 'table' || x.t === 'code' || x.t === 'figures');
      const cut = heavy < 0 ? Math.ceil(blocks.length / 2) : -1;
      const right = cut < 0 ? [blocks[heavy]!] : blocks.slice(cut);
      const left = cut < 0 ? blocks.filter((_, i) => i !== heavy) : blocks.slice(0, cut);
      if (c.tall || box.w < 900) return null;
      const gap = Math.max(c.th.grid.gap * 1.6, 60);
      const lw = (box.w - gap) * (heavy < 0 ? 0.5 : 0.38);
      const a = stackForm(c, left, { ...box, w: lw }, size, false);
      const d = stackForm(c, right, { ...box, w: box.w - lw - gap }, size, false);
      if (!a || !d) return null;
      return { items: [...a.items, ...place(d, lw + gap, 0)], h: Math.max(a.h, d.h), size, widows: a.widows, broken: a.broken || d.broken };
    }
  }
}

/** Steps with 1 or more pictures: the words left, the drawings right. */
function besidePictures(c: Ctx, l: ListBlock, box: Box, size: number): Set | null {
  if (c.tall || box.w < 900) return null;
  const pics = l.items.flatMap((i) => (i.pic ? [i.pic] : []));
  const bare = { ...l, items: l.items.map(({ pic: _pic, ...i }) => i) };
  const lw = box.w * 0.42;
  const a = listPlain(c, bare, lw, size, false, true);
  const g = gallery(c, pics.map((p) => ({ ...p, caption: [] })), { x: 0, y: 0, w: box.w - lw - 70, h: box.h }, size);
  if (!a || !g) return null;
  return { items: [...a.items, ...place(g, lw + 70, 0)], h: Math.max(a.h, g.h), size };
}

/** The largest size at which the body fits its box. */
export function fitBody(c: Ctx, blocks: Block[], box: Box, v: Variant, o: { max?: number; center?: boolean } = {}): Set | null {
  if (box.w < 200 || box.h < 60) return blocks.length ? null : { items: [], h: 0, size: 40 };
  const kind = bodyKind(blocks);
  const grow = v === 'large' ? 1.9 : v === 'display' ? 2.5 : v === 'italic' ? 2 : kind === 'list' || kind === 'steps' || kind === 'timeline' || kind === 'compare' ? 1.32 : kind === 'table' || kind === 'figures' ? 1.15 : 1;
  const top = (o.max ?? c.th.body.max) * grow;
  for (const size of SIZES) {
    if (size > top) continue;
    const s = build(c, blocks, box, size, v, !!o.center);
    if (s && s.h <= box.h + 0.5) return s;
  }
  return null;
}

export { circle, fitTitle };
