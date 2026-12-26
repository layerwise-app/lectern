import { layoutDeck, type PageRef } from '~/engine/layout';
import { parseDeck } from '~/engine/parse';
import type { Deck } from '~/engine/types';
import { beginRemote, finishRemote, syncRemote } from '~/lib/api.functions';
import { behindBy, planned, slideName } from '~/lib/clock';
import { pictureStore, pictureUrl } from '~/lib/pictures';
import { createStore } from '~/lib/store';

/*
 * A talk in progress. The window that shows the slides owns it; the speaker's
 * window and the phone only ask for changes, so the keyboard here works even
 * when both are gone.
 */

export type Phone = { status: 'off' | 'starting' | 'waiting' | 'joined' | 'lost' | 'failed'; url?: string; error?: string };

export type Talk = {
  page: number;
  pages: number;
  black: boolean;
  running: boolean;
  /** Milliseconds on the clock when it last started or stopped. */
  base: number;
  since: number;
  /** Milliseconds spent on each slide until it was last left. */
  spent: number[];
  /** When the current slide was opened, while the clock runs. */
  here: number;
  phone: Phone;
  /** A speaker's window is open. */
  second: boolean;
  ended: boolean;
};

export type Wishes = { type: 'go'; page: number } | { type: 'next' } | { type: 'back' } | { type: 'black' } | { type: 'clock' } | { type: 'reset' } | { type: 'phone'; on: boolean } | { type: 'end' };
type Message = { type: 'hello' } | { type: 'bye' } | { type: 'deck'; text: string } | { type: 'talk'; talk: Talk } | { type: 'do'; wish: Wishes };

export const elapsed = (t: Talk, now = Date.now()) => t.base + (t.running ? now - t.since : 0);
export const onSlide = (t: Talk, slide: number, now = Date.now()) => (t.spent[slide] ?? 0) + (t.running ? now - t.here : 0);

export const pagesOf = (text: string): { deck: Deck; pages: PageRef[] } => {
  const deck = parseDeck(text);
  return { deck, pages: layoutDeck(text, pictureStore.get().infos, deck) };
};

/** Seconds behind the plan right now, or null without one. */
export function behind(t: Talk, pages: PageRef[], plan: number[], now = Date.now()): number {
  return behindBy(plan, pages[t.page]?.slide ?? 0, elapsed(t, now) / 1000);
}

const ROOM = 'lectern-talk';

