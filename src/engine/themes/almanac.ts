import { mix } from '../color';
import type { Theme } from '../types';

/** A small-press book: centered, framed, Garamond, engraved figures. */
export const almanac: Theme = {
  id: 'almanac',
  name: 'Almanac',
  note: 'A small-press book. For stories, lessons, and slow reading.',
  fonts: {
    display: 'garamond-500d',
    text: 'garamond-400',
    bold: 'garamond-600',
    italic: 'garamond-400i',
    label: 'garamond-600',
    code: 'dmmono-400'
  },
  colors: { paper: '#f3ead9', ink: '#2b1d16', accent: '#8c2f1c' },
  ground: ({ paper, ink, accent, reverse }) =>
    reverse
      ? { bg: mix(ink, accent, 0.18), ink: paper, accent: mix(accent, paper, 0.55), panel: mix(ink, accent, 0.4) }
      : { bg: paper, ink, accent, panel: mix(paper, ink, 0.08) },
  grid: { mx: 190, top: 150, bottom: 150, cols: 8, gap: 56 },
  title: { align: 'center', max: 172, head: 88, lh: 1.02, track: -0.012, caps: false, justify: false },
  body: { max: 48, lh: 1.32, align: 'center' },
  label: { track: 0.14, caps: true, size: 26 },
  rule: { thin: 2, thick: 5 },
  list: 'roman',
  picture: { kind: 'duotone', edge: 'plate' },
  chart: 'engraved',
  motion: { kind: 'dissolve', ms: 760, ease: 'cubic-bezier(.33,0,.3,1)', glide: 820 },
  prefer: { top: 1.3, center: 1.4, plate: 1.6, rail: 0.1, split: -0.4, left: 0.3, right: 0.5, poster: 0.4, bleed: -0.6 }
};
