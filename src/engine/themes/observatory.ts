import { mix } from '../color';
import type { Theme } from '../types';

/** An instrument log: narrow mono on graph paper at night. */
export const observatory: Theme = {
  id: 'observatory',
  name: 'Observatory',
  note: 'Night readings on graph paper. For measurements, code, and method.',
  fonts: {
    display: 'martian-600',
    text: 'martian-300',
    bold: 'martian-600',
    italic: 'martian-300',
    label: 'martian-300',
    code: 'martian-300'
  },
  colors: { paper: '#0c1424', ink: '#dfe8f5', accent: '#f2b84b' },
  ground: ({ paper, ink, accent, reverse }) =>
    reverse
      ? { bg: ink, ink: paper, accent: mix(accent, paper, 0.45), panel: mix(ink, paper, 0.12) }
      : { bg: paper, ink, accent, panel: mix(paper, ink, 0.09) },
  grid: { mx: 120, top: 130, bottom: 110, cols: 16, gap: 24 },
  title: { align: 'left', max: 124, head: 54, lh: 1.12, track: -0.03, caps: false, justify: false },
  body: { max: 34, lh: 1.5, align: 'left' },
  label: { track: 0.02, caps: true, size: 24 },
  rule: { thin: 2, thick: 4 },
  list: 'square',
  picture: { kind: 'scan', edge: 'ticks' },
  chart: 'instrument',
  motion: { kind: 'scan', ms: 560, ease: 'linear', glide: 520 },
  prefer: { top: 1.2, rail: 0.9, split: -0.2, quiet: 1, poster: 0.6, plate: 0.8, right: 0.9, left: 0.4, foot: 0.3 }
};
