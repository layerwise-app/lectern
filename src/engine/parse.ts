import type {
  Block,
  ChartKind,
  Deck,
  FormatId,
  Inline,
  ListItem,
  Picture,
  Slide
} from './types';

/*
 * The outline is Markdown with a few plain additions:
 *
 *   ---                      a line of 3 dashes starts a new slide
 *   Notes                    lines after it are for the speaker only
 *   [layout: rail columns]   pins a setting
 *   [time: 1:30]             planned time for the slide
 *   [chart: line]            how to draw the table below it
 *   ![alt](pic:name "caption"){focus 40% 60%}
 */

type SrcLine = { text: string; from: number };

const META_KEYS = ['title', 'theme', 'format', 'minutes', 'paper', 'accent', 'display', 'text'] as const;
export type MetaKey = (typeof META_KEYS)[number];

export const SEPARATOR = /^-{3,}[ \t]*$/;
const NOTES = /^notes:?[ \t]*$/i;
const FENCE = /^(```+|~~~+)\s*([\w+#.-]*)\s*(?:\{([\d,\s-]*)\})?\s*$/;
const DIRECTIVE = /^\[(layout|time|chart|table)(?::[ \t]*([^\]]*))?\][ \t]*$/i;
const PICTURE = /!\[([^\]\n]*)\]\(\s*(?:pic:)?([A-Za-z0-9._/-]+)(?:\s+"([^"\n]*)")?\s*\)(?:\{\s*focus\s+(\d{1,3})%?\s+(\d{1,3})%?\s*\})?/;
const FIGURE =
  /^((?:about |over |under |nearly )?[~<>+−-]?[$€£¥]?\d[\d,.]*(?:[:/]\d[\d,.]*)?(?:\s?(?:%|×|°)|(?:x|K|M|B|k|m)(?=[\s:]|$)|\s?[a-z°²]{1,8}(?=:\s))?\+?)(?:\s*[:—–]\s*|\s+-\s+|\s+)(\S.*)$/i;
const MONTH =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DATE = new RegExp(
  `^((?:${MONTH}(?:\\s+\\d{1,2})?(?:,?\\s+\\d{4})?|\\d{1,2}\\s+${MONTH}(?:\\s+\\d{4})?|(?:about |c\\. )?1[0-9]{3}s?|20\\d\\ds?|\\d{1,2}:\\d{2}(?:\\s?[ap]\\.?m\\.?)?|\\d{1,2}\\s?[ap]\\.?m\\.?|q[1-4](?:\\s+\\d{4})?|(?:day|week|month|year|hour|minute)\\s+\\d+))\\s*(?::|—|–|\\s-)\\s+(\\S.*)$`,
  'i'
);

const SAFE_LINK = /^(?:https?:\/\/|mailto:)[^\s<>"'`\\]+$/i;

/** Only web and mail addresses survive; anything else loses its link. */
export function safeLink(url: string): string | undefined {
  const u = url.trim();
  return SAFE_LINK.test(u) ? u : undefined;
}

