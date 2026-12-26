import { safeLink } from '~/engine/parse';

/*
 * Turns pasted HTML, Word text, and plain notes into an outline. The result is
 * only ever Markdown text: tags are read, never kept, so nothing can run.
 */

type Token = { kind: 'open' | 'close' | 'text'; name: string; attrs: Record<string, string>; text: string };

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', deg: '°', times: '×' };

export const decodeEntities = (s: string) =>
  s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));?/gi, (all, d, x, n) => {
    if (n) return ENTITIES[n.toLowerCase()] ?? all;
    const c = d ? Number(d) : parseInt(x, 16);
    return c > 31 && c < 0x110000 && !(c >= 0xd800 && c < 0xe000) ? String.fromCodePoint(c) : ' ';
  });

/** Elements whose contents are never text for a reader. */
const DROP = new Set(['script', 'style', 'noscript', 'template', 'iframe', 'object', 'embed', 'applet', 'svg', 'math', 'head', 'title', 'textarea', 'select', 'canvas', 'audio', 'video', 'frameset', 'xml']);
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'col', 'wbr', 'area', 'base', 'source', 'track']);

export function tokenize(html: string): Token[] {
  const out: Token[] = [];
  const re = /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\?[\s\S]*?>|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)(\/?)>|([^<]+|<)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[5] !== undefined) {
      out.push({ kind: 'text', name: '', attrs: {}, text: decodeEntities(m[5]) });
      continue;
    }
    if (!m[2]) continue;
    const name = m[2].toLowerCase();
    if (!m[1] && DROP.has(name)) {
      if (!/\/\s*$/.test(m[3] ?? '')) {
        const end = new RegExp(`</${name.replace(/[^\w:-]/g, '')}\\s*>`, 'gi');
        end.lastIndex = re.lastIndex;
        const e = end.exec(html);
        re.lastIndex = e ? end.lastIndex : html.length;
      }
      continue;
    }
    const attrs: Record<string, string> = {};
    if (!m[1]) for (const a of (m[3] ?? '').matchAll(/([^\s"'=<>/]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) attrs[a[1]!.toLowerCase()] ??= decodeEntities(a[2] ?? a[3] ?? a[4] ?? '');
    out.push({ kind: m[1] ? 'close' : 'open', name, attrs, text: '' });
  }
  return out;
}

export type Note = { kind: 'h'; level: number; text: string } | { kind: 'p' | 'quote'; text: string } | { kind: 'li'; ordered: boolean; level: number; text: string } | { kind: 'table'; rows: string[][] } | { kind: 'code'; text: string } | { kind: 'rule' };

const tidy = (s: string) => s.replace(/[\u200b\ufeff\u00ad]/g, '').replace(/[ \t\r\n\u00a0]+/g, ' ').trim();

/** Text that would be read as markup in an outline keeps its plain meaning. */
/** "Tomatoes 420 lb": what was counted, then how much. */
const AMOUNT = /^(\p{L}[^\d.!?;]{0,38}?)\s*(?:[:–—-]\s*|\s)([~<>+-]?[$€£¥]?\d[\d,.]*(?:\s?(?:%|°|\p{Ll}{1,8}))?)$/u;
const DATED = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?$/i;
const amount = (l: string | undefined) => {
  const m = AMOUNT.exec(l?.trim() ?? '');
  return m && !DATED.test(m[1]!) ? { label: m[1]!, value: m[2]! } : null;
};
/** How many lines from here on each name a different thing and its amount. */
const amounts = (lines: (string | undefined)[], from: number): { label: string; value: string }[] => {
  const out: { label: string; value: string }[] = [];
  for (let i = from; i < lines.length; i++) {
    const a = amount(lines[i]);
    if (!a || out.some((o) => o.label === a.label)) break;
    out.push(a);
  }
  return out.length > 1 ? out : [];
};

const guard = (s: string) => s.replace(/^(#{1,6}\s|>|-{3,}\s*$|notes:?\s*$|\[(?:layout|time|chart|table)\b)/i, '\\$1');

export function readHtml(html: string): Note[] {
  const notes: Note[] = [];
  const lists: boolean[] = [];
  let buf = '';
  let block: { kind: 'p' | 'h' | 'li' | 'quote'; level: number; ordered: boolean } = { kind: 'p', level: 0, ordered: false };
  let quote = 0;
  let pre = 0;
  let table: string[][] | null = null;
  let row: string[] | null = null;
  const marks: { tag: string; close: string }[] = [];

  const flush = () => {
    const text = pre ? buf.replace(/\s+$/, '') : tidy(buf).replace(/\*\*\s*\*\*/g, '').replace(/\*\*(\s*)(.+?)(\s*)\*\*/g, (_, a: string, t: string, b: string) => `${a}**${t}**${b}`);
    buf = '';
    if (!text.trim() || !text.replace(/[*_]/g, '').trim()) return;
    if (pre) notes.push({ kind: 'code', text });
    else if (block.kind === 'h') notes.push({ kind: 'h', level: block.level, text: text.replace(/\*\*/g, '') });
    else if (block.kind === 'li') notes.push({ kind: 'li', ordered: block.ordered, level: block.level, text });
    else if (quote) notes.push({ kind: 'quote', text });
    else {
      // Word keeps bullets as text in front of a paragraph.
      const b = /^([•·▪◦‣o§–-])\s+(\S.*)$/u.exec(text);
      const n = /^(\d{1,2})[.)]\s+(\S.*)$/.exec(text);
      if (b && b[1] !== 'o') notes.push({ kind: 'li', ordered: false, level: 0, text: b[2]! });
      else if (n) notes.push({ kind: 'li', ordered: true, level: 0, text: n[2]! });
      else notes.push({ kind: 'p', text });
    }
  };

  for (const t of tokenize(html)) {
    if (t.kind === 'text') {
      buf += pre ? t.text : t.text.replace(/\s+/g, ' ');
      continue;
    }
    const open = t.kind === 'open';
    const h = /^h([1-6])$/.exec(t.name);
    if (row && table) {
      if (t.name === 'td' || t.name === 'th') {
        if (open) buf = '';
        else {
          row.push(tidy(buf).replace(/\|/g, '\\|'));
          buf = '';
        }
      } else if (t.name === 'tr' && !open) {
        if (row.length) table.push(row);
        row = null;
      }
      continue;
    }
    if (t.name === 'table') {
      flush();
      if (open) table = [];
      else {
        if (table?.length) notes.push({ kind: 'table', rows: table });
        table = null;
      }
    } else if (t.name === 'tr' && table) {
      if (open) row = [];
    } else if (h) {
      flush();
      block = open ? { kind: 'h', level: Number(h[1]), ordered: false } : { kind: 'p', level: 0, ordered: false };
    } else if (t.name === 'ul' || t.name === 'ol') {
      flush();
      if (open) lists.push(t.name === 'ol');
      else lists.pop();
      block = { kind: 'p', level: 0, ordered: false };
    } else if (t.name === 'li') {
      flush();
      block = open ? { kind: 'li', level: Math.max(0, lists.length - 1), ordered: lists[lists.length - 1] ?? false } : { kind: 'p', level: 0, ordered: false };
    } else if (t.name === 'blockquote') {
      flush();
      quote = Math.max(0, quote + (open ? 1 : -1));
    } else if (t.name === 'pre') {
      if (open) flush();
      if (open) pre++;
      else {
        flush();
        pre = Math.max(0, pre - 1);
      }
    } else if (t.name === 'hr') {
      flush();
      notes.push({ kind: 'rule' });
    } else if (t.name === 'br') {
      if (pre) buf += '\n';
      else if (block.kind === 'p') flush();
      else buf += ' ';
    } else if (['p', 'div', 'section', 'article', 'header', 'footer', 'main', 'figure', 'figcaption', 'address', 'dl', 'dt', 'dd'].includes(t.name)) {
      // Google Docs and Word put a paragraph inside each list item.
      if (block.kind !== 'li' && block.kind !== 'h') {
        flush();
        const cls = t.attrs.class ?? '';
        const word = open && /MsoHeading(\d)|MsoTitle/i.exec(cls);
        if (word) block = { kind: 'h', level: Number(word[1] ?? 1), ordered: false };
        const li = open && /MsoListParagraph/i.test(cls);
        if (li) block = { kind: 'p', level: 0, ordered: false };
      } else if (!open && block.kind === 'h' && t.name === 'p') {
        flush();
        block = { kind: 'p', level: 0, ordered: false };
      }
    } else if (open && !VOID.has(t.name)) {
      const style = t.attrs.style ?? '';
      const strong = (t.name === 'b' && !/font-weight:\s*(normal|400)/i.test(style)) || t.name === 'strong' || /font-weight:\s*(bold|[6-9]00)/i.test(style);
      const em = t.name === 'i' || t.name === 'em' || /font-style:\s*italic/i.test(style);
      const href = t.name === 'a' ? safeLink(t.attrs.href ?? '') : undefined;
      if (href && !/[()]/.test(href)) {
        buf += '[';
        marks.push({ tag: t.name, close: `](${href})` });
      } else if (t.name === 'code' && !pre) {
        buf += '`';
        marks.push({ tag: t.name, close: '`' });
      } else if (strong && !pre && block.kind !== 'h') {
        buf += '**';
        marks.push({ tag: t.name, close: '**' });
      } else if (em && !pre) {
        buf += '*';
        marks.push({ tag: t.name, close: '*' });
      } else marks.push({ tag: t.name, close: '' });
    } else if (!open) {
      for (let k = marks.length - 1; k >= 0; k--)
        if (marks[k]!.tag === t.name) {
          buf += marks[k]!.close;
          marks.splice(k, 1);
          break;
        }
    }
  }
  flush();
  return notes;
}

/** Plain text: Markdown stays as it is; loose notes get their shape found. */
export function readPlain(text: string): Note[] {
  const notes: Note[] = [];
  const lines = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n');
  const blankAt = (i: number) => i < 0 || i >= lines.length || !lines[i]!.trim();
  // Lines wrapped by a mail program are joined again.
  const long = lines.filter((l) => l.trim().length > 55 && l.trim().length < 90).length;
  const wrapped = long > 4 && long > lines.filter((l) => l.trim().length >= 90).length * 3;
  let para = '';
  const flush = () => {
    if (para.trim()) notes.push({ kind: 'p', text: tidy(para) });
    para = '';
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    const l = raw.trim();
    if (!l) {
      flush();
      continue;
    }
    if (l.startsWith('```')) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i]!)) code.push(lines[i]!);
      notes.push({ kind: 'code', text: code.join('\n') });
      continue;
    }
    if (l.includes('|') && /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1]?.trim() ?? '')) {
      flush();
      const rows = [l];
      i++;
      while (lines[i + 1]?.includes('|')) rows.push(lines[++i]!.trim());
      notes.push({ kind: 'table', rows: rows.map((r) => r.replace(/^\||\|$/g, '').split('|').map((x) => x.trim())) });
      continue;
    }
    if (l.includes('\t') && (lines[i + 1] ?? '').includes('\t')) {
      // Cells copied from a spreadsheet
      flush();
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.includes('\t')) rows.push(lines[i++]!.split('\t').map((x) => tidy(x).replace(/\|/g, '\\|')));
      i--;
      notes.push({ kind: 'table', rows });
      continue;
    }
    const md = /^(#{1,6})\s+(\S.*?)\s*#*$/.exec(l);
    if (md) {
      flush();
      notes.push({ kind: 'h', level: md[1]!.length, text: md[2]! });
      continue;
    }
    if (/^(?:-{3,}|\*{3,}|_{3,}|={3,})$/.test(l)) {
      flush();
      notes.push({ kind: 'rule' });
      continue;
    }
    const li = /^(\s*)(?:([-*+•·▪◦‣–])|(\d{1,2})[.)])\s+(\S.*)$/u.exec(raw.replace(/\t/g, '  '));
    if (li) {
      flush();
      notes.push({ kind: 'li', ordered: !!li[3], level: li[1]!.length >= 2 && notes[notes.length - 1]?.kind === 'li' ? 1 : 0, text: tidy(li[4]!) });
      continue;
    }
    if (l.startsWith('>')) {
      flush();
      notes.push({ kind: 'quote', text: tidy(l.replace(/^>\s*/, '')) });
      continue;
    }
    // A line in quotation marks, with who said it on the next line.
    const by = /^\s*(?:—|–|--?)\s*(\p{Lu}.{1,80})$/u.exec(lines[i + 1] ?? '');
    if (/^["“].+["”]$/.test(l) && by) {
      flush();
      notes.push({ kind: 'quote', text: `${tidy(l.slice(1, -1))}\n\n— ${tidy(by[1]!)}` });
      i++;
      continue;
    }
    // Amounts keep a line each.
    if (amount(l) && (amount(lines[i - 1]) || amount(lines[i + 1]))) {
      flush();
      notes.push({ kind: 'p', text: tidy(l) });
      continue;
    }
    // A short line alone, without a full stop, that introduces more text.
    const words = l.split(/\s+/).length;
    let run = 0;
    while (run < 3 && !blankAt(i + 1 + run) && lines[i + 1 + run]!.trim().split(/\s+/).length <= 8) run++;
    // Over a list of amounts, it does so even without a blank line before it.
    if (!para && words <= 6 && !/[\d.!?,;:]$/.test(l) && !/^\d/.test(l) && amounts(lines, i + 1).length) {
      notes.push({ kind: 'h', level: notes.length ? 2 : 1, text: tidy(l) });
      continue;
    }
    const alone = !para && blankAt(i - 1);
    const shout = l.length > 3 && l === l.toUpperCase() && /[A-Z]/.test(l) && words <= 10;
    const colon = l.endsWith(':') && words <= 10;
    if (alone && words <= 10 && l.length <= 80 && (shout || colon || (!/[.!?,;:]$/.test(l) && (blankAt(i + 1) ? !blankAt(i + 2) : (lines[i + 1]!.trim().split(/\s+/).length > 10 || /^\s*[-*•\d]|\t|\|/.test(lines[i + 1]!) || (run > 1 && !/^[$€£]?\d/.test(l)) || ((!wrapped || l.length < 45) && /[.!?]["”’)]*\s*$/.test(lines[i + 1]!))))))) {
      notes.push({ kind: 'h', level: notes.length ? 2 : 1, text: shout ? l.charAt(0) + l.slice(1).toLowerCase() : l.replace(/:$/, '') });
      continue;
    }
    // Between 2 finished sentences, a short line without a full stop is one too.
    if (!wrapped && words <= 6 && /^\p{Lu}/u.test(l) && !/[.!?,;:]$/.test(l) && !/\d/.test(l) && /[.!?]["”’)]*\s*$/.test(lines[i - 1] ?? '') && /[.!?]["”’)]*\s*$/.test(lines[i + 1] ?? '')) {
      notes.push({ kind: 'h', level: 2, text: tidy(l) });
      continue;
    }
    if (wrapped) para += (para ? ' ' : '') + l;
    else {
      flush();
      para = l;
      flush();
    }
  }
  flush();
  return notes;
}

const count = (s: string) => s.split(/\s+/).filter(Boolean).length;
const firstSentence = (s: string) => /^.+?[.!?](?=\s|$)["”’)]*/.exec(s)?.[0] ?? s;

/**
 * Notes become slides by fixed rules:
 *  1. A heading starts a slide. So does a line of dashes.
 *  2. A paragraph of up to 40 words is shown. A longer one shows its first
 *     sentence, and the whole paragraph goes to the notes.
 *  3. Every further paragraph of more than 25 words gets a slide of its own.
 *  4. Lists stay together, up to 7 items on a slide.
 *     Lines such as "Tomatoes 420 lb" become numbers with labels.
 *  5. Tables, quotes, and code each get a slide of their own after text.
 */
export function notesToOutline(notes: Note[]): string {
  type Sheet = { title: string; body: string[]; notes: string[]; words: number };
  const sheets: Sheet[] = [];
  let cur: Sheet | null = null;
  let under = '';
  const start = (title: string) => {
    cur = { title, body: [], notes: [], words: 0 };
    sheets.push(cur);
    return cur;
  };
  const sheet = () => cur ?? start('');
  const levels = notes.filter((n): n is Extract<Note, { kind: 'h' }> => n.kind === 'h').map((n) => n.level);
  const deep = levels.length ? Math.min(...levels) + 1 : 1;
  const listOf = (from: number) => {
    let to = from;
    while (notes[to]?.kind === 'li') to++;
    return to;
  };

  for (let i = 0; i < notes.length; i++) {
    const n = notes[i]!;
    if (n.kind === 'rule') {
      cur = null;
      under = '';
    } else if (n.kind === 'h') {
      const s = start(n.text);
      if (n.level > deep && under) s.body.push();
      under = n.text;
    } else if (n.kind === 'p' && amounts(notes.slice(i).map((x) => (x.kind === 'p' ? x.text : undefined)), 0).length) {
      const items = amounts(notes.slice(i).map((x) => (x.kind === 'p' ? x.text : undefined)), 0);
      let s = sheet();
      if (s.words > 40) s = start(s.title);
      // Up to 6 stand as large numbers with labels; more read better as a list.
      s.body.push(items.map((a) => (items.length <= 6 ? `${a.value}: ${a.label}` : `- ${a.label}: ${a.value}`)).join('\n'));
      s.words += 20;
      i += items.length - 1;
    } else if (n.kind === 'p') {
      const w = count(n.text);
      let s = sheet();
      const full = s.body.length > 0 && (s.words > 40 || w > 25);
      if (full) s = start('');
      if (w <= 40) {
        s.body.push(guard(n.text));
        s.words += w;
      } else {
        const lead = firstSentence(n.text);
        if (count(lead) <= 30) {
          if (!s.title && count(lead) <= 14) s.title = lead.replace(/\.$/, '');
          else s.body.push(guard(lead));
        } else s.body.push(guard(lead.split(/\s+/).slice(0, 40).join(' ')));
        s.words += Math.min(40, count(lead));
        s.notes.push(n.text);
      }
    } else if (n.kind === 'li') {
      const to = listOf(i);
      const items = notes.slice(i, to) as Extract<Note, { kind: 'li' }>[];
      let s = sheet();
      if (s.words > 40) s = start(s.title);
      // Up to 7 items on a slide; longer lists run on under the same heading.
      const size = items.length <= 7 ? items.length : Math.ceil(items.length / Math.ceil(items.length / 6));
      for (let k = 0; k < items.length; k += size) {
        if (k) s = start(s.title);
        let no = k;
        s.body.push(
          items
            .slice(k, k + size)
            .map((it) => (it.level ? `  - ${it.text}` : it.ordered ? `${++no}. ${it.text}` : `- ${it.text}`))
            .join('\n')
        );
        s.words += 20;
      }
      i = to - 1;
    } else {
      let s = sheet();
      if (s.body.length) s = start(n.kind === 'quote' ? '' : s.title);
      if (n.kind === 'quote') s.body.push(`> ${n.text}`);
      else if (n.kind === 'code') s.body.push(`\`\`\`\n${n.text.replace(/```/g, "'''")}\n\`\`\``);
      else if (n.kind === 'table') {
        const cols = Math.max(...n.rows.map((r) => r.length));
        const line = (r: string[]) => `| ${Array.from({ length: cols }, (_, k) => r[k] ?? '').join(' | ')} |`;
        s.body.push([line(n.rows[0]!), `|${' --- |'.repeat(cols)}`, ...n.rows.slice(1).map(line)].join('\n'));
      }
      s.words += 40;
      cur = null;
    }
  }
  return sheets
    .filter((s) => s.title || s.body.length)
    .map((s) => [s.title ? `# ${s.title}` : '', ...s.body, s.notes.length ? `Notes\n${s.notes.join('\n\n')}` : ''].filter(Boolean).join('\n\n'))
    .join('\n\n---\n\n');
}

/** Is this already an outline, with slides or headings marked? */
const isOutline = (t: string) => /^-{3,}[ \t]*$/m.test(t) && /^#{1,3} /m.test(t);

export function outlineFrom(paste: { html?: string; text: string }): string {
  if (isOutline(paste.text)) return paste.text.replace(/\r\n?/g, '\n').trim();
  const html = paste.html && /<(?:p|h[1-6]|li|table|div|br|span|b|strong)\b/i.test(paste.html) ? readHtml(paste.html) : [];
  const rich = html.some((n) => n.kind !== 'p');
  const notes = rich ? html : readPlain(paste.text || html.map((n) => ('text' in n ? n.text : '')).join('\n\n'));
  return notesToOutline(notes);
}

/** Rich text pasted into the middle of a slide: blocks, not new slides. */
export function inlineFrom(html: string): string {
  return readHtml(html)
    .map((n) => {
      if (n.kind === 'h') return `${'#'.repeat(Math.min(3, n.level))} ${n.text}`;
      if (n.kind === 'li') return `${n.level ? '  ' : ''}${n.ordered ? '1.' : '-'} ${n.text}\u0000`;
      if (n.kind === 'quote') return `> ${n.text}`;
      if (n.kind === 'code') return `\`\`\`\n${n.text}\n\`\`\``;
      if (n.kind === 'table') return notesToOutline([n]);
      if (n.kind === 'rule') return '';
      return guard(n.text);
    })
    .filter(Boolean)
    .join('\n\n')
    .replace(/\u0000\n\n(?=\s*(?:-|1\.) )/g, '\n')
    .replace(/\u0000/g, '');
}

/* SVG files are cleaned here, then drawn to pixels before they are kept. */

const SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'pattern', 'text', 'tspan', 'use', 'symbol', 'title', 'desc']);
const SVG_ATTRS = /^(?:xmlns|viewbox|preserveaspectratio|width|height|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|fx|fy|d|points|transform|fill|fill-rule|fill-opacity|stroke|stroke-width|stroke-linecap|stroke-linejoin|stroke-dasharray|stroke-dashoffset|stroke-opacity|stroke-miterlimit|opacity|offset|stop-color|stop-opacity|gradientunits|gradienttransform|patternunits|patterntransform|clip-path|clip-rule|clippathunits|mask|id|font-size|font-family|font-weight|text-anchor|letter-spacing|dx|dy|href|xlink:href)$/;
const CASED: Record<string, string> = { viewbox: 'viewBox', preserveaspectratio: 'preserveAspectRatio', gradientunits: 'gradientUnits', gradienttransform: 'gradientTransform', patternunits: 'patternUnits', patterntransform: 'patternTransform', clippathunits: 'clipPathUnits', lineargradient: 'linearGradient', radialgradient: 'radialGradient', clippath: 'clipPath' };

