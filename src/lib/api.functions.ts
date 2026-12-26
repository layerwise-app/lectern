import { createServerFn } from '@tanstack/react-start';
import { listDecks, pullDecks, type PushInput, pushDeck, removeDeck } from '~/server/decks';
import { pictureMeta, usage } from '~/server/pictures';
import { claimRemote, endRemote, readRemote, type Script, startRemote, syncTalk, type TalkState, type Wish } from '~/server/remotes';
import { open, signedIn } from './api.middleware';
import { countOpen, getShare, openShare, setShare, type ShareChange } from '~/server/shares';

/*
 * Everything the browser can ask of the server. Functions with `signedIn`
 * take the account from the session; none accepts a user ID.
 */

const text = (v: unknown, max = 100): string => {
  if (typeof v !== 'string' || v.length > max) throw new Error('Unexpected value');
  return v;
};

export const listMyDecks = createServerFn({ method: 'GET' })
  .middleware([signedIn])
  .handler(({ context }) => listDecks(context.deps, context.userId));

export const pullMyDecks = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((v: { ids: string[] }) => ({ ids: v.ids.slice(0, 20).map((i) => text(i)) }))
  .handler(({ data, context }) => pullDecks(context.deps, context.userId, data.ids));

export const saveMyDeck = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((v: PushInput) => v)
  .handler(({ data, context }) => pushDeck(context.deps, context.userId, data));

export const removeMyDeck = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((v: { id: string }) => ({ id: text(v.id) }))
  .handler(({ data, context }) => removeDeck(context.deps, context.userId, data.id));

export const myPictures = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((v: { hashes: string[] }) => ({ hashes: v.hashes.slice(0, 600).map((h) => text(h)) }))
  .handler(({ data, context }) => pictureMeta(context.deps, context.userId, data.hashes));

export const myUsage = createServerFn({ method: 'GET' })
  .middleware([signedIn])
  .handler(({ context }) => usage(context.deps, context.userId));

export const readShare = createServerFn({ method: 'GET' })
  .middleware([signedIn])
  .validator((v: { deckId: string }) => ({ deckId: text(v.deckId) }))
  .handler(({ data, context }) => getShare(context.deps, context.userId, data.deckId));

export const changeShare = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((v: ShareChange) => ({ ...v, deckId: text(v.deckId), ...(v.password ? { password: text(v.password, 128) } : {}) }))
  .handler(({ data, context }) => setShare(context.deps, context.userId, data));

/** Open to anyone who holds the link. */
export const visitShare = createServerFn({ method: 'POST' })
  .middleware([open])
  .validator((v: { token: string; password?: string; grant?: string; peek?: boolean }) => ({ token: text(v.token), peek: v.peek === true, password: v.password === undefined ? undefined : text(v.password, 128), grant: v.grant === undefined ? undefined : text(v.grant) }))
  .handler(({ data, context }) => openShare(context.deps, data.token, data));

export const countVisit = createServerFn({ method: 'POST' })
  .middleware([open])
  .validator((v: { token: string; grant: string }) => ({ token: text(v.token), grant: text(v.grant) }))
  .handler(({ data, context }) => countOpen(context.deps, data.token, data.grant));

export const beginRemote = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((v: { script: Script; state: TalkState }) => v)
  .handler(({ data, context }) => startRemote(context.deps, context.userId, data.script, data.state));

export const syncRemote = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((v: { id: string; state?: TalkState }) => ({ ...v, id: text(v.id) }))
  .handler(({ data, context }) => syncTalk(context.deps, context.userId, data.id, data.state));

export const finishRemote = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator((v: { id: string }) => ({ id: text(v.id) }))
  .handler(({ data, context }) => endRemote(context.deps, context.userId, data.id));

/** The code from the screen is the only key; it works once. */
export const joinRemote = createServerFn({ method: 'POST' })
  .middleware([open])
  .validator((v: { code: string }) => ({ code: text(v.code) }))
  .handler(({ data, context }) => claimRemote(context.deps, data.code));

export const steerRemote = createServerFn({ method: 'POST' })
  .middleware([open])
  .validator((v: { key: string; wish?: Wish }) => ({ ...v, key: text(v.key) }))
  .handler(({ data, context }) => readRemote(context.deps, data.key, data.wish));