export function parseInline(src: string, base: number): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  let bufFrom = 0;
  const style = { b: false, i: false };
  const flush = () => {
    if (buf)
      out.push({
        text: buf,
        from: base < 0 ? -1 : base + bufFrom,
        ...(style.b ? { b: true } : {}),
        ...(style.i ? { i: true } : {})
      });
    buf = '';
  };
  const add = (c: string, at: number) => {
    if (!buf) bufFrom = at;
    buf += c;
  };
  for (let k = 0; k < src.length; k++) {
    const c = src[k]!;
    if (c === '\\' && /[\\`*_[\]()#+\-.!{}>|~]/.test(src[k + 1] ?? '')) {
      flush();
      add(src[++k]!, k);
      continue;
    }
    if (c === '`') {
      const end = src.indexOf('`', k + 1);
      if (end > k + 1) {
        flush();
        out.push({ text: src.slice(k + 1, end), from: base < 0 ? -1 : base + k + 1, code: true });
        k = end;
        continue;
      }
    }
    if (c === '[') {
      const m = /^\[([^\]\n]+)\]\(([^)\s]*)\)/.exec(src.slice(k));
      if (m) {
        flush();
        const href = safeLink(m[2]!);
        for (const p of parseInline(m[1]!, base < 0 ? -1 : base + k + 1))
          out.push({ ...p, ...(style.b ? { b: true } : {}), ...(style.i ? { i: true } : {}), ...(href ? { href } : {}) });
        k += m[0].length - 1;
        continue;
      }
    }
    if ((c === '*' || c === '_') && src[k + 1] === c) {
      const closing = style.b;
      if (closing ? true : /\S/.test(src[k + 2] ?? '') && src.indexOf(c + c, k + 2) > 0) {
        flush();
        style.b = !style.b;
        k++;
        continue;
      }
    }
    if ((c === '*' || c === '_') && src[k + 1] !== c) {
      const prev = src[k - 1] ?? ' ';
      const next = src[k + 1] ?? ' ';
      const opens = !style.i && /[\s([{*_“‘"'—–-]/.test(prev) && /\S/.test(next) && src.indexOf(c, k + 1) > 0;
      const closes = style.i && /\S/.test(prev) && (c === '*' || !/\w/.test(next));
      if (opens || closes) {
        flush();
        style.i = !style.i;
        continue;
      }
    }
    if (buf && bufFrom + buf.length !== k) flush();
    add(c, k);
  }
  flush();
  return out;
}

const textOf = (inl: Inline[]) => inl.map((i) => i.text).join('');

function trimSrc(text: string, from: number): [string, number] {
  const lead = /^\s*/.exec(text)![0].length;
  return [text.trim(), from + lead];
}

const inlineAt = (text: string, from: number) => {
  const [t, f] = trimSrc(text, from);
  return parseInline(t, f);
};

function readPicture(m: RegExpExecArray, from: number): Picture {
  const capAt = m[3] ? m[0].indexOf(`"${m[3]}"`) + 1 : 0;
  return {
    t: 'picture',
    ref: m[2]!,
    alt: m[1]!,
    caption: m[3] ? parseInline(m[3], from + capAt) : [],
    fx: m[4] ? Math.min(100, Number(m[4])) / 100 : 0.5,
    fy: m[5] ? Math.min(100, Number(m[5])) / 100 : 0.5,
    from,
    to: from + m[0].length
  };
}

function readItem(text: string, from: number, level: number): ListItem {
  let pic: Picture | undefined;
  const pm = PICTURE.exec(text);
  if (pm) {
    pic = readPicture(pm, from + pm.index);
    // Text on both sides of a picture stays; the picture is lifted out.
    text = text.slice(0, pm.index) + ' '.repeat(pm[0].length) + text.slice(pm.index + pm[0].length);
    if (!text.slice(0, pm.index).trim()) {
      const [t, f] = trimSrc(text, from);
      text = t;
      from = f;
    }
    text = text.trimEnd();
  }
  const inl = inlineAt(text, from);
  const item: ListItem = { inl, level, ...(pic ? { pic } : {}) };
  // "**Lead** rest" or "Lead: rest"
  if (inl[0]?.b && inl.length > 1) {
    const rest = inl.slice(1);
    const lead = /^[\s:.—–-]*/.exec(rest[0]!.text)![0].length;
    const body = [{ ...rest[0]!, text: rest[0]!.text.slice(lead), from: rest[0]!.from + lead }, ...rest.slice(1)];
    if (textOf(body).trim() && lead) {
      item.head = [{ ...inl[0], b: undefined, text: inl[0].text.replace(/[:.]$/, '') }];
      item.body = body.filter((b) => b.text);
      item.sep = /[.]$/.test(inl[0].text) ? '. ' : /[:]/.test(inl[0].text.slice(-1) + rest[0]!.text.slice(0, lead)) ? ': ' : ' ';
    }
  } else if (inl[0] && !inl[0].code) {
    const m = /^([^:.!?]{2,34}):\s+(?=\S)/.exec(inl[0].text);
    if (m && m[1]!.split(' ').length <= 5) {
      const cut = m[0].length;
      item.head = [{ ...inl[0], text: m[1]! }];
      item.body = [{ ...inl[0], text: inl[0].text.slice(cut), from: inl[0].from + cut }, ...inl.slice(1)].filter((b) => b.text);
      item.sep = ': ';
      if (!item.body.length) {
        delete item.head;
        delete item.body;
      }
    }
  }
  return item;
}

export const parseNumber = (s: string): number | null => {
  const t = s.replace(/[\s,$€£¥%×°]/g, '').replace('−', '-');
  const m = /^([+-]?\d+(?:\.\d+)?)([KMB]|x)?$/i.exec(t);
  if (!m) return null;
  const mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] ?? '').toLowerCase()] ?? 1;
  return Number(m[1]) * mult;
};

