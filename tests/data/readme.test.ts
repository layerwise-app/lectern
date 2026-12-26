import { expect, it } from 'vitest';
import { parseDeck } from '~/engine/parse';

/** The slide types that the README's table promises. */
const kinds = (text: string) => parseDeck(text).slides[0]!.blocks.map((b) => b.t);

it('reads every addition the README lists', () => {
  expect(parseDeck('# A\n\n---\n\n# B').slides).toHaveLength(2);
  expect(parseDeck('# A\n\nNotes\nonly for me').slides[0]!.notes).toContain('only for me');
  expect(kinds('42% of riders')).toEqual(['figures']);
  expect(parseDeck('420 lb: Tomatoes').slides[0]!.blocks[0]).toMatchObject({ t: 'figures', items: [{ value: [{ text: '420 lb' }], label: [{ text: 'Tomatoes' }] }] });
  expect(kinds('- 1911: Doors open\n- 1954: New roof')).toEqual(['timeline']);
  expect(parseDeck('1. Step\n2. Step again').slides[0]!.blocks[0]).toMatchObject({ t: 'list', ordered: true });
  const table = '| Year | Riders |\n| --- | --- |\n| 2024 | 12 |\n| 2025 | 18 |';
  for (const kind of ['bar', 'line', 'share', 'dots']) expect(parseDeck(`[chart: ${kind}]\n${table}`).slides[0]!.blocks[0]).toMatchObject({ t: 'table', chart: kind });
  expect(parseDeck(`[table]\n${table}`).slides[0]!.blocks[0]).toMatchObject({ t: 'table', chart: null });
  expect(kinds('### Left\nOne\n\n### Right\nTwo')).toEqual(['compare']);
  expect(parseDeck('> words\n\n— name').slides[0]!.blocks).toHaveLength(1);
  expect(parseDeck('```js {2,4-5}\na\nb\nc\nd\ne\n```').slides[0]!.blocks[0]).toMatchObject({ t: 'code', marks: [2, 4, 5] });
  expect(parseDeck('![alt](pic:name "caption"){focus 40% 60%}').slides[0]!.blocks[0]).toMatchObject({ t: 'picture', ref: 'name', alt: 'alt', fx: 0.4, fy: 0.6 });
  const pinned = parseDeck('[layout: rail columns]\n[time: 1:30]\n# A\n\n- b').slides[0]!;
  expect(pinned).toMatchObject({ pin: 'rail columns', seconds: 90 });
});
