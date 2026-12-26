import { mix } from '../color';
import type { Theme } from '../types';

const SHEETS = ['#bfe3cd', '#f8dc7e', '#bcd8f4', '#f7c3ad'];

/** Scissors and colored paper: angled shapes, a new sheet for every slide. */
export const cutout: Theme = {
  id: 'cutout',
  name: 'Cutout',
  note: 'Scissors and colored paper. For classrooms and first meetings.',
  fonts: {
    display: 'bricolage-800',
    text: 'bricolage-400',
    bold: 'bricolage-600',
    italic: 'bricolage-400',
    label: 'bricolage-600',
    code: 'dmmono-500'
  },
  colors: { paper: '#bfe3cd', ink: '#1d1a44', accent: '#d8336b' },
  ground: ({ paper, ink, accent, index, reverse, custom }) => {
    const sheet = custom ? mix(paper, '#ffffff', (index % 4) * 0.16) : SHEETS[index % 4]!;
    return reverse
      ? { bg: ink, ink: sheet, accent: mix(accent, sheet, 0.35), panel: mix(ink, sheet, 0.2) }
      : { bg: sheet, ink, accent, panel: mix(sheet, '#ffffff', 0.62) };
  },
  grid: { mx: 110, top: 110, bottom: 104, cols: 12, gap: 44 },
  title: { align: 'left', max: 210, head: 100, lh: 0.94, track: -0.02, caps: false, justify: false },
  body: { max: 44, lh: 1.32, align: 'left' },
  label: { track: 0, caps: false, size: 28 },
  rule: { thin: 5, thick: 10 },
  list: 'number',
  picture: { kind: 'color', edge: 'cut' },
  chart: 'units',
  motion: { kind: 'pieces', ms: 620, ease: 'cubic-bezier(.3,1.35,.5,1)', glide: 640 },
  prefer: { top: 0.9, split: 1.2, right: 1.2, left: 1, poster: 0.9, reverse: 0.4, rail: 0.5, bleed: -0.8, plate: 0.4 }
};
