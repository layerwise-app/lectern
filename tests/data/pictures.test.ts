import { describe, expect, it } from 'vitest';
import { layoutDeck } from '~/engine/layout';
import { themes } from '~/engine/themes';
import { exposure, expose } from '~/engine/tone';
import type { Item, Pictures, TextItem } from '~/engine/types';
import { fitTexts, roomFor } from '~/lib/export/pptx';
import { standin, standinWidth } from '~/lib/export/standins';
import library from '~/samples/harbor-library.md?raw';
import infos from '~/samples/pictures.json';
import trains from '~/samples/slower-trains.md?raw';

const pics = infos as unknown as Pictures;

describe('Exposure', () => {
  it('puts the middle of every sample photo where 2 inks can show it', () => {
    for (const [name, p] of Object.entries(pics)) {
      if (!p) continue;
      if (p.drawing) continue;
      const e = exposure(p.lum);
      const tones = Array.from({ length: 256 }, (_, i) => Number(p.lum.slice(i * 2, i * 2 + 2)) / 99).map((l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)).sort((a, b) => a - b);
      const middle = expose(tones[128]!, e);
      expect(middle, name).toBeGreaterThan(0.3);
      expect(middle, name).toBeLessThan(0.7);
    }
  });
});

describe('PowerPoint fonts', () => {
  it('keep their kind', () => {
    for (const th of themes) expect([th.id, standin(th.fonts.display).kind, standin(th.fonts.text).kind]).toEqual([th.id, ...({ timetable: ['sans', 'sans'], almanac: ['serif', 'serif'], observatory: ['mono', 'mono'], broadside: ['sans', 'serif'], atelier: ['serif', 'sans'], cutout: ['sans', 'sans'] } as Record<string, string[]>)[th.id]!]);
  });

  it('fit the measure they were set in, at a size a room can read', () => {
    for (const th of themes)
      for (const deck of [trains, library]) {
        const text = deck.replace(/^theme: .*$/m, `theme: ${th.id}`);
        for (const { scene, slide } of layoutDeck(text, pics)) {
          const fits = fitTexts(scene.items, scene.w);
          for (const i of scene.items.filter((x: Item): x is TextItem => x.t === 'text' && x.role !== 'chart')) {
            const lines = i.lines.filter((l) => l.runs.length);
            if (!lines.length) continue;
            const f = fits.get(`${i.role}|${i.size}|${i.lines[0]?.runs[0]?.face}`)!;
            const now = Math.max(...lines.map((l) => standinWidth(l, Math.max(0, i.track)))) * f;
            expect(now, `${th.id} ${slide + 1} ${lines[0]!.runs[0]!.text}`).toBeLessThanOrEqual(roomFor(i, scene.items, scene.w) + 1);
            expect(f / i.size, `${th.id} ${slide + 1} ${i.role}`).toBeGreaterThan(0.6);
          }
        }
      }
  });
});
