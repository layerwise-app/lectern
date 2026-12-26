import { describe, expect, it } from 'vitest';
import { FORMATS, layoutSlide } from '~/engine/layout';
import { parseDeck } from '~/engine/parse';
import { themes } from '~/engine/themes';
import type { FormatId, Scene } from '~/engine/types';
import { faults } from './check';

const covers = [
  'Report to the Friends of the Library\n\n# Harbor Street Library: year 1\n\nApril 2025 to March 2026',
  '# Knots worth knowing\n\n4 knots, 1 piece of rope, 25 minutes',
  '# Moving the seed bank',
  'Garden club\n\n# Peas\n\nMarta Ruiz\n\nApril 6, 2026',
  '# What 14 stations taught us about patience on the Wren Valley line\n\nInes Calloway',
  '# Internationalization',
  'A kicker that takes its time\n\n# Donaudampfschifffahrtsgesellschaft, briefly\n\nA first line that also takes its time to say very little to the room tonight\n\nAnd a second'
];
const titleSize = (s: Scene) => Math.max(...s.items.map((i) => (i.t === 'text' && i.role === 'title' ? i.size : 0)));

describe('Title pages', () => {
  for (const th of themes)
    it(`${th.name} sets short titles larger than any heading after them`, () => {
      for (const format of Object.keys(FORMATS) as FormatId[])
        for (const src of covers) {
          const text = `---\ntitle: Test\ntheme: ${th.id}\nformat: ${format}\n---\n\n${src}\n\n---\n\n# What people asked for\n\n- More seats\n- Longer hours\n- A quiet room\n`;
          const d = parseDeck(text);
          const [first, next] = d.slides.map((s) => layoutSlide(text, s, d.meta, 2, {}).scenes[0]!);
          expect(first!.setting, src).toBe('cover');
          expect(faults(first!), `${format} ${src}`).toEqual([]);
          if (!/Donau|Internat|14 stations/.test(src)) expect(titleSize(first!)).toBeGreaterThan(titleSize(next!) * 1.2);
        }
    });
});
