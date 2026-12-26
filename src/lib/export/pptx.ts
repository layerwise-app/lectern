import PptxGenJS from 'pptxgenjs';
import { face } from '~/engine/measure';
import type { Item, Scene, TextItem } from '~/engine/types';
import { itemsPng } from './paint';
import type { ExportPage } from './pdf';
import type { Studio } from './pictures';

/** 1920 slide units are 13.333 inches wide, so 1 inch is 144. */
const inch = (v: number) => Math.round((v / 144) * 10000) / 10000;
const hex = (c: string) => {
  const h = c.replace('#', '');
  return (h.length === 3 ? [...h].map((x) => x + x).join('') : h.slice(0, 6)).toUpperCase();
};

export async function toDataUrl(blob: Blob): Promise<string> {
  const b = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(s)}`;
}

const isBold = (id: string) => /-(?:[6-9]00)/.test(id);
const isItalic = (id: string) => id.endsWith('i');

function text(slide: PptxGenJS.Slide, i: TextItem): void {
  const lines = i.lines.filter((l) => l.runs.length);
  if (!lines.length) return;
  const runs: PptxGenJS.TextProps[] = lines.flatMap((l, n) =>
    l.runs.map((r, k) => ({
      text: r.text,
      options: {
        fontFace: face(r.face).name,
        bold: isBold(r.face),
        italic: isItalic(r.face),
        color: hex(r.color),
        ...(r.href ? { hyperlink: { url: r.href } } : {}),
        // Lines break where the slide breaks them.
        ...(k === l.runs.length - 1 && n < lines.length - 1 ? { breakLine: true } : {})
      }
    }))
  );
  const left = Math.min(...lines.map((l) => l.x));
  const right = Math.max(...lines.map((l) => l.x + l.w));
  // A hanging quotation mark shifts 1 line; that does not make it centered.
  const align = i.align;
  // Room to spare, because the reader's program may use another font.
  const spare = i.size * 0.6;
  const x = align === 'left' ? left : align === 'right' ? left - spare : left - spare / 2;
  const step = lines.length > 1 ? (lines[lines.length - 1]!.y - lines[0]!.y) / (lines.length - 1) : i.size * i.lh;
  // The first baseline sits 80% down its line in PowerPoint.
  const top = lines[0]!.y - step * 0.8;
  slide.addText(runs, { x: inch(x), y: inch(top), w: inch(right - left + spare), h: inch(step * lines.length), fontSize: Math.round((i.size / 2) * 10) / 10, lineSpacing: Math.round((step / 2) * 10) / 10, charSpacing: Math.round(((i.track * i.size) / 2) * 100) / 100, align, valign: 'top', margin: 0, wrap: false, fit: 'none' });
}

/** Editable words; charts and drawn shapes become pictures. */
export async function makePptx(pages: ExportPage[], studio: Studio, o: { title: string; tick: (n: number) => void }): Promise<ArrayBuffer> {
  const pptx = new PptxGenJS();
  const { w, h } = pages[0]!.scene;
  pptx.defineLayout({ name: 'DECK', width: inch(w), height: inch(h) });
  pptx.layout = 'DECK';
  pptx.title = o.title;
  pptx.author = 'Lectern';
  pptx.company = '';
  for (const [n, p] of pages.entries()) {
    const slide = pptx.addSlide();
    slide.background = { color: hex(p.scene.bg) };
    const chart = p.scene.items.filter((i) => (i.t === 'text' && i.role === 'chart') || ((i.t === 'rect' || i.t === 'path') && i.chart));
    const inChart = new Set<Item>(chart);
    let placed = false;
    const group = async (items: Item[], alt: string) => {
      const png = await itemsPng(items, studio);
      if (png) slide.addImage({ data: await toDataUrl(png.blob), x: inch(png.x), y: inch(png.y), w: inch(png.w), h: inch(png.h), altText: alt });
    };
    for (const i of p.scene.items) {
      if (inChart.has(i)) {
        if (!placed) await group(chart, `Chart: ${chartWords(p.scene)}`);
        placed = true;
      } else if (i.t === 'rect') slide.addShape('rect', { x: inch(i.x), y: inch(i.y), w: inch(i.w), h: inch(i.h), fill: { color: hex(i.fill) }, line: { type: 'none' } });
      else if (i.t === 'path') await group([i], '');
      else if (i.t === 'image') {
        const cut = await studio.cut(i);
        if (cut) slide.addImage({ data: await toDataUrl(new Blob([cut.bytes], { type: cut.type })), x: inch(i.x), y: inch(i.y), w: inch(i.w), h: inch(i.h), altText: i.alt });
      } else text(slide, i);
    }
    if (p.notes) slide.addNotes(p.notes);
    o.tick(n + 1);
  }
  return (await pptx.write({ outputType: 'arraybuffer', compression: true })) as ArrayBuffer;
}

const chartWords = (s: Scene) =>
  s.items
    .flatMap((i) => (i.t === 'text' && i.role === 'chart' ? [i.lines.map((l) => l.runs.map((r) => r.text).join('')).join(' ')] : []))
    .join(', ')
    .slice(0, 400);