function splitRow(line: SrcLine): Inline[][] {
  const cells: Inline[][] = [];
  let text = line.text;
  let at = line.from;
  const lead = /^\s*\|?/.exec(text)![0].length;
  text = text.slice(lead).replace(/\|?\s*$/, '');
  at += lead;
  let start = 0;
  for (let i = 0; i <= text.length; i++) {
    if (i === text.length || (text[i] === '|' && text[i - 1] !== '\\')) {
      cells.push(inlineAt(text.slice(start, i), at + start));
      start = i + 1;
    }
  }
  return cells;
}

const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

function pickChart(head: Inline[][], rows: Inline[][][], numeric: boolean[]): ChartKind | null {
  const cols = head.length;
  if (cols < 2 || rows.length < 2 || rows.length > 14 || cols > 5) return null;
  if (!numeric.slice(1).every(Boolean)) return null;
  const first = rows.map((r) => textOf(r[0] ?? []));
  if (rows.length >= 3 && first.every((l) => /^(?:1\d{3}|20\d\d)$/.test(l) || new RegExp(`^${MONTH}\\b`, 'i').test(l) || /^(?:q[1-4]|(?:day|week|month|year) \d+)/i.test(l)))
    return 'line';
  if (cols === 2) {
    const vals = rows.map((r) => textOf(r[1] ?? []));
    const sum = vals.reduce((a, v) => a + (parseNumber(v) ?? 0), 0);
    if (vals.every((v) => v.includes('%')) && Math.abs(sum - 100) <= 1.5 && rows.length <= 6) return 'share';
  }
  return 'bar';
}