export function createSession(text: string, from: number, rehearse: boolean, signedIn: () => boolean) {
  const { deck, pages } = pagesOf(text);
  const plan = planned(deck);
  const start = Math.max(0, pages.findIndex((p) => p.slide === from));
  const now = Date.now();
  const store = createStore<Talk>({ page: start, pages: pages.length, black: false, running: rehearse, base: 0, since: now, spent: deck.slides.map(() => 0), here: now, phone: { status: 'off' }, second: false, ended: false });
  const room = new BroadcastChannel(ROOM);
  const say = (m: Message) => room.postMessage(m);

  let remoteId = '';
  let seen = 0;
  let poke: () => void = () => undefined;

  const settle = (t: Talk): Partial<Talk> => {
    const s = pages[t.page]!.slide;
    const n = Date.now();
    return { spent: t.spent.map((v, i) => (i === s && t.running ? v + n - t.here : v)), here: n };
  };
  const set = (next: Partial<Talk>) => {
    store.set(next);
    say({ type: 'talk', talk: store.get() });
    poke();
  };
  const wish = (w: Wishes): void => {
    const t = store.get();
    if (t.ended) return;
    if (w.type === 'next' || w.type === 'back' || w.type === 'go') {
      // The first key after a black screen brings the same slide back.
      if (t.black && w.type !== 'go') return set({ black: false });
      const page = Math.max(0, Math.min(pages.length - 1, w.type === 'go' ? w.page : t.page + (w.type === 'next' ? 1 : -1)));
      const starts = !t.running && t.base === 0 && page !== t.page;
      if (page === t.page && !t.black) return;
      const n = Date.now();
      set({ ...settle(t), page, black: false, ...(starts ? { running: true, since: n, here: n } : {}) });
    } else if (w.type === 'black') set({ black: !t.black });
    else if (w.type === 'clock') {
      const n = Date.now();
      set({ ...settle(t), running: !t.running, base: elapsed(t, n), since: n, here: n });
    } else if (w.type === 'reset') set({ base: 0, since: Date.now(), here: Date.now(), spent: t.spent.map(() => 0) });
    else if (w.type === 'phone') void (w.on ? startPhone() : stopPhone());
    else if (w.type === 'end') end();
  };

  room.onmessage = (e: MessageEvent<Message>) => {
    const m = e.data;
    if (m.type === 'hello') {
      say({ type: 'deck', text });
      set({ second: true });
    } else if (m.type === 'bye') set({ second: false });
    else if (m.type === 'do') wish(m.wish);
  };

  /* ---- The phone ---- */
  const state = () => {
    const t = store.get();
    return { index: t.page, black: t.black, elapsed: elapsed(t), running: t.running, behind: t.base || t.running ? Math.round(behind(t, pages, plan)) : null };
  };
  async function startPhone() {
    if (store.get().phone.status !== 'off' && store.get().phone.status !== 'failed') return;
    if (!signedIn()) return set({ phone: { status: 'failed', error: 'account' } });
    set({ phone: { status: 'starting' } });
    try {
      const script = { title: deck.meta.title, slides: pages.map((p) => ({ title: slideName(deck.slides[p.slide]), notes: deck.slides[p.slide]!.notes })) };
      const r = await beginRemote({ data: { script, state: state() } });
      remoteId = r.id;
      seen = 0;
      set({ phone: { status: 'waiting', url: `${location.origin}/remote#${r.code}` } });
      void loop(r.id);
    } catch (e) {
      set({ phone: { status: 'failed', error: e instanceof Error ? e.message : 'The phone remote could not start.' } });
    }
  }
  /** Tells the server where the talk is and asks what the phone wants. */
  async function loop(id: string) {
    let changed = true;
    poke = () => {
      changed = true;
    };
    let last = 0;
    while (remoteId === id && !store.get().ended) {
      const t0 = Date.now();
      try {
        const send = changed || t0 - last > 5000;
        changed = false;
        const v = await syncRemote({ data: { id, ...(send ? { state: state() } : {}) } });
        if (send) last = t0;
        if (remoteId !== id) return;
        if (!v) {
          remoteId = '';
          return set({ phone: { status: 'off' } });
        }
        const was = store.get().phone;
        const status = !v.joined ? 'waiting' : (v.phoneAgo ?? 0) > 6000 ? 'lost' : 'joined';
        if (was.status !== status) {
          store.set({ phone: { ...was, status } });
          say({ type: 'talk', talk: store.get() });
        }
        if (v.wish && v.seq > seen) {
          seen = v.seq;
          if (v.wish.index !== undefined && v.wish.index !== store.get().page) wish({ type: 'go', page: v.wish.index });
          if (v.wish.black !== undefined && v.wish.black !== store.get().black) wish({ type: 'black' });
        }
      } catch {
        // No connection. The keyboard still works; try again.
        changed = true;
        await new Promise((r) => setTimeout(r, 1500));
      }
      await new Promise((r) => setTimeout(r, Math.max(120, 420 - (Date.now() - t0))));
    }
  }
  async function stopPhone() {
    const id = remoteId;
    remoteId = '';
    set({ phone: { status: 'off' } });
    if (id) await finishRemote({ data: { id } }).catch(() => undefined);
  }

  function end() {
    if (store.get().ended) return;
    const t = store.get();
    set({ ...settle(t), running: false, base: elapsed(t), ended: true });
    if (remoteId) void finishRemote({ data: { id: remoteId } }).catch(() => undefined);
    remoteId = '';
  }
  const leave = () => end();
  window.addEventListener('pagehide', leave);

  return {
    store,
    deck,
    pages,
    plan,
    wish,
    close() {
      end();
      window.removeEventListener('pagehide', leave);
      setTimeout(() => room.close(), 50);
    },
    /** Every picture of the talk, made ready before it is needed. */
    warm() {
      for (const p of pages) for (const i of p.scene.items) if (i.t === 'image') pictureUrl(i);
    }
  };
}
export type Session = ReturnType<typeof createSession>;

/** The speaker's window: hears about the talk and asks for changes. */
export function followTalk(on: { deck: (text: string) => void; talk: (t: Talk) => void }) {
  const room = new BroadcastChannel(ROOM);
  room.onmessage = (e: MessageEvent<Message>) => {
    if (e.data.type === 'deck') on.deck(e.data.text);
    else if (e.data.type === 'talk') on.talk(e.data.talk);
  };
  const say = (m: Message) => room.postMessage(m);
  say({ type: 'hello' });
  const bye = () => say({ type: 'bye' });
  window.addEventListener('pagehide', bye);
  return {
    wish: (w: Wishes) => say({ type: 'do', wish: w }),
    close() {
      bye();
      window.removeEventListener('pagehide', bye);
      room.close();
    }
  };
}
