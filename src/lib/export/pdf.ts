import fontkit from '@pdf-lib/fontkit';
import { asPDFNumber, beginText, endText, PDFArray, PDFDocument, type PDFFont, PDFHexString, PDFName, PDFOperator, PDFOperatorNames, type PDFPage, PDFString, rgb, setCharacterSpacing, setFillingRgbColor, setFontAndSize, setTextMatrix } from 'pdf-lib';
import { parseHex } from '~/engine/color';
import { covers, face, widthEm } from '~/engine/measure';
import type { Scene, TextItem } from '~/engine/types';
import { paintText } from './paint';
import type { Studio } from './pictures';

export type ExportPage = { scene: Scene; notes: string; label: string };
type Tick = (done: number) => void;

const color = (hex: string) => {
  const [r, g, b] = parseHex(hex);
  return rgb(r / 255, g / 255, b / 255);
};

/** Slides as pages with real text, set with the same fonts and kerning. */
export async function makePdf(pages: ExportPage[], studio: Studio, o: { title: string; notes: boolean; fonts: (id: string) => Promise<ArrayBuffer>; tick: Tick }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(o.title, { showInWindowTitleBar: true });
  pdf.setProducer('Lectern');
  pdf.setCreator('Lectern');
  pdf.setLanguage('en-US');
  const fonts = new Map<string, PDFFont>();
  const font = async (id: string) => {
    let f = fonts.get(id);
    if (!f) {
      f = await pdf.embedFont(await o.fonts(id), { subset: false, customName: `Lectern-${id}` });
      fonts.set(id, f);
    }
    return f;
  };

  /** 1 run, with the pair kerning the slide has. */
  const show = async (page: PDFPage, text: string, id: string, x: number, y: number, size: number, track: number, hex: string) => {
    const f = await font(id);
    const kern = face(id).kern;
    const arr = PDFArray.withContext(pdf.context);
    let prev = '';
    let part = '';
    const flush = () => {
      // Each character is encoded alone, so no ligature changes the measure.
      if (part) arr.push(hexOf(part));
      part = '';
    };
    const hexOf = (s: string) => {
      let hex = '';
      for (const c of s) hex += f.encodeText(c).asString();
      return PDFHexString.of(hex);
    };
    for (const c of text) {
      const k = prev ? (kern.get(prev + c) ?? 0) : 0;
      if (k) {
        flush();
        arr.push(asPDFNumber(-k));
      }
      part += c;
      prev = c;
    }
    flush();
    const [r, g, b] = parseHex(hex);
    const name = page.node.newFontDictionary(f.name, f.ref);
    page.pushOperators(beginText(), setFillingRgbColor(r / 255, g / 255, b / 255), setFontAndSize(name, size), setCharacterSpacing(track), setTextMatrix(1, 0, 0, 1, x, y), PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [arr]), endText());
  };

  /** Letters no embedded font has are drawn by the browser instead. */
  const drawn = async (page: PDFPage, item: TextItem, k: number, ox: number, oy: number) => {
    const z = 3;
    const w = Math.ceil(item.w + item.size * 2);
    const h = Math.ceil(item.h + item.size);
    const canvas = new OffscreenCanvas(w * z, h * z);
    const g = canvas.getContext('2d')!;
    g.scale(z, z);
    g.translate(-item.x + item.size, -item.y + item.size / 2);
    paintText(g, item);
    const png = await pdf.embedPng(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
    page.drawImage(png, { x: ox + (item.x - item.size) * k, y: oy - (item.y - item.size / 2 + h) * k, width: w * k, height: h * k });
  };

  /** Draws a scene with its top left corner at (ox, oy). */
  const draw = async (page: PDFPage, scene: Scene, k: number, ox: number, oy: number) => {
    page.drawRectangle({ x: ox, y: oy - scene.h * k, width: scene.w * k, height: scene.h * k, color: color(scene.bg) });
    for (const i of scene.items) {
      if (i.t === 'rect') page.drawRectangle({ x: ox + i.x * k, y: oy - (i.y + i.h) * k, width: i.w * k, height: i.h * k, color: color(i.fill) });
      else if (i.t === 'path')
        page.drawSvgPath(i.d, {
          x: ox + i.x * k,
          y: oy - i.y * k,
          scale: k,
          ...(i.fill ? { color: color(i.fill) } : {}),
          ...(i.stroke && i.sw ? { borderColor: color(i.stroke), borderWidth: i.sw, ...(i.dash ? { borderDashArray: i.dash.split(/[ ,]+/).map(Number) } : {}) } : {})
        });
      else if (i.t === 'image') {
        const cut = await studio.cut(i);
        if (!cut) continue;
        const img = cut.type === 'image/png' ? await pdf.embedPng(cut.bytes) : await pdf.embedJpg(cut.bytes);
        page.drawImage(img, { x: ox + i.x * k, y: oy - (i.y + i.h) * k, width: i.w * k, height: i.h * k });
      } else {
        if (!i.lines.every((l) => l.runs.every((r) => covers(r.face, r.text)))) {
          await drawn(page, i, k, ox, oy);
          continue;
        }
        for (const l of i.lines)
          for (const r of l.runs) {
            const x = ox + (l.x + r.x) * k;
            const y = oy - l.y * k;
            await show(page, r.text, r.face, x, y, i.size * k, i.track * i.size * k, r.color);
            if (!r.href) continue;
            const w = (widthEm(r.text, r.face) + i.track * r.text.length) * i.size * k;
            page.drawRectangle({ x, y: y - i.size * 0.17 * k, width: w, height: Math.max(0.5, i.size * 0.05 * k), color: color(r.color) });
            const link = pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, y - i.size * 0.2 * k, x + w, y + i.size * 0.8 * k], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(r.href) } });
            page.node.addAnnot(pdf.context.register(link));
          }
      }
    }
  };

  const F = 'instrument-400';
  for (const [n, p] of pages.entries()) {
    const { scene } = p;
    if (!o.notes) {
      const k = 0.5;
      const page = pdf.addPage([scene.w * k, scene.h * k]);
      await draw(page, scene, k, 0, scene.h * k);
    } else {
      const W = 612;
      const H = 792;
      const M = 54;
      let page = pdf.addPage([W, H]);
      const k = Math.min((W - M * 2) / scene.w, (scene.h > scene.w ? 380 : 330) / scene.h);
      const ox = M;
      let y = H - M;
      await draw(page, scene, k, ox, y);
      page.drawRectangle({ x: ox, y: y - scene.h * k, width: scene.w * k, height: scene.h * k, borderColor: rgb(0.75, 0.75, 0.73), borderWidth: 0.5 });
      y -= scene.h * k + 26;
      await show(page, p.label, 'dmmono-400', M, y, 8, 0, '#5f5f5a');
      y -= 22;
      const size = 12;
      for (const para of p.notes.split('\n')) {
        for (const line of wrap(para, F, (W - M * 2) / size)) {
          if (y < M) {
            page = pdf.addPage([W, H]);
            y = H - M - 12;
          }
          if (line && covers(F, line)) await show(page, line, F, M, y, size, 0, '#161615');
          else if (line) await drawn(page, { t: 'text', role: 'text', x: 0, y: 0, w: W - M * 2, h: size * 1.3, size, lh: 1.3, track: 0, align: 'left', on: '#ffffff', lines: [{ x: 0, y: size, w: 0, runs: [{ text: line, face: F, color: '#161615', x: 0, from: -1 }] }] }, 1, M, y + size);
          y -= size * 1.45;
        }
        y -= 5;
      }
    }
    o.tick(n + 1);
  }
  pdf.catalog.set(PDFName.of('PageLayout'), PDFName.of('SinglePage'));
  return pdf.save();
}

export function wrap(text: string, id: string, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${w}` : w;
    if (line && widthEm(next, id) > max) {
      out.push(line);
      line = w;
    } else line = next;
  }
  out.push(line);
  return out;
}