function parseBlocks(lines: SrcLine[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  let chart: ChartKind | 'table' | null = null;
  const end = (k: number) => lines[k]!.from + lines[k]!.text.length;

  while (i < lines.length) {
    const line = lines[i]!;
    const text = line.text;
    if (!text.trim()) {
      i++;
      continue;
    }

    const fence = FENCE.exec(text);
    if (fence) {
      const start = i++;
      const body: Inline[] = [];
      while (i < lines.length && !lines[i]!.text.startsWith(fence[1]!)) {
        body.push({ text: lines[i]!.text.replace(/\t/g, '  '), from: lines[i]!.text.includes('\t') ? -1 : lines[i]!.from, code: true });
        i++;
      }
      const marks: number[] = [];
      for (const part of (fence[3] ?? '').split(',')) {
        const m = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);
        if (m) for (let k = Number(m[1]); k <= Math.min(Number(m[2] ?? m[1]), 999); k++) marks.push(k);
      }
      const last = Math.min(i, lines.length - 1);
      i++;
      if (body.length) blocks.push({ t: 'code', lang: fence[2] ?? '', marks, lines: body, from: line.from, to: end(last) });
      void start;
      continue;
    }

    const dir = DIRECTIVE.exec(text);
    if (dir) {
      const k = dir[1]!.toLowerCase();
      if (k === 'table') chart = 'table';
      if (k === 'chart') {
        const v = (dir[2] ?? '').trim().toLowerCase();
        chart = v === 'line' || v === 'share' || v === 'dots' ? v : 'bar';
      }
      i++;
      continue;
    }

    const h = /^(#{1,6})\s+(\S.*?)\s*#*\s*$/.exec(text);
    if (h) {
      const at = text.indexOf(h[2]!, h[1]!.length);
      blocks.push({ t: 'sub', inl: parseInline(h[2]!, line.from + at), from: line.from, to: end(i) });
      (blocks[blocks.length - 1] as { level?: number }).level = h[1]!.length;
      i++;
      continue;
    }

    const pm = PICTURE.exec(text);
    if (pm && !text.replace(pm[0], '').trim()) {
      blocks.push(readPicture(pm, line.from + pm.index));
      i++;
      continue;
    }

    if (/^\s*>/.test(text)) {
      const start = i;
      const inl: Inline[] = [];
      let source: Inline[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i]!.text)) {
        const m = /^\s*>\s?/.exec(lines[i]!.text)![0].length;
        const rest = lines[i]!.text.slice(m);
        const src = /^\s*(?:—|–|--?)\s*(\S.*)$/.exec(rest);
        if (src && inl.length) source = inlineAt(src[1]!, lines[i]!.from + m + rest.indexOf(src[1]!));
        else if (rest.trim()) {
          if (inl.length) inl.push({ text: ' ', from: -1 });
          inl.push(...inlineAt(rest, lines[i]!.from + m));
        }
        i++;
      }
      // A source may also follow on its own line.
      let after = i;
      while (after < lines.length && after < i + 2 && !lines[after]!.text.trim()) after++;
      const nl = lines[after];
      const src = nl && /^\s*(?:—|–|--)\s*(\S.*)$/.exec(nl.text);
      if (src && inl.length && !source.length) {
        source = inlineAt(src[1]!, nl.from + nl.text.indexOf(src[1]!));
        i = after + 1;
      }
      if (inl.length) blocks.push({ t: 'quote', inl, source, from: lines[start]!.from, to: end(i - 1) });
      continue;
    }

    if (text.includes('|') && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1]!.text) && lines[i + 1]!.text.includes('-')) {
      const start = i;
      const head = splitRow(line);
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && lines[i]!.text.includes('|') && lines[i]!.text.trim()) {
        const r = splitRow(lines[i]!);
        while (r.length < head.length) r.push([]);
        rows.push(r.slice(0, Math.max(head.length, 1)));
        i++;
      }
      const numeric = head.map((_, c) => rows.length > 0 && rows.every((r) => !textOf(r[c]!).trim() || parseNumber(textOf(r[c]!)) !== null) && rows.some((r) => textOf(r[c]!).trim()));
      const kind: ChartKind | null = chart === 'table' ? null : chart && numeric.slice(1).some(Boolean) ? chart : pickChart(head, rows, numeric);
      chart = null;
      blocks.push({ t: 'table', head, rows, numeric, chart: kind, from: lines[start]!.from, to: end(i - 1) });
      continue;
    }

    const li = /^(\s*)(?:([-*+•])|(\d{1,3})[.)])\s+(\S.*)$/.exec(text);
    if (li) {
      const start = i;
      const ordered = !!li[3];
      const items: ListItem[] = [];
      const raws: SrcLine[] = [];
      while (i < lines.length) {
        const m = /^(\s*)(?:([-*+•])|(\d{1,3})[.)])\s+(\S.*)$/.exec(lines[i]!.text);
        if (!m) {
          // An indented line continues the item above it.
          const cont = /^\s{2,}(\S.*)$/.exec(lines[i]!.text);
          if (cont && items.length) {
            const more = readItem(cont[1]!, lines[i]!.from + lines[i]!.text.indexOf(cont[1]!), 0);
            const last = items[items.length - 1]!;
            if (more.pic) last.pic = more.pic;
            if (more.inl.length) {
              const glue = { text: ' ', from: -1 };
              last.inl = [...last.inl, glue, ...more.inl];
              if (last.body) last.body = [...last.body, glue, ...more.inl];
            }
            i++;
            continue;
          }
          break;
        }
        const level = m[1]!.replace(/\t/g, '  ').length >= 2 && items.length ? 1 : 0;
        if (level === 0 && !!m[3] !== ordered) break;
        const at = lines[i]!.from + lines[i]!.text.length - m[4]!.length;
        raws.push({ text: m[4]!, from: at });
        items.push(readItem(m[4]!, at, level));
        i++;
      }
      const to = end(i - 1);
      const from = lines[start]!.from;
      if (!ordered && items.length >= 2) {
        const dates = raws.map((r) => DATE.exec(r.text));
        if (dates.every(Boolean)) {
          blocks.push({
            t: 'timeline',
            items: dates.map((d, k) => ({
              date: parseInline(d![1]!, raws[k]!.from),
              inl: parseInline(d![2]!, raws[k]!.from + raws[k]!.text.length - d![2]!.length)
            })),
            from,
            to
          });
          continue;
        }
        const figs = raws.map((r) => readFigure(r.text, 70));
        if (figs.every(Boolean) && items.length <= 6) {
          blocks.push({ t: 'figures', items: figs.map((f, k) => figure(f!, raws[k]!)), from, to });
          continue;
        }
      }
      blocks.push({ t: 'list', ordered, items, from, to });
      continue;
    }

    // A number with a label
    const [t, at] = trimSrc(text, line.from);
    const fig = readFigure(t, 90);
    if (fig) {
      const item = figure(fig, { text: t, from: at });
      const prev = blocks[blocks.length - 1];
      if (prev?.t === 'figures' && prev.items.length < 6) {
        prev.items.push(item);
        prev.to = end(i);
      } else blocks.push({ t: 'figures', items: [item], from: line.from, to: end(i) });
      i++;
      continue;
    }

    blocks.push({ t: 'text', inl: parseInline(t, at), tight: i > 0 && !!lines[i - 1]!.text.trim() && blocks[blocks.length - 1]?.t === 'text', from: line.from, to: end(i) });
    i++;
  }
  return group(blocks);
}

