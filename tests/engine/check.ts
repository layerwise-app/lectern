import { describe, expect, it } from 'vitest';
import { contrast } from '~/engine/color';
import { layoutSlide, FORMATS } from '~/engine/layout';
import { parseDeck } from '~/engine/parse';
import type { FormatId, Pictures, Scene, TextItem } from '~/engine/types';
import infos from '~/samples/pictures.json';
import { contents } from './contents';

const pics = infos as unknown as Pictures;
const letters = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Everything wrong with a page: cut off, overlapping, too small, too faint. */
export function faults(s: Scene): string[] {
  const out: string[] = [];
  const texts = s.items.filter((i): i is TextItem => i.t === 'text');
  const boxes = texts.map((t) => {
    const lines = t.lines.filter((l) => l.runs.length);
    const x0 = Math.min(...lines.map((l) => l.x));
    const x1 = Math.max(...lines.map((l) => l.x + l.w));
    const y0 = Math.min(...lines.map((l) => l.y)) - t.size * 0.66;
    const y1 = Math.max(...lines.map((l) => l.y)) + t.size * 0.05;
    return { t, x0, x1, y0, y1, text: lines.map((l) => l.runs.map((r) => r.text).join('')).join(' ') };
  });
  for (const b of boxes) {
    const name = `"${b.text.slice(0, 40)}" (${b.t.role} ${b.t.size}px)`;
    if (b.t.size < 24) out.push(`${name} is smaller than 24 px`);
    if (b.x0 < 4 || b.x1 > s.w - 4 || b.y0 < 4 || b.y1 + (/[gjpqyQ,;()ç]/.test(b.text) ? b.t.size * 0.2 : 0) > s.h - 2) out.push(`${name} leaves the slide: ${[b.x0, b.x1, b.y0, b.y1].map(Math.round).join(' ')} of ${s.w} x ${s.h}`);
    for (const l of b.t.lines) for (const r of l.runs) if (contrast(r.color, b.t.on) < 4.5) out.push(`${name} has contrast ${contrast(r.color, b.t.on).toFixed(2)}`);
  }
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      const dx = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const dy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (dx > 2 && dy > 2) out.push(`"${a.text.slice(0, 30)}" (${a.t.role}) overlaps "${b.text.slice(0, 30)}" (${b.t.role}) by ${Math.round(dx)} x ${Math.round(dy)}`);
    }
  for (const i of s.items) if (i.t === 'image' && (i.x + i.w > s.w + 1 || i.y + i.h > s.h + 1 || i.x < -1 || i.y < -1)) out.push(`picture leaves the slide`);
  return out;
}

export function checkTheme(theme: string) {
  describe(theme, () => {
    for (const format of Object.keys(FORMATS) as FormatId[])
      it(`sets ${Object.keys(contents).length} contents in ${format} with every setting`, () => {
        const bad: string[] = [];
        for (const [name, src] of Object.entries(contents)) {
          const text = `---\ntitle: Test deck\ntheme: ${theme}\nformat: ${format}\n---\n\n${src}\n`;
          const deck = parseDeck(text);
          for (const slide of deck.slides) {
            const r = layoutSlide(text, slide, deck.meta, 60, pics, true);
            const scenes = r.over ? r.scenes : r.options;
            for (const s of scenes) for (const f of faults(s)) bad.push(`${name} / ${s.setting}: ${f}`);
            // Every word is on the page, or on the pages the slide runs on to.
            const shown = letters((r.over ? r.scenes : [r.scenes[0]!]).flatMap((s) => s.items).flatMap((i) => (i.t === 'text' ? i.lines.flatMap((l) => l.runs.map((x) => x.text)) : [])).join(' '));
            // The heading over a chart's labels is the only thing a chart leaves out.
            const labels = slide.blocks.flatMap((b) => (b.t === 'table' && b.chart ? (b.chart === 'line' ? [...b.head, ...b.rows.flat()].flat() : b.head[0]!).map((h) => letters(h.text)) : []));
            const want = slide.blocks.length || slide.title ? src.replace(/!\[[^\]]*\]\([^)]*?("[^"]*")?\)(\{[^}]*\})?/g, '$1').replace(/^\[[^\]]*\]$/gm, '').replace(/\]\([^)]*\)/g, ']').replace(/^```.*$/gm, '').replace(/^\s*\d+\. /gm, '') : '';
            for (const w of want.split(/[\s|/—]+/)) if (letters(w).length > 1 && !labels.includes(letters(w)) && !shown.includes(letters(w))) bad.push(`${name}: lost "${w}"`);
            if (!r.over && !/photo alone|\d{3} words|24 points|26 rows|50 lines/.test(name) && r.options.length < 4) bad.push(`${name}: only ${r.options.length} settings (${r.options.map((o) => o.setting).join(', ')})`);
          }
        }
        expect([...new Set(bad)].join('\n')).toBe('');
      });
  });
}
