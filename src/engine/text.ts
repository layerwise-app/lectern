import { face, isWide, widthEm } from './measure';
import type { FaceId, Inline, Line, Run, TextItem } from './types';

type Piece = { text: string; face: FaceId; from: number; href?: string; color?: string };
type Word = { pieces: Piece[]; w: number; space: number; text: string };

export type TextStyle = {
  face: FaceId;
  bold?: FaceId;
  italic?: FaceId;
  code?: FaceId;
  size: number;
  lh: number;
  track?: number;
  caps?: boolean;
  color: string;
  /** Color of **strong** words, when the theme marks them. */
  strong?: string;
  align?: 'left' | 'center' | 'right';
  balance?: boolean;
  role?: TextItem['role'];
  on: string;
  /** Refuse to break inside a word. */
  whole?: boolean;
  maxLines?: number;
  /** Keep opening quotation marks inside the measure. */
  flush?: boolean;
};

// Words that should not dangle at the end of a heading line.
const CLINGS = new Set(
  'a an the of to in on at by for and or but with from is as our your their its no my if than'.split(
    ' '
  )
);

export const plain = (inl: Inline[]) => inl.map((i) => i.text).join('');

export const wordCount = (inl: Inline[]) =>
  plain(inl).split(/\s+/).filter(Boolean).length;