/**
 * "2,100 riders lost" is a number with a label. A sentence is not, and neither
 * is a line with a second number in it, such as an address with opening hours.
 */
function readFigure(text: string, max: number): RegExpExecArray | null {
  if (text.length > max || /[.!?]$/.test(text)) return null;
  const m = FIGURE.exec(text);
  return m && !/\d/.test(m[2]!) ? m : null;
}

function figure(m: RegExpExecArray, r: SrcLine) {
  return {
    value: [{ text: m[1]!.trim(), from: r.from }],
    label: parseInline(m[2]!, r.from + r.text.length - m[2]!.length)
  };
}

/** 2 subheadings, each with something under it, compare 2 things. */
function group(blocks: Block[]): Block[] {
  const subs = blocks.map((b, i) => (b.t === 'sub' && ((b as { level?: number }).level ?? 3) >= 3 ? i : -1)).filter((i) => i >= 0);
  if (subs.length < 2) return blocks;
  const parts = subs.map((at, k) => blocks.slice(at + 1, subs[k + 1] ?? blocks.length));
  const simple = parts.every((p) => p.length > 0 && p.every((b) => b.t === 'text' || b.t === 'list' || b.t === 'figures' || b.t === 'picture'));
  if (!simple) return blocks;
  const head = blocks.slice(0, subs[0]);
  if (subs.length === 2) {
    return [
      ...head,
      {
        t: 'compare',
        sides: subs.map((at, k) => ({ head: (blocks[at] as { inl: Inline[] }).inl, blocks: parts[k]! })),
        from: blocks[subs[0]!]!.from,
        to: blocks[blocks.length - 1]!.to
      }
    ];
  }
  // 3 or more: parallel points, each with a heading.
  if (parts.every((p) => p.every((b) => b.t === 'text'))) {
    return [
      ...head,
      {
        t: 'list',
        ordered: false,
        items: subs.map((at, k) => {
          const h = (blocks[at] as { inl: Inline[] }).inl;
          const body = parts[k]!.flatMap((b, n) => [...(n ? [{ text: ' ', from: -1 }] : []), ...(b as { inl: Inline[] }).inl]);
          return { inl: [...h, { text: ' ', from: -1 }, ...body], head: h, body, level: 0 };
        }),
        from: blocks[subs[0]!]!.from,
        to: blocks[blocks.length - 1]!.to
      }
    ];
  }
  return blocks;
}

export function toLines(text: string, base = 0): SrcLine[] {
  const out: SrcLine[] = [];
  let from = base;
  for (const l of text.split('\n')) {
    out.push({ text: l.endsWith('\r') ? l.slice(0, -1) : l, from });
    from += l.length + 1;
  }
  return out;
}

