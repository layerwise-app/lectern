import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { remotes } from '~/db/schema';
import { limits } from '~/lib/limits';
import { type Deps, randomToken, sha256, UserError } from './deps';

export type Script = { title: string; slides: { title: string; notes: string }[] };
export type TalkState = {
  index: number;
  black: boolean;
  /** Milliseconds since the talk began, at the time `at` on the server. */
  elapsed: number;
  running: boolean;
  /** Seconds behind the plan; negative means ahead, null means no plan. */
  behind: number | null;
};
export type Wish = { index?: number; black?: boolean };

const cleanState = (s: TalkState): TalkState => ({ index: Math.max(0, Math.min(5000, Math.floor(s.index) || 0)), black: !!s.black, elapsed: Math.max(0, Number(s.elapsed) || 0), running: !!s.running, behind: s.behind === null ? null : Number(s.behind) || 0 });

/** Starts a talk a phone can join. The code is returned once and only its hash is kept. */
export async function startRemote(d: Deps, userId: string, script: Script, state: TalkState): Promise<{ id: string; code: string }> {
  const text = JSON.stringify({ title: String(script.title).slice(0, 200), slides: script.slides.slice(0, 1000).map((s) => ({ title: String(s.title).slice(0, 200), notes: String(s.notes).slice(0, 20000) })) });
  if (text.length > limits.deckChars * 1.5) throw new UserError('The notes in this deck are too long for the phone remote.');
  await d.db.delete(remotes).where(lt(remotes.expiresAt, new Date(d.now())));
  const code = randomToken();
  const id = crypto.randomUUID();
  await d.db.insert(remotes).values({ id, userId, codeHash: await sha256(code), script: text, state: JSON.stringify({ ...cleanState(state), at: d.now() }), expiresAt: new Date(d.now() + limits.remoteHours * 3600_000) });
  return { id, code };
}

/** A phone trades the code for a key of its own. The second phone gets nothing. */
export async function claimRemote(d: Deps, code: string): Promise<{ key: string; script: Script } | null> {
  if (!/^[\w-]{22}$/.test(code)) return null;
  const key = randomToken();
  const [r] = await d.db
    .update(remotes)
    .set({ phoneHash: await sha256(key), phoneSeenAt: new Date(d.now()) })
    .where(and(eq(remotes.codeHash, await sha256(code)), isNull(remotes.phoneHash), gt(remotes.expiresAt, new Date(d.now()))))
    .returning({ script: remotes.script });
  return r ? { key, script: JSON.parse(r.script) as Script } : null;
}

export type PhoneView = { state: TalkState & { at: number }; now: number; seq: number } | null;

/** What the phone shows; null once the talk is over. */
export async function readRemote(d: Deps, key: string, wish?: Wish): Promise<PhoneView> {
  if (!/^[\w-]{22}$/.test(key)) return null;
  const mine = and(eq(remotes.phoneHash, await sha256(key)), gt(remotes.expiresAt, new Date(d.now())));
  const set = {
    phoneSeenAt: new Date(d.now()),
    ...(wish ? { wish: JSON.stringify({ ...(Number.isInteger(wish.index) ? { index: Math.max(0, Math.min(5000, wish.index!)) } : {}), ...(typeof wish.black === 'boolean' ? { black: wish.black } : {}) }), wishSeq: sql`${remotes.wishSeq} + 1` } : {})
  };
  const [r] = await d.db.update(remotes).set(set).where(mine).returning({ state: remotes.state, seq: remotes.wishSeq });
  return r ? { state: JSON.parse(r.state) as TalkState & { at: number }, now: d.now(), seq: r.seq } : null;
}

export type TalkView = { joined: boolean; phoneAgo: number | null; wish: Wish | null; seq: number } | null;

/** The presenting computer reports where it is and learns what the phone wants. */
export async function syncTalk(d: Deps, userId: string, id: string, state?: TalkState): Promise<TalkView> {
  const mine = and(eq(remotes.id, id), eq(remotes.userId, userId), gt(remotes.expiresAt, new Date(d.now())));
  const pick = { phoneHash: remotes.phoneHash, seen: remotes.phoneSeenAt, wish: remotes.wish, seq: remotes.wishSeq };
  const [r] = state
    ? await d.db
        .update(remotes)
        .set({ state: JSON.stringify({ ...cleanState(state), at: d.now() }) })
        .where(mine)
        .returning(pick)
    : await d.db.select(pick).from(remotes).where(mine);
  return r ? { joined: !!r.phoneHash, phoneAgo: r.seen ? d.now() - r.seen.getTime() : null, wish: r.wish ? (JSON.parse(r.wish) as Wish) : null, seq: r.seq } : null;
}

export async function endRemote(d: Deps, userId: string, id: string): Promise<void> {
  await d.db.delete(remotes).where(and(eq(remotes.id, id), eq(remotes.userId, userId)));
}