export function cleanSvg(source: string): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  let out = '';
  const re = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![^>]*>|<\?[\s\S]*?\?>|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)/g;
  const stack: string[] = [];
  let skip = '';
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    if (m[4] !== undefined) {
      if (!skip && stack.some((t) => t === 'text' || t === 'tspan')) out += esc(decodeEntities(m[4]));
      continue;
    }
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    const closed = /\/\s*$/.test(m[3] ?? '');
    if (skip) {
      if (m[1] && tag === skip) skip = '';
      continue;
    }
    if (!SVG_TAGS.has(tag)) {
      if (!m[1] && !closed) skip = tag;
      continue;
    }
    if (m[1]) {
      if (stack.includes(tag)) while (stack.length) {
        const t = stack.pop()!;
        out += `</${CASED[t] ?? t}>`;
        if (t === tag) break;
      }
      continue;
    }
    if (!stack.length && tag !== 'svg') continue;
    out += `<${CASED[tag] ?? tag}`;
    const seen = new Set<string>();
    for (const a of (m[3] ?? '').matchAll(/([^\s"'=<>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const name = a[1]!.toLowerCase();
      const value = decodeEntities(a[2] ?? a[3] ?? '');
      if (!SVG_ATTRS.test(name) || seen.has(name)) continue;
      const flat = value.replace(/[\s\u0000-\u001f]/g, '').toLowerCase();
      if (/(?:javascript|data|vbscript|file|https?):/.test(flat) && name !== 'xmlns') continue;
      if ((name === 'href' || name === 'xlink:href') && !flat.startsWith('#')) continue;
      if (/url\(/.test(flat) && !/^url\(["']?#/.test(flat)) continue;
      seen.add(name);
      out += ` ${name === 'xlink:href' ? 'href' : (CASED[name] ?? name)}="${esc(value)}"`;
    }
    if (tag === 'svg' && !seen.has('xmlns')) out += ' xmlns="http://www.w3.org/2000/svg"';
    out += closed ? '/>' : '>';
    if (!closed) stack.push(tag);
  }
  while (stack.length) {
    const t = stack.pop()!;
    out += `</${CASED[t] ?? t}>`;
  }
  return out.startsWith('<svg') ? out : '';
}
