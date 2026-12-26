import { mix } from '../color';
import type { Theme } from '../types';

/** A fashion quarterly: hairlines, a huge modern serif, and white space. */
export const atelier: Theme = {
  id: 'atelier',
  name: 'Atelier',
  note: 'A fashion quarterly. For pictures, portfolios, and a few fine words.',
  fonts: {
    display: 'bodoni-400',
    text: 'jost-400',
    bold: 'jost-600',
    italic: 'jost-400i',
    label: 'jost-400',
    code: 'dmmono-400'
  },
  colors: { paper: '#fbfbf9', ink: '#0b0b0d', accent: '#1c33d6' },
  ground: ({ paper, ink, accent, reverse }) =>
    reverse
      ? { bg: ink, ink: paper, accent: mix(accent, paper, 0.5), panel: mix(ink, paper, 0.14) }
      : { bg: paper, ink, accent, panel: mix(paper, ink, 0.06) },
  grid: { mx: 110, top: 104, bottom: 100, cols: 12, gap: 40 },
  title: { align: 'left', max: 232, head: 118, lh: 0.98, track: -0.03, caps: false, justify: false },
  body: { max: 36, lh: 1.42, align: 'left' },
  label: { track: 0.02, caps: false, size: 26 },
  rule: { thin: 1.5, thick: 1.5 },
  list: 'none',
  picture: { kind: 'mono', edge: 'flush' },
  chart: 'hairline',
  motion: { kind: 'curtain', ms: 820, ease: 'cubic-bezier(.77,0,.18,1)', glide: 780 },
  prefer: { foot: 1.7, low: 1.4, bleed: 1.3, left: 0.8, right: 0.6, rail: 0.4, top: 0.1, split: -0.3, poster: 0.6 }
};
