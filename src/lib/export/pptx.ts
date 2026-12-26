import PptxGenJS from 'pptxgenjs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { Item, Scene, TextItem } from '~/engine/types';
import { itemsPng } from './paint';
import type { ExportPage } from './pdf';
import type { Studio } from './pictures';
import { fitStandin, standin, standinWidth, standinKinds } from './standins';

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

const linesOf = (i: TextItem) => i.lines.filter((l) => l.runs.length);
/** Texts that look alike on a slide stay alike, so they are fitted together. */
const alike = (i: TextItem) => `${i.role}|${i.size}|${i.lines[0]?.runs[0]?.face}`;

type Edges = { x0: number; x1: number; y0: number; y1: number };
const edges = (i: Item): Edges => {
  if (i.t !== 'text') return { x0: i.x, x1: i.x + i.w, y0: i.y, y1: i.y + i.h };
  const lines = linesOf(i);
  return { x0: Math.min(...lines.map((l) => l.x)), x1: Math.max(...lines.map((l) => l.x + l.w)), y0: Math.min(...lines.map((l) => l.y)) - i.size * 0.75, y1: Math.max(...lines.map((l) => l.y)) + i.size * 0.22 };
};

/** Free paper to the right of a text, up to what stands next to it or the panel it is on. */
export function roomFor(i: TextItem, items: Item[], width: number): number {
  const me = edges(i);
  const own = (me.x1 - me.x0) * 1.02 + 6;
  if (i.align !== 'left') return own;
  const gap = Math.max(36, i.size * 0.14);
  let limit = width - Math.min(me.x0, 72);
  for (const o of items) {
    if (o === i || (o.t === 'text' && !linesOf(o).length)) continue;
    const b = edges(o);
    if (b.y1 <= me.y0 || b.y0 >= me.y1) continue;
    if (b.x0 >= me.x1 - 2) limit = Math.min(limit, b.x0 - gap);
    else if (o.t !== 'text' && b.x0 <= me.x0 && b.x1 >= me.x1 && b.y1 - b.y0 > 40) limit = Math.min(limit, b.x1 - Math.max(28, me.x0 - b.x0) * 0.6);
  }
  return Math.max(me.x1 - me.x0 + 1, limit - me.x0);
}

export function fitTexts(items: Item[], width: number): Map<string, number> {
  const fits = new Map<string, number>();
  for (const i of items) {
    if (i.t !== 'text' || i.role === 'chart' || !linesOf(i).length) continue;
    const lines = linesOf(i);
    const f = fitStandin(lines, i.size, i.track, roomFor(i, items, width));
    const old = fits.get(alike(i));
    fits.set(alike(i), old ? Math.min(old, f) : f);
  }
  return fits;
}

function text(slide: PptxGenJS.Slide, i: TextItem, fits: Map<string, number>): void {
  const lines = linesOf(i);
  if (!lines.length) return;
  const runs: PptxGenJS.TextProps[] = lines.flatMap((l, n) =>
    l.runs.map((r, k) => ({
      text: r.text,
      options: {
        fontFace: standin(r.face).font,
        bold: standin(r.face).bold,
        italic: standin(r.face).italic,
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
  // Room to spare for programs that measure a little differently.
  const spare = i.size * 0.6;
  const x = align === 'left' ? left : align === 'right' ? left - spare : left - spare / 2;
  const step = lines.length > 1 ? (lines[lines.length - 1]!.y - lines[0]!.y) / (lines.length - 1) : i.size * i.lh;
  // Impact stands taller than League Gothic, so headings on 2 lines need a little air.
  const most = i.role === 'title' && standin(lines[0]!.runs[0]!.face).font === 'Impact' ? step * 0.88 : Infinity;
  const size = Math.min(fits.get(alike(i)) ?? i.size, most);
  // The first baseline sits 80% down its line in PowerPoint.
  const top = lines[0]!.y - step * 0.8;
  slide.addText(runs, { x: inch(x), y: inch(top), w: inch(Math.max(right - left, ...lines.map((l) => standinWidth(l, Math.max(0, i.track)) * size)) + spare), h: inch(step * lines.length), fontSize: Math.round((size / 2) * 10) / 10, lineSpacing: Math.round((step / 2) * 10) / 10, charSpacing: Math.round(((i.track * size) / 2) * 100) / 100, align, valign: 'top', margin: 0, wrap: false, fit: 'none' });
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
    const fits = fitTexts(p.scene.items, w);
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
      } else text(slide, i, fits);
    }
    if (p.notes) slide.addNotes(p.notes);
    o.tick(n + 1);
  }
  return describeFonts((await pptx.write({ outputType: 'arraybuffer', compression: true })) as ArrayBuffer);
}

/** Says what kind of letter each font is, so a program without it picks a close one. */
function describeFonts(file: ArrayBuffer): ArrayBuffer {
  const zip = unzipSync(new Uint8Array(file));
  const tags = (xml: string) => standinKinds.reduce((x, k) => x.replaceAll(new RegExp(`<a:(latin|ea|cs) typeface="${k.font}"[^>]*/>`, 'g'), `<a:$1 typeface="${k.font}" panose="${k.panose}" pitchFamily="${k.pitchFamily}" charset="0"/>`), xml);
  for (const [name, bytes] of Object.entries(zip)) if (/^ppt\/slides\/slide\d+\.xml$/.test(name)) zip[name] = strToU8(tags(strFromU8(bytes)));
  return zipSync(zip).buffer as ArrayBuffer;
}

const chartWords = (s: Scene) =>
  s.items
    .flatMap((i) => (i.t === 'text' && i.role === 'chart' ? [i.lines.map((l) => l.runs.map((r) => r.text).join('')).join(' ')] : []))
    .join(', ')
    .slice(0, 400);
