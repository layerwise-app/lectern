import { pictureRefs } from '~/engine/parse';
import type { DeckRow } from '~/server/decks';
import { listMyDecks, myPictures, pullMyDecks, removeMyDeck, saveMyDeck } from './api.functions';
import { authClient } from './auth-client';
import { idb, type LocalDeck } from './idb';
import { isHash, setPictureSource } from './pictures';
import { announce, deviceName, forgetDeck, loadShelf, newId, setAfterSave, shelf } from './shelf';
import { createStore } from './store';

/** Who is signed in, as far as this browser knows. */
export const me = createStore<{ user: { id: string; name: string; email: string; emailVerified: boolean } | null; known: boolean }>({ user: null, known: false });

type Moved = (from: string, to: string) => void;
let moved: Moved = () => undefined;
/** Called when the open deck became a second version with an ID of its own. */
export const onMoved = (fn: Moved) => {
  moved = fn;
};

const local = (r: DeckRow, owner: string): LocalDeck => ({ id: r.id, text: r.text, title: r.title, folder: r.folder, createdAt: r.createdAt, updatedAt: r.updatedAt, deletedAt: r.deletedAt, owner, rev: r.rev, dirty: false, label: r.label, rehearsal: r.rehearsal });

const offline = (e: unknown) => !navigator.onLine || (e instanceof TypeError && /fetch|network|load failed/i.test(e.message));

async function uploadPictures(text: string): Promise<void> {
  const refs = pictureRefs(text).filter(isHash);
  if (!refs.length) return;
  const there = new Set((await myPictures({ data: { hashes: refs } })).map((p) => p.hash));
  for (const hash of refs.filter((r) => !there.has(r))) {
    const p = await idb.picture(hash);
    if (!p) continue;
    const r = await fetch(`/api/pictures/${hash}?w=${p.w}&h=${p.h}&lum=${p.lum}`, { method: 'PUT', body: p.blob });
    if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { message?: string } | null)?.message ?? 'A picture could not be saved to your account.');
  }
}

