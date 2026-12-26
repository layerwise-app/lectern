import { zipSync } from 'fflate';
import { layoutDeck } from '~/engine/layout';
import { parseDeck } from '~/engine/parse';
import { themeById } from '~/engine/themes';
import type { Pictures } from '~/engine/types';
import { slideName } from '~/lib/clock';
import { makeHtml } from '~/lib/export/html';
import { facesIn, scenePng } from '~/lib/export/paint';
import { type ExportPage, makePdf } from '~/lib/export/pdf';
import { type Sources, studio } from '~/lib/export/pictures';
import { makePptx } from '~/lib/export/pptx';
import { fileName } from '~/lib/markdown';

export type ExportKind = 'pdf' | 'pdf-notes' | 'pptx' | 'png' | 'html';
export type ExportJob = { kind: ExportKind; text: string; infos: Pictures; sources: Sources; only?: number };
export type ExportNews = { done: number; total: number } | { file: Blob; name: string } | { error: string };

const say = (n: ExportNews) => self.postMessage(n);
const get = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error('A font could not be loaded. Check your connection.');
  return r.arrayBuffer();
};

self.onmessage = async (e: MessageEvent<ExportJob>) => {
  const { kind, text, infos, sources, only } = e.data;
  try {
    const deck = parseDeck(text);
    const n = deck.slides.length;
    const pages: ExportPage[] = layoutDeck(text, infos, deck)
      .filter((p) => only === undefined || p.slide === only)
      .map((p) => ({ scene: p.scene, notes: p.part === 0 ? deck.slides[p.slide]!.notes : '', label: `Slide ${p.slide + 1} of ${n}: ${slideName(deck.slides[p.slide])}` }));
    const total = pages.length;
    say({ done: 0, total });
    const shop = studio(sources, infos);
    const faces = facesIn(pages.map((p) => p.scene));
    // Canvas text needs the fonts in this worker.
    if (kind !== 'html')
      await Promise.all(
        [...faces, 'instrument-400'].map(async (id) => {
          const f = new FontFace(id, `url(/fonts/${id}.woff2)`);
          (self as unknown as { fonts: FontFaceSet }).fonts.add(await f.load());
        })
      );
    const tick = (done: number) => say({ done, total });
    const base = fileName(deck.meta.title);
    if (kind === 'pdf' || kind === 'pdf-notes') {
      const bytes = await makePdf(pages, shop, { title: deck.meta.title, notes: kind === 'pdf-notes', fonts: (id) => get(`/fonts/${id}.ttf`), tick });
      say({ file: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), name: `${base}${kind === 'pdf-notes' ? '-notes' : ''}.pdf` });
    } else if (kind === 'pptx') say({ file: new Blob([await makePptx(pages, shop, { title: deck.meta.title, tick })], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), name: `${base}.pptx` });
    else if (kind === 'html') say({ file: new Blob([await makeHtml(pages, shop, { title: deck.meta.title, motion: themeById(deck.meta.theme).motion, faces, font: (id) => get(`/fonts/${id}.woff2`), tick })], { type: 'text/html' }), name: `${base}.html` });
    else {
      const files: Record<string, Uint8Array> = {};
      let last: Blob | null = null;
      for (const [i, p] of pages.entries()) {
        last = await scenePng(p.scene, shop);
        files[`${base}-${String((only ?? i) + 1).padStart(2, '0')}.png`] = new Uint8Array(await last.arrayBuffer());
        tick(i + 1);
      }
      if (total === 1 && last) say({ file: last, name: Object.keys(files)[0]! });
      else say({ file: new Blob([zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), name: `${base}-png.zip` });
    }
  } catch (error) {
    say({ error: error instanceof Error ? error.message : String(error) });
  }
};
