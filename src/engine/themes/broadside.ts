import type { Theme } from '../types';

/** Wood type on colored stock: every headline line fills the measure. */
export const broadside: Theme = {
  id: 'broadside',
  name: 'Broadside',
  note: 'Wood type on colored stock. For few words, said loudly.',
  fonts: {
    display: 'gothic-400',
    text: 'zilla-500',
    bold: 'zilla-700',
    italic: 'zilla-500i',
    label: 'zilla-700',
    code: 'dmmono-500'
  },
  colors: { paper: '#ffc6d3', ink: '#0d4a38', accent: '#0d4a38' },
  ground: ({ paper, ink, accent, index, reverse, custom }) => {
    // Every third sheet is printed the other way round.
    const flip = reverse !== (index % 3 === 2);
    const plate = custom ? accent : ink;
    return flip ? { bg: plate, ink: paper, accent: paper, panel: paper } : { bg: paper, ink, accent: plate, panel: plate };
  },
  grid: { mx: 72, top: 72, bottom: 72, cols: 6, gap: 40 },
  title: { align: 'left', max: 520, head: 190, lh: 0.88, track: 0, caps: true, justify: true },
  body: { max: 50, lh: 1.24, align: 'left' },
  label: { track: 0, caps: false, size: 30 },
  rule: { thin: 6, thick: 22 },
  list: 'none',
  picture: { kind: 'halftone', edge: 'block' },
  chart: 'block',
  motion: { kind: 'roll', ms: 480, ease: 'cubic-bezier(.2,.9,.25,1)', glide: 440 },
  prefer: { top: 1, split: 1, poster: 1.6, foot: 0.8, left: 1, strip: 1, right: 0.6, rail: -0.4, bleed: -0.2, quiet: -2 }
};