/** Saves 1 deck to the account and settles what came back. */
async function push(d: LocalDeck, user: string): Promise<void> {
  await uploadPictures(d.text);
  const copyId = newId();
  const r = await saveMyDeck({ data: { id: d.id, baseRev: d.owner === user ? d.rev : 0, text: d.text, folder: d.folder, label: d.label, rehearsal: d.rehearsal, createdAt: d.createdAt, deletedAt: d.deletedAt, copyId, device: deviceName(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone } });
  if (r.status === 'saved') {
    // Words typed while this was on its way stay unsaved until the next round.
    await idb.changeDeck(d.id, (now) => now && { ...now, owner: user, rev: r.rev, dirty: now.text !== d.text || now.folder !== d.folder || now.deletedAt !== d.deletedAt });
    return;
  }
  let typed: LocalDeck | undefined;
  await idb.changeDeck(d.id, (now) => {
    typed = now;
    return local(r.current, user);
  });
  const mine = local(r.copy, user);
  await idb.putDeck(typed && typed.text !== d.text ? { ...mine, text: typed.text, title: typed.title, dirty: true } : mine);
  await loadShelf();
  moved(d.id, r.copy.id);
  announce(local(r.current, user));
  shelf.set({ message: `“${d.title}” also changed on another device. Both versions are on your shelf.` });
}

async function round(user: string): Promise<void> {
  const heads = await listMyDecks();
  const there = new Map(heads.map((h) => [h.id, h]));
  let failed: unknown = null;
  for (const d of await idb.decks()) {
    if (d.owner && d.owner !== user) continue;
    const h = there.get(d.id);
    if (!d.owner || d.dirty) {
      try {
        await push(d, user);
      } catch (e) {
        if (offline(e)) throw e;
        // 1 deck that cannot be saved must not hold up the others.
        failed = e;
      }
      there.delete(d.id);
    } else if (!h) {
      // Deleted for good on another device.
      await idb.deleteDeck(d.id);
    } else if (h.rev === d.rev) there.delete(d.id);
  }
  const wanted = [...there.keys()];
  for (let i = 0; i < wanted.length; i += 10) {
    for (const r of await pullMyDecks({ data: { ids: wanted.slice(i, i + 10) } })) {
      let fresh = false;
      const next = await idb.changeDeck(r.id, (now) => {
        if (now?.dirty) return undefined;
        fresh = now?.text !== r.text;
        return local(r, user);
      });
      if (next && fresh) announce(next, true);
    }
  }
  await loadShelf();
  if (failed) throw failed;
}

let running: Promise<void> | null = null;
let again = false;

/** Brings this browser and the account together. Safe to call at any time. */
export function syncNow(): Promise<void> {
  const user = me.get().user;
  if (!user) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  shelf.set({ sync: 'saving' });
  running = (async () => {
    try {
      // 1 tab at a time, so 2 tabs cannot both move the same decks in.
      if (navigator.locks) await navigator.locks.request('lectern-sync', () => round(user.id));
      else await round(user.id);
      shelf.set({ sync: 'saved', ...(shelf.get().sync === 'error' ? { message: '' } : {}) });
    } catch (e) {
      if (offline(e)) shelf.set({ sync: 'offline' });
      else shelf.set({ sync: 'error', message: e instanceof Error ? e.message : 'Saving to your account failed.' });
    } finally {
      running = null;
      if (again) {
        again = false;
        void syncNow();
      }
    }
  })();
  return running;
}

let timer = 0;
let started = false;

/** Finds out who is signed in and keeps the shelf in step from then on. */
export async function startSync(): Promise<void> {
  if (!started) {
    started = true;
    setAfterSave(() => {
      if (!me.get().user) return;
      shelf.set({ sync: 'saving' });
      clearTimeout(timer);
      timer = window.setTimeout(() => void syncNow(), 1200);
    });
    const wake = () => {
      if (document.visibilityState === 'visible') void syncNow();
    };
    window.addEventListener('online', wake);
    window.addEventListener('offline', () => me.get().user && shelf.set({ sync: 'offline' }));
    document.addEventListener('visibilitychange', wake);
    setInterval(wake, 30_000);
  }
  await refreshUser();
}

export async function refreshUser(): Promise<void> {
  const { data, error } = await authClient.getSession().catch(() => ({ data: null, error: true as const }));
  if (error) {
    // No connection: keep showing the decks of the last account here.
    me.set({ known: true });
    if (shelf.get().account) shelf.set({ sync: 'offline' });
    return;
  }
  const user = data?.user ?? null;
  me.set({ user: user && { id: user.id, name: user.name, email: user.email, emailVerified: user.emailVerified }, known: true });
  setPictureSource(user ? (hash) => `/api/pictures/${hash}` : null);
  if (user) {
    if ((await idb.setting('account').catch(() => null)) !== user.id) await idb.putSetting('account', user.id).catch(() => undefined);
    await loadShelf();
    await syncNow();
  } else shelf.set({ sync: 'off' });
}

/** Decks changed here that the account does not have yet. */
export const unsaved = async () => (await idb.decks()).filter((d) => d.owner === me.get().user?.id && d.dirty).length;

/** Signs out and takes the account's decks out of this browser. */
export async function leave(): Promise<void> {
  const id = me.get().user?.id;
  await authClient.signOut();
  if (id) for (const d of await idb.decks()) if (d.owner === id) await idb.deleteDeck(d.id);
  await idb.putSetting('account', null);
  me.set({ user: null, known: true });
  setPictureSource(null);
  shelf.set({ sync: 'off', message: '' });
  await loadShelf();
}

/** Deletes for good, here and in the account. */
export async function removeForGood(id: string): Promise<void> {
  const d = shelf.get().decks.find((x) => x.id === id);
  if (d?.owner && me.get().user) await removeMyDeck({ data: { id } });
  await forgetDeck(id);
}
