import { parseDeck } from '~/engine/parse';
import { idb, type LocalDeck } from './idb';
import { limits } from './limits';
import { sampleById, samples } from './samples';
import { createStore } from './store';

export type SyncState = 'off' | 'saving' | 'saved' | 'offline' | 'error';

/** Every deck this browser can show, and how its saving is going. */
export const shelf = createStore<{
  decks: LocalDeck[];
  ready: boolean;
  /** Set when the browser refuses storage. */
  blocked: string;
  account: string | null;
  sync: SyncState;
  message: string;
}>({ decks: [], ready: false, blocked: '', account: null, sync: 'off', message: '' });

const DAY = 86400_000;
const now = () => Date.now();
export const newId = () => crypto.randomUUID();

const fromSample = (s: { id: string; text: string; folder: string }): LocalDeck => ({ id: s.id, text: s.text, title: parseDeck(s.text).meta.title, folder: s.folder, createdAt: 0, updatedAt: 0, deletedAt: null, owner: null, rev: 0, dirty: false, label: '', rehearsal: null });

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('lectern-decks');
type Listener = (deck: LocalDeck) => void;
const saved = new Set<Listener>();
/** Called when another tab, or the account, changed a deck. */
export const onDeckChanged = (fn: Listener) => {
  saved.add(fn);
  return () => void saved.delete(fn);
};
channel?.addEventListener('message', (e: MessageEvent<string>) => {
  void (async () => {
    await loadShelf();
    const d = shelf.get().decks.find((x) => x.id === e.data);
    if (d) saved.forEach((fn) => fn(d));
  })();
});
export const announce = (d: LocalDeck, here = false) => {
  channel?.postMessage(d.id);
  if (here) saved.forEach((fn) => fn(d));
};

let afterSave: () => void = () => undefined;
export const setAfterSave = (fn: () => void) => {
  afterSave = fn;
};

/** Reads the shelf. Decks that spent 30 days in the trash end here. */
export async function loadShelf(): Promise<void> {
  try {
    const account = (await idb.setting<string>('account')) ?? null;
    const hidden = (await idb.setting<string[]>('hidden-samples')) ?? [];
    const all = await idb.decks();
    const keep: LocalDeck[] = [];
    for (const d of all) {
      if (d.owner && d.owner !== account) continue;
      if (d.deletedAt && d.deletedAt < now() - limits.trashDays * DAY) {
        await dropDeck(d);
        if (sampleById(d.id)) hidden.push(d.id);
        continue;
      }
      keep.push(d);
    }
    const ids = new Set(keep.map((d) => d.id));
    const extra = samples.filter((s) => !ids.has(s.id) && !hidden.includes(s.id)).map(fromSample);
    shelf.set({ decks: [...keep, ...extra], ready: true, blocked: '', account });
  } catch (e) {
    shelf.set({ decks: samples.map(fromSample), ready: true, blocked: e instanceof Error ? e.message : 'This browser blocked its storage.' });
  }
}

async function dropDeck(d: LocalDeck) {
  await idb.deleteDeck(d.id);
  if (sampleById(d.id)) await idb.putSetting('hidden-samples', [...((await idb.setting<string[]>('hidden-samples')) ?? []), d.id]);
}

const replace = (d: LocalDeck) => {
  const list = shelf.get().decks;
  shelf.set({ decks: list.some((x) => x.id === d.id) ? list.map((x) => (x.id === d.id ? d : x)) : [...list, d] });
};

/** Changes a deck and keeps it in the browser. */
export async function changeDeck(id: string, change: Partial<Pick<LocalDeck, 'text' | 'folder' | 'deletedAt' | 'rehearsal' | 'label'>>): Promise<LocalDeck | undefined> {
  const known = shelf.get().decks.find((d) => d.id === id);
  const apply = (d: LocalDeck | undefined): LocalDeck | undefined => {
    const base = d ?? known;
    if (!base) return undefined;
    const text = change.text ?? base.text;
    return { ...base, ...change, text, title: parseDeck(text).meta.title, createdAt: base.createdAt || now(), updatedAt: now(), dirty: true };
  };
  try {
    const next = await idb.changeDeck(id, apply);
    if (next) {
      replace(next);
      announce(next);
      afterSave();
    }
    if (shelf.get().blocked) shelf.set({ blocked: '' });
    return next;
  } catch (e) {
    const next = apply(known);
    if (next) replace(next);
    shelf.set({ blocked: e instanceof Error ? e.message : 'Saving to this browser failed.' });
    return next;
  }
}

export async function createDeck(text: string, o: { folder?: string } = {}): Promise<LocalDeck> {
  const d: LocalDeck = { id: newId(), text, title: parseDeck(text).meta.title, folder: o.folder ?? '', createdAt: now(), updatedAt: now(), deletedAt: null, owner: null, rev: 0, dirty: true, label: '', rehearsal: null };
  replace(d);
  try {
    await idb.putDeck(d);
    announce(d);
    afterSave();
  } catch (e) {
    shelf.set({ blocked: e instanceof Error ? e.message : 'Saving to this browser failed.' });
  }
  return d;
}

/** Forgets a deck in this browser; the account is told separately. */
export async function forgetDeck(id: string): Promise<void> {
  const d = shelf.get().decks.find((x) => x.id === id);
  if (d) await dropDeck(d).catch(() => undefined);
  shelf.set({ decks: shelf.get().decks.filter((x) => x.id !== id) });
  channel?.postMessage(id);
}

export const daysLeft = (d: LocalDeck) => Math.max(1, Math.ceil((d.deletedAt! + limits.trashDays * DAY - now()) / DAY));

/** "Chrome on Mac", for naming a second version. */
export function deviceName(): string {
  const u = navigator.userAgent;
  const app = /Edg\//.test(u) ? 'Edge' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'a browser';
  const on = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : '';
  return on ? `${app} on ${on}` : app;
}