export function frontMatter(text: string): { meta: Partial<Record<MetaKey, string>>; end: number } {
  const lines = toLines(text);
  if (!SEPARATOR.test(lines[0]?.text ?? '')) return { meta: {}, end: 0 };
  const meta: Partial<Record<MetaKey, string>> = {};
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i]!;
    if (SEPARATOR.test(l.text)) return i > 1 ? { meta, end: Math.min(text.length, l.from + l.text.length + 1) } : { meta: {}, end: 0 };
    const m = /^([a-z]+):\s*(.*)$/i.exec(l.text);
    if (!m) return { meta: {}, end: 0 };
    const k = m[1]!.toLowerCase() as MetaKey;
    if (META_KEYS.includes(k)) meta[k] = m[2]!.trim();
  }
  return { meta: {}, end: 0 };
}

export function parseTime(s: string): number | null {
  const m = /^\s*(?:(\d{1,3}):)?(\d{1,3})(?::(\d{2}))?\s*(s|sec|seconds|m|min|minutes)?\s*$/i.exec(s);
  if (!m) return null;
  if (m[3]) return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  if (m[1]) return Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) * (/^s/i.test(m[4] ?? '') ? 1 : 60);
}

/** Slide ranges in the source; fences hide lines of dashes. */
export function slideRanges(text: string): { from: number; to: number; sep: number }[] {
  const { end } = frontMatter(text);
  const lines = toLines(text.slice(end), end);
  const out: { from: number; to: number; sep: number }[] = [];
  let start = end;
  let fence = '';
  for (const l of lines) {
    if (fence) {
      if (l.text.startsWith(fence)) fence = '';
      continue;
    }
    const f = FENCE.exec(l.text);
    if (f) fence = f[1]!;
    else if (SEPARATOR.test(l.text)) {
      out.push({ from: start, to: Math.max(start, l.from - 1), sep: l.from });
      start = Math.min(text.length, l.from + l.text.length + 1);
    }
  }
  out.push({ from: start, to: text.length, sep: text.length });
  return out;
}

export function parseSlide(text: string, from: number, to: number, index: number): Slide {
  const all = toLines(text.slice(from, to), from);
  let notesFrom = -1;
  let fence = '';
  const lines: SrcLine[] = [];
  const notes: string[] = [];
  let pin: string | null = null;
  let seconds: number | null = null;
  for (const l of all) {
    if (notesFrom >= 0) {
      notes.push(l.text);
      continue;
    }
    if (fence) {
      if (l.text.startsWith(fence)) fence = '';
    } else {
      const f = FENCE.exec(l.text);
      if (f) fence = f[1]!;
      else if (NOTES.test(l.text)) {
        notesFrom = l.from;
        continue;
      }
      const d = DIRECTIVE.exec(l.text);
      if (d && d[1]!.toLowerCase() === 'layout') {
        pin = (d[2] ?? '').trim().toLowerCase() || null;
        lines.push({ text: '', from: l.from });
        continue;
      }
      if (d && d[1]!.toLowerCase() === 'time') {
        seconds = parseTime(d[2] ?? '');
        lines.push({ text: '', from: l.from });
        continue;
      }
    }
    lines.push(l);
  }
  const blocks = parseBlocks(lines);
  let title: Inline[] | null = null;
  let titleRange: [number, number] | null = null;
  let kicker: Inline[] | null = null;
  const at = blocks.findIndex((b) => b.t === 'sub' && ((b as { level?: number }).level ?? 3) <= 2);
  if (at === 0 || (at === 1 && blocks[0]!.t === 'text' && textOf(blocks[0]!.inl).length <= 48)) {
    const h = blocks[at] as Extract<Block, { t: 'sub' }>;
    title = h.inl;
    titleRange = [h.from, h.to];
    if (at === 1) kicker = (blocks[0] as { inl: Inline[] }).inl;
    blocks.splice(0, at + 1);
  } else if (blocks[0]?.t === 'sub') {
    title = blocks[0].inl;
    titleRange = [blocks[0].from, blocks[0].to];
    blocks.shift();
  }
  while (notes.length && !notes[0]!.trim()) notes.shift();
  while (notes.length && !notes[notes.length - 1]!.trim()) notes.pop();
  return { index, from, to, title, titleRange, kicker, blocks, notes: notes.join('\n'), notesFrom, pin, seconds };
}

const slideCache = new Map<string, Slide>();

