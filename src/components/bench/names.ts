/** What the settings are called in the margin and under the slide. */
const FRAMES: Record<string, string> = {
  cover: 'title page',
  top: 'head',
  rail: 'rail',
  foot: 'foot',
  split: 'halves',
  band: 'band',
  bleed: 'full bleed',
  left: 'picture left',
  right: 'picture right',
  strip: 'strip',
  sill: 'sill',
  plate: 'plate',
  poster: 'poster',
  low: 'low',
  center: 'centered',
  reverse: 'reversed',
  quiet: 'quiet',
  manuscript: 'manuscript',
  blank: 'blank'
};

export function settingName(id: string): string {
  const [frame, ...rest] = id.split(' ');
  const form = rest.join(' ').replace(/-/g, ' ');
  return [FRAMES[frame ?? ''] ?? frame, form].filter(Boolean).join(', ');
}
