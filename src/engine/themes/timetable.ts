import { mix } from '../color';
import type { Theme } from '../types';

/** Station signage: a strict 12-column grid, heavy bars, tight grotesque. */
export const timetable: Theme = {
  id: 'timetable',
  name: 'Timetable',
  note: 'Station signs and departure boards. For arguments with facts in them.',
  fonts: {
    display: 'archivo-700',
    text: 'archivo-400',
    bold: 'archivo-600',
    italic: 'archivo-400i',
    label: 'archivo-600',
    code: 'dmmono-400'
  },
  colors: { paper: '#f4f4f0', ink: '#121212', accent: '#ffc800' },
  ground: ({ paper, ink, accent, reverse }) =>
    reverse
      ? { bg: accent, ink, accent: ink, panel: mix(accent, ink, 0.12) }
      : { bg: paper, ink, accent, panel: accent },
  grid: { mx: 80, top: 150, bottom: 84, cols: 12, gap: 32 },
  title: { align: 'left', max: 208, head: 84, lh: 0.97, track: -0.032, caps: false, justify: false },
  body: { max: 44, lh: 1.3, align: 'left' },
  label: { track: 0, caps: false, size: 26 },
  rule: { thin: 3, thick: 14 },
  list: 'bar',
  picture: { kind: 'color', edge: 'flush' },
  chart: 'solid',
  motion: { kind: 'push', ms: 420, ease: 'cubic-bezier(.65,0,.2,1)', glide: 480 },
  prefer: { rail: 1.3, top: 0.5, split: 0.6, left: 0.6, right: 1, poster: 1, low: 0.4, reverse: 0.9, bleed: 0.7 }
};
