import { plain, wordCount } from '~/engine/text';
import type { Block, Deck, Slide } from '~/engine/types';

/** Planned seconds for each slide, and the clock that compares them to now. */

const words = (b: Block): number => {
  if (b.t === 'compare') return b.sides.reduce((a, s) => a + s.blocks.reduce((x, y) => x + words(y), 0), 0);
  if (b.t === 'list') return b.items.reduce((a, i) => a + wordCount(i.inl), 0);
  if ('inl' in b) return wordCount(b.inl);
  return 12;
};

/** How long a slide wants: its notes at a speaking pace, plus time to look. */
const weight = (s: Slide) => 8 + s.notes.split(/\s+/).filter(Boolean).length / 2.4 + s.blocks.reduce((a, b) => a + words(b), 0) * 0.15;

export function planned(deck: Deck): number[] {
  const own = deck.slides.map((s) => s.seconds);
  const w = deck.slides.map((s, i) => (own[i] === null ? weight(s) : 0));
  if (deck.meta.minutes === null) return deck.slides.map((_, i) => Math.round(own[i] ?? w[i]!));
  const fixed = own.reduce<number>((a, v) => a + (v ?? 0), 0);
  const left = Math.max(0, deck.meta.minutes * 60 - fixed);
  const sum = w.reduce((a, v) => a + v, 0) || 1;
  return own.map((v, i) => v ?? (left * w[i]!) / sum);
}

/**
 * Seconds behind the plan. While a slide is still inside its own planned
 * time, the talk is on time; negative means ahead.
 */
export function behindBy(plan: number[], slide: number, elapsed: number): number {
  const start = plan.slice(0, slide).reduce((a, v) => a + v, 0);
  const end = start + (plan[slide] ?? 0);
  if (elapsed > end) return elapsed - end;
  if (elapsed < start) return elapsed - start;
  return 0;
}

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** "2 minutes behind", said the way a stage manager would. */
export function pace(behind: number | null): { text: string; tone: 'even' | 'late' | 'early' } {
  if (behind === null) return { text: 'No plan', tone: 'even' };
  const s = Math.abs(behind);
  if (s < 15) return { text: 'On time', tone: 'even' };
  const said = s < 55 ? count(Math.round(s / 10) * 10, 'second') : count(Math.round(s / 60), 'minute');
  return { text: `${said} ${behind > 0 ? 'behind' : 'ahead'}`, tone: behind > 0 ? 'late' : 'early' };
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

export const slideName = (s: Slide | undefined): string => {
  if (!s) return '';
  if (s.title) return plain(s.title);
  const b = s.blocks[0];
  if (b && 'inl' in b) return plain(b.inl);
  if (b?.t === 'picture') return b.alt || 'Picture';
  if (b?.t === 'figures') return `${plain(b.items[0]!.value)} ${plain(b.items[0]!.label)}`;
  return b ? 'Untitled slide' : 'Empty slide';
};
