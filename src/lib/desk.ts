import type { EditorView } from '@codemirror/view';
import { apply, type Change, parseDeck, setMeta, type MetaKey } from '~/engine/parse';
import type { Deck, DeckMeta, Scene, Slide } from '~/engine/types';
import { samples } from './samples';
import { createStore } from './store';

/*
 * What is open on the bench. The text of the outline is the deck: the slide
 * side, the theme tray, and every button change that text, so 1 undo history
 * covers everything.
 */

export type Trying = { slide: number; options: Scene[]; at: number };

export type Desk = {
  id: string;
  text: string;
  anchor: number;
  head: number;
  /** The outline or the slide has the cursor. */
  focused: boolean;
  slide: number;
  trying: Trying | null;
  /** True once a deck from this browser is open and safe to change. */
  ready: boolean;
};

const first = samples[0]!;
export const desk = createStore<Desk>({ id: first.id, text: first.text, anchor: 0, head: 0, focused: false, slide: 0, trying: null, ready: false });

/** While a new look runs through the deck, slides after `at` keep the old one. */
export const wave = createStore<{ old: DeckMeta | null; at: number }>({ old: null, at: 0 });

export const lookOf = (m: DeckMeta) => [m.theme, m.format, m.paper, m.accent, m.display, m.text].join('|');

/**
 * Every change to the open deck arrives here. A new look is held back, so the
 * slides can change over 1 after another.
 */
export function commit(next: Partial<Desk>): void {
  if (next.text !== undefined && next.id === undefined) {
    const old = parseDeck(desk.get().text).meta;
    if (lookOf(parseDeck(next.text).meta) !== lookOf(old)) wave.set({ old: wave.get().old ?? old, at: -1 });
  }
  desk.set(next);
}

let editor: EditorView | null = null;
export const setEditor = (v: EditorView | null) => {
  editor = v;
};
export const getEditor = () => editor;

/** Set by the outline: marks a change as made by a button, not by typing. */
export const direct: { spec: (o: { undo: boolean }) => object } = { spec: () => ({}) };

export const deckOf = (text = desk.get().text): Deck => parseDeck(text);
export const slideAt = (deck: Deck, pos: number): number => {
  let k = 0;
  for (const s of deck.slides) if (s.from <= pos) k = s.index;
  return k;
};
export const currentSlide = (): Slide => {
  const d = deckOf();
  return d.slides[Math.min(desk.get().slide, d.slides.length - 1)]!;
};

/** Set by the outline: brings a line near the top. */
let scrollTop: ((pos: number) => void) | null = null;
export const setScroll = (fn: typeof scrollTop) => {
  scrollTop = fn;
};

/** Changes the text of the open deck as 1 step that undo takes back. */
export function edit(changes: Change[], select?: { anchor: number; head?: number }, o: { focus?: boolean; undo?: boolean; top?: boolean } = {}): void {
  if (!changes.length && !select) return;
  if (editor) {
    editor.dispatch({ ...direct.spec({ undo: o.undo !== false }), changes, ...(select ? { selection: { anchor: select.anchor, head: select.head ?? select.anchor }, scrollIntoView: true } : {}) });
    if (o.top && select) scrollTop?.(select.anchor);
    if (o.focus) editor.focus();
    return;
  }
  const text = apply(desk.get().text, changes);
  commit({ text, ...(select ? { anchor: select.anchor, head: select.head ?? select.anchor, slide: slideAt(parseDeck(text), select.anchor) } : {}) });
}

/** Where the cursor goes when a slide is chosen: its first line of words. */
export function startOf(text: string, s: Slide): number {
  if (s.title) return s.title[0]?.from ?? s.from;
  const b = s.blocks[0];
  if (b && 'inl' in b && b.inl[0]) return b.inl[0].from;
  if (b) return b.from;
  const body = /\S/.exec(text.slice(s.from, s.to));
  return body ? s.from + body.index : Math.min(s.to, s.from + 1);
}

export function goTo(index: number, focus = false): void {
  const { text } = desk.get();
  const deck = deckOf(text);
  const s = deck.slides[Math.max(0, Math.min(deck.slides.length - 1, index))]!;
  edit([], { anchor: startOf(text, s) }, { focus, top: true });
}

export const changeMeta = (values: Partial<Record<MetaKey, string | null>>) => edit(setMeta(desk.get().text, values));

/** The source of each slide, without the dashes between them. */
const bodies = (text: string, deck: Deck) => deck.slides.map((s) => text.slice(s.from, s.to).trim());

function rebuild(list: string[], at: number): void {
  const { text } = desk.get();
  const deck = deckOf(text);
  const from = deck.slides[0]!.from;
  const insert = `\n${(list.length ? list : ['']).join('\n\n---\n\n')}\n`;
  const next = text.slice(0, from) + insert;
  const target = parseDeck(next).slides[Math.max(0, Math.min(list.length - 1, at))]!;
  edit([{ from, to: text.length, insert }], { anchor: startOf(next, target) });
}

export function moveSlide(from: number, to: number): void {
  const { text } = desk.get();
  const list = bodies(text, deckOf(text));
  if (to < 0 || to >= list.length || from === to) return;
  const [s] = list.splice(from, 1);
  list.splice(to, 0, s!);
  rebuild(list, to);
}

export function deleteSlide(index: number): void {
  const { text } = desk.get();
  const list = bodies(text, deckOf(text));
  list.splice(index, 1);
  rebuild(list, index);
}

export function duplicateSlide(index: number): void {
  const { text } = desk.get();
  const list = bodies(text, deckOf(text));
  list.splice(index + 1, 0, list[index]!);
  rebuild(list, index + 1);
}

/** An empty slide after the current one, with the cursor in it. */
export function addSlide(after = desk.get().slide): void {
  const { text } = desk.get();
  const s = deckOf(text).slides[after]!;
  const gap = text.slice(0, s.to).endsWith('\n') ? '' : '\n';
  const insert = `${gap}\n---\n\n# \n`;
  edit([{ from: s.to, to: s.to, insert }], { anchor: s.to + insert.length - 1 }, { focus: true });
}

/** Adds blocks to the end of what the current slide shows. */
export function addBlocks(md: string, select?: [number, number]): void {
  const { text } = desk.get();
  const s = currentSlide();
  const end = s.notesFrom >= 0 ? s.notesFrom : s.to;
  const at = s.from + text.slice(s.from, end).trimEnd().length;
  const lead = at === s.from ? '\n' : '\n\n';
  // Blank lines that follow are reused, so the outline keeps its spacing.
  const rest = text.slice(at);
  const insert = `${lead}${md}${rest.startsWith('\n\n') || (!rest.trim() && rest) ? '' : rest.startsWith('\n') ? '\n' : '\n\n'}`;
  const base = at + lead.length;
  edit([{ from: at, to: at, insert }], { anchor: base + (select?.[0] ?? md.length), head: base + (select?.[1] ?? md.length) }, { focus: true });
}