export function parseDeck(text: string): Deck {
  const { meta } = frontMatter(text);
  const slides = slideRanges(text).map((r, i) => {
    const key = `${r.from}|${i}|${text.slice(r.from, r.to)}`;
    let s = slideCache.get(key);
    if (!s) {
      s = parseSlide(text, r.from, r.to, i);
      if (slideCache.size > 1200) slideCache.clear();
      slideCache.set(key, s);
    }
    return s;
  });
  const hexOf = (v?: string) => (v && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? v.toLowerCase() : null);
  const format = (['16:9', '4:3', '9:16'] as FormatId[]).find((f) => f === meta.format) ?? '16:9';
  const minutes = Number(meta.minutes);
  return {
    meta: {
      title: meta.title || firstTitle(slides) || 'Untitled deck',
      theme: meta.theme || 'timetable',
      format,
      minutes: minutes > 0 && minutes < 1000 ? minutes : null,
      paper: hexOf(meta.paper),
      accent: hexOf(meta.accent),
      display: meta.display || null,
      text: meta.text || null
    },
    slides
  };
}

function firstTitle(slides: Slide[]): string {
  for (const s of slides) {
    if (s.title) return textOf(s.title).slice(0, 120);
    const b = s.blocks[0];
    if (b && 'inl' in b) return textOf(b.inl).slice(0, 80);
  }
  return '';
}

export type Change = { from: number; to: number; insert: string };

export const apply = (text: string, changes: Change[]) =>
  [...changes].sort((a, b) => b.from - a.from).reduce((t, c) => t.slice(0, c.from) + c.insert + t.slice(c.to), text);

/** Sets or removes a line at the top of the deck. */
export function setMeta(text: string, values: Partial<Record<MetaKey, string | null>>): Change[] {
  const { meta, end } = frontMatter(text);
  const next: Partial<Record<MetaKey, string>> = { ...meta };
  for (const [k, v] of Object.entries(values) as [MetaKey, string | null][]) {
    if (v === null || v === '') delete next[k];
    else next[k] = v.replace(/[\r\n]+/g, ' ').trim();
  }
  const body = META_KEYS.filter((k) => next[k]).map((k) => `${k}: ${next[k]}`);
  const insert = body.length ? `---\n${body.join('\n')}\n---\n` : '';
  if (insert === text.slice(0, end)) return [];
  return [{ from: 0, to: end, insert: insert + (end || !insert || text.startsWith('\n') ? '' : '\n') }];
}

/** Sets or removes `[layout: …]`, `[time: …]`, or `[chart: …]` on a slide. */
export function setDirective(text: string, slide: Slide, name: 'layout' | 'time' | 'chart', value: string | null): Change[] {
  const stop = slide.notesFrom >= 0 ? slide.notesFrom : slide.to;
  const lines = toLines(text.slice(slide.from, stop), slide.from);
  const re = name === 'chart' ? /^\[(?:chart|table)(?::[^\]]*)?\][ \t]*$/i : new RegExp(`^\\[${name}(?::[^\\]]*)?\\][ \\t]*$`, 'i');
  const old = lines.find((l) => re.test(l.text));
  const line = value === 'table' ? '[table]' : `[${name}: ${value}]`;
  if (old) {
    if (value !== null) return [{ from: old.from, to: old.from + old.text.length, insert: line }];
    const stopAt = Math.min(text.length, old.from + old.text.length + 1);
    return [{ from: old.from, to: stopAt, insert: '' }];
  }
  if (value === null) return [];
  if (name === 'chart') {
    const table = slide.blocks.find((b) => b.t === 'table');
    return table ? [{ from: table.from, to: table.from, insert: line + '\n' }] : [];
  }
  const first = lines.find((l) => l.text.trim());
  const at = first ? first.from : slide.from;
  return [{ from: at, to: at, insert: line + '\n' }];
}

/**
 * The deck without anything meant for the speaker: notes, planned times, and
 * the planned length. This is what a shared link sends.
 */