const MONTHS = /^(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.?$/i;

/** Pairs that should stay on 1 line: "May 14" and "9 platforms". */
const clings = (a: string, b: string) => (MONTHS.test(a) && /^\d/.test(b)) || /^[$€£]?\d[\d,.]*%?$/.test(a);

const upper = (s: string) =>
  [...s]
    .map((c) => {
      const u = c.toUpperCase();
      return u.length === c.length ? u : c;
    })
    .join('');

/** Curly quotes, one character for one, so source positions stay true. */
function curl(text: string, before: string): string {
  if (!/["']/.test(text)) return text;
  let prev = before;
  let out = '';
  for (const c of text) {
    const opens = !prev || /[\s([{\u2014\u2013\u201c\u2018-]/.test(prev);
    out += c === '"' ? (opens ? '“' : '”') : c === "'" ? (opens ? '‘' : '’') : c;
    prev = c;
  }
  return out;
}

function faceFor(i: Inline, s: TextStyle): FaceId {
  if (i.code) return s.code ?? s.face;
  if (i.b) return s.bold ?? s.face;
  if (i.i) return s.italic ?? s.face;
  return s.face;
}

function toWords(inl: Inline[], s: TextStyle): Word[] {
  const words: Word[] = [];
  let cur: Piece[] = [];
  let before = '';
  const track = s.track ?? 0;
  const flush = (space: boolean) => {
    if (cur.length) {
      let w = 0;
      for (const p of cur)
        w += (widthEm(p.text, p.face) + track * p.text.length) * s.size;
      words.push({
        pieces: cur,
        w,
        space: 0,
        text: cur.map((p) => p.text).join('')
      });
      cur = [];
    }
    const last = words[words.length - 1];
    if (space && last) last.space = (widthEm(' ', s.face) + track) * s.size;
  };
  for (const i of inl) {
    const id = faceFor(i, s);
    let text = i.code ? i.text : curl(i.text, before);
    if (s.caps && !i.code) text = upper(text);
    before = i.text.slice(-1) || before;
    let start = 0;
    const push = (a: number, b: number) => {
      if (b > a)
        cur.push({
          text: text.slice(a, b),
          face: id,
          from: i.from < 0 ? -1 : i.from + a,
          href: i.href,
          color: i.b && s.strong ? s.strong : undefined
        });
    };
    for (let k = 0; k < text.length; k++) {
      const c = text[k]!;
      if (c === ' ' || c === '\t' || c === '\n') {
        push(start, k);
        flush(true);
        start = k + 1;
      } else if (isWide(text.slice(k, k + 2)) || isWide(c)) {
        // Scripts without spaces may break between any 2 characters.
        const len = text.codePointAt(k)! > 0xffff ? 2 : 1;
        if (!/[、。，．！？」』）]/.test(c)) {
          push(start, k);
          flush(false);
          start = k;
        }
        k += len - 1;
      } else if ((c === '—' || c === '/') && k > start && k < text.length - 1) {
        push(start, k + 1);
        flush(false);
        start = k + 1;
      }
    }
    push(start, text.length);
  }
  flush(false);
  return words;
}

/** Splits words wider than the measure so they can never run off the slide. */
function hardBreak(words: Word[], width: number, s: TextStyle): Word[] {
  if (words.every((w) => w.w <= width)) return words;
  const track = s.track ?? 0;
  const out: Word[] = [];
  for (const word of words) {
    if (word.w <= width) {
      out.push(word);
      continue;
    }
    let cur: Piece[] = [];
    let sum = 0;
    const done = (space: number) => {
      if (cur.length)
        out.push({ pieces: cur, w: sum, space, text: cur.map((p) => p.text).join('') });
      cur = [];
      sum = 0;
    };
    for (const p of word.pieces) {
      let buf = '';
      let from = p.from;
      for (const c of p.text) {
        const cw = (widthEm(c, p.face) + track) * s.size;
        if (sum + cw > width && (buf || cur.length)) {
          if (buf) cur.push({ ...p, text: buf, from });
          from = from < 0 ? -1 : from + buf.length;
          buf = '';
          done(0);
        }
        buf += c;
        sum += cw;
      }
      if (buf) cur.push({ ...p, text: buf, from });
    }
    done(word.space);
  }
  return out;
}

/** Line breaks with the least raggedness, no widows, and no dangling "the". */
function breakLines(words: Word[], width: number, balance: boolean): [number, number][] {
  const n = words.length;
  if (!n) return [];
  let total = 0;
  for (const w of words) total += w.w + w.space;
  if (total - words[n - 1]!.space <= width + 0.01) return [[0, n]];

  // Fewest lines first, then the evenest way to fill that many.
  let greedy = 1;
  let lineW = 0;
  for (let i = 0; i < n; i++) {
    const w = words[i]!;
    if (lineW && lineW + w.w > width + 0.01) {
      greedy++;
      lineW = 0;
    }
    lineW += w.w + w.space;
  }
  const target = balance ? Math.min(width, (total / greedy) * 1.06) : width;
  const best = Array.from({ length: n + 1 }, () => Infinity);
  const next = Array.from({ length: n + 1 }, () => n);
  best[n] = 0;
  for (let i = n - 1; i >= 0; i--) {
    let sum = 0;
    for (let j = i; j < n; j++) {
      const w = words[j]!;
      sum += w.w;
      if (sum > width + 0.01 && j > i) break;
      const last = j === n - 1;
      const slack = Math.abs(target - sum) / width;
      let cost = last && !balance ? 0 : slack * slack;
      if (sum > width + 0.01) cost += 50;
      cost += balance ? 0.35 : 0.02;
      if (last) {
        if (i === j && n > 2) cost += balance ? 0.12 : 0.5;
        else if (!balance && sum < width * 0.2) cost += 0.1;
      } else {
        if (clings(w.text, words[j + 1]!.text)) cost += balance ? 0.09 : 0.3;
        if (balance && CLINGS.has(w.text.toLowerCase())) cost += 0.07;
        if (balance && /[,;:.?!—]$/.test(w.text)) cost -= 0.03;
      }
      if (cost + best[j + 1]! < best[i]!) {
        best[i] = cost + best[j + 1]!;
        next[i] = j + 1;
      }
      sum += w.space;
    }
  }
  const out: [number, number][] = [];
  for (let i = 0; i < n; ) {
    out.push([i, next[i]!]);
    i = next[i]!;
  }
  return out;
}

export type SetText = TextItem & { widow: boolean; broken: boolean };

const HANG = /^[“‘"'(«]/;

/**
 * Sets text to a measure. The box runs from the top of the capitals to just
 * under the descenders of the last line, so tops align optically.
 */
export function setText(inl: Inline[], width: number, s: TextStyle): SetText | null {
  const raw = toWords(inl, s);
  const words = s.whole ? raw : hardBreak(raw, width, s);
  if (s.whole && raw.some((w) => w.w > width + 0.01)) return null;
  const breaks = breakLines(words, width, !!s.balance);
  if (s.maxLines && breaks.length > s.maxLines) return null;
  const f = face(s.face);
  const step = s.size * s.lh;
  const cap = f.cap * s.size;
  const align = s.align ?? 'left';
  let maxW = 0;
  const lines: Line[] = breaks.map(([a, b], k) => {
    const runs: Run[] = [];
    let x = 0;
    for (let i = a; i < b; i++) {
      const w = words[i]!;
      for (const p of w.pieces) {
        const pw = (widthEm(p.text, p.face) + (s.track ?? 0) * p.text.length) * s.size;
        runs.push({
          text: p.text,
          face: p.face,
          color: p.color ?? s.color,
          x,
          from: p.from,
          ...(p.href ? { href: p.href } : {})
        });
        x += pw;
      }
      if (i < b - 1 && w.space) {
        const lastRun = runs[runs.length - 1]!;
        lastRun.text += ' ';
        x += w.space;
      }
    }
    maxW = Math.max(maxW, x);
    return { x: 0, y: cap + k * step, w: x, runs };
  });
  for (const l of lines) {
    if (align === 'center') l.x = (width - l.w) / 2;
    else if (align === 'right') l.x = width - l.w;
    else if (!s.flush && (lines.length > 1 || s.balance)) {
      const first = l.runs[0]?.text[0] ?? '';
      if (HANG.test(first)) l.x = -Math.min(38, widthEm(first, l.runs[0]!.face) * s.size);
    }
  }
  const lastBreak = breaks[breaks.length - 1];
  return {
    t: 'text',
    role: s.role ?? 'text',
    x: 0,
    y: 0,
    w: align === 'left' ? maxW : width,
    h: cap + Math.max(0, lines.length - 1) * step + s.size * 0.24,
    size: s.size,
    lh: s.lh,
    track: s.track ?? 0,
    align,
    lines,
    on: s.on,
    widow: !!lastBreak && breaks.length > 1 && lastBreak[1] - lastBreak[0] === 1 && words[lastBreak[0]]!.text.length < 8,
    broken: words.length !== raw.length
  };
}

export function moveItem<T extends { x: number; y: number }>(item: T, dx: number, dy: number): T {
  item.x += dx;
  item.y += dy;
  const lines = (item as unknown as { lines?: Line[] }).lines;
  if (lines)
    for (const l of lines) {
      l.x += dx;
      l.y += dy;
    }
  return item;
}

export const span = (text: string): Inline[] => [{ text, from: -1 }];
