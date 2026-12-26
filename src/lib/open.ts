import { parseDeck } from '~/engine/parse';
import type { LocalDeck } from './idb';
import { desk, getEditor, startOf } from './desk';
import { loadInfos } from './pictures';
import { changeDeck, loadShelf, shelf } from './shelf';
import { me } from './sync';

/** Opens decks on the bench and keeps what is typed. */

let timer = 0;
let pending = false;

/** Keeps the open deck a moment after the last change. */
export function saveSoon(): void {
  pending = true;
  clearTimeout(timer);
  timer = window.setTimeout(() => void flush(), 300);
}

export async function flush(): Promise<void> {
  clearTimeout(timer);
  if (!pending) return;
  pending = false;
  const { id, text } = desk.get();
  await changeDeck(id, { text });
}

export const isPending = () => pending;

type Loader = (text: string, at: number) => void;
let loader: Loader | null = null;
/** The outline hands over how to load a fresh text with a history of its own. */
export const setLoader = (fn: Loader | null) => {
  loader = fn;
};

export function show(d: LocalDeck): void {
  const deck = parseDeck(d.text);
  const at = startOf(d.text, deck.slides[0]!);
  desk.set({ id: d.id, text: d.text, anchor: at, head: at, slide: 0, trying: null, ready: true });
  loader?.(d.text, at);
  try {
    localStorage.setItem('lectern-last', d.id);
  } catch {
    // Private windows may refuse; the deck still opens.
  }
  void loadInfos(d.text, !!me.get().user);
}

export async function openDeck(id: string): Promise<'ok' | 'missing' | 'trash'> {
  await flush();
  if (!shelf.get().ready) await loadShelf();
  const d = shelf.get().decks.find((x) => x.id === id);
  if (!d) return 'missing';
  if (d.deletedAt) return 'trash';
  if (desk.get().id !== id || !desk.get().ready || desk.get().text !== d.text) show(d);
  return 'ok';
}

/** Takes over words that changed in another tab or on another device. */
export function takeOver(d: LocalDeck): void {
  if (d.id !== desk.get().id || pending || d.text === desk.get().text) return;
  const editor = getEditor();
  if (!editor) return show(d);
  const a = desk.get().text;
  const b = d.text;
  let from = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) from++;
  let end = 0;
  while (end < a.length - from && end < b.length - from && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  remote?.({ from, to: a.length - end, insert: b.slice(from, b.length - end) });
  void loadInfos(b, !!me.get().user);
}
let remote: ((c: { from: number; to: number; insert: string }) => void) | null = null;
export const setRemote = (fn: typeof remote) => {
  remote = fn;
};

/** Keeps what was typed when the page goes away. */
export function onExit(): () => void {
  const now = () => void flush();
  const hide = () => document.visibilityState === 'hidden' && now();
  window.addEventListener('pagehide', now);
  document.addEventListener('visibilitychange', hide);
  return () => {
    window.removeEventListener('pagehide', now);
    document.removeEventListener('visibilitychange', hide);
  };
}