export function publicText(text: string): string {
  const { meta, end } = frontMatter(text);
  delete meta.minutes;
  const head = META_KEYS.filter((k) => meta[k]).map((k) => `${k}: ${meta[k]}`);
  const slides = slideRanges(text).map((r) => {
    const s = parseSlide(text, r.from, r.to, 0);
    const src = text.slice(r.from, s.notesFrom >= 0 ? s.notesFrom : r.to);
    let fence = '';
    return src
      .split('\n')
      .filter((l) => {
        if (fence) {
          if (l.startsWith(fence)) fence = '';
          return true;
        }
        const f = FENCE.exec(l);
        if (f) fence = f[1]!;
        return !/^\[time(?::[^\]]*)?\][ \t\r]*$/i.test(l) && !/^\s*<!--.*-->\s*$/.test(l);
      })
      .join('\n')
      .trim();
  });
  void end;
  return `${head.length ? `---\n${head.join('\n')}\n---\n\n` : ''}${slides.join('\n\n---\n\n')}\n`;
}

/** Every picture a deck mentions, once each. */
export function pictureRefs(text: string): string[] {
  const refs = new Set<string>();
  for (const m of text.matchAll(new RegExp(PICTURE.source, 'g'))) refs.add(m[2]!);
  return [...refs];
}

/* Splitting a slide that holds too much */

type Unit = { src: string; kind: string; head?: string };

export function slideUnits(text: string, s: Slide): Unit[] {
  const units: Unit[] = [];
  const stop = s.notesFrom >= 0 ? s.notesFrom : s.to;
  let n = 0;
  const walk = (b: Block) => {
    const src = text.slice(b.from, Math.min(b.to, stop));
    n++;
    if (b.t === 'text' || b.t === 'quote') {
      const quote = b.t === 'quote';
      const clean = quote ? src.replace(/^\s*>\s?/gm, '') : src;
      const parts = clean.match(/[^.!?。！？]+(?:[.!?。！？]+["'”’)]*|$)\s*/g) ?? [clean];
      const bits: string[] = [];
      for (const p of parts) {
        // A sentence too long for any slide breaks at a space.
        const words = p.trim().split(/\s+/);
        for (let i = 0; i < words.length; i += 60) bits.push(words.slice(i, i + 60).join(' '));
      }
      for (const p of bits.filter(Boolean)) units.push({ src: quote ? `> ${p}` : p, kind: `${quote ? 'q' : 'p'}${n}` });
    } else if (b.t === 'list' || b.t === 'timeline' || b.t === 'figures') {
      let cur = '';
      for (const l of src.split('\n')) {
        if (cur && /^\s{2,}\S/.test(l)) cur += '\n' + l;
        else {
          if (cur.trim()) units.push({ src: cur, kind: `l${n}` });
          cur = l;
        }
      }
      if (cur.trim()) units.push({ src: cur, kind: `l${n}` });
    } else if (b.t === 'code') {
      const ls = src.split('\n');
      const open = ls[0]!.replace(/\{.*\}/, '').trimEnd();
      for (const l of b.lines) units.push({ src: l.text, kind: `c${n}`, head: open });
    } else if (b.t === 'table') {
      const ls = src.split('\n');
      const dir = b.chart ? '' : '[table]\n';
      for (const l of ls.slice(2)) units.push({ src: l, kind: `t${n}`, head: `${dir}${ls[0]}\n${ls[1]}` });
    } else if (b.t === 'compare') {
      for (const side of b.sides) {
        units.push({ src: `### ${textOf(side.head)}`, kind: `h${n}` });
        side.blocks.forEach(walk);
      }
    } else units.push({ src, kind: `x${n}` });
  };
  s.blocks.forEach(walk);
  return units;
}

export function joinUnits(units: Unit[]): string {
  let out = '';
  for (let i = 0; i < units.length; i++) {
    const u = units[i]!;
    const same = i > 0 && units[i - 1]!.kind === u.kind;
    if (!same) out += out ? '\n\n' : '';
    if (u.kind[0] === 'c') {
      if (!same) out += u.head + '\n';
      out += u.src + '\n';
      if (units[i + 1]?.kind !== u.kind) out += '```';
    } else if (u.kind[0] === 't') out += (same ? '\n' : u.head + '\n') + u.src;
    else if (u.kind[0] === 'l' || u.kind[0] === 'q') out += (same ? '\n' : '') + u.src;
    else out += (same ? ' ' : '') + u.src;
  }
  return out;
}
