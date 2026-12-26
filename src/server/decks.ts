import { and, eq, inArray, isNotNull, lt, sql } from 'drizzle-orm';
import { decks, pictures, shares } from '~/db/schema';
import { parseDeck, slideRanges } from '~/engine/parse';
import { limits } from '~/lib/limits';
import { type Deps, UserError } from './deps';

export type DeckRow = {
  id: string;
  title: string;
  text: string;
  folder: string;
  label: string;
  rehearsal: number[] | null;
  rev: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};

export type PushInput = Omit<DeckRow, 'rev' | 'title' | 'updatedAt'> & {
  /** Revision this copy was based on; 0 for a deck the account never saw. */
  baseRev: number;
  /** ID for the second version, if there turns out to be one. */
  copyId: string;
  /** Such as "Chrome on Mac". */
  device: string;
  /** The device's time zone, so the label shows the person's own time. */
  zone?: string;
};

export type PushResult = { status: 'saved'; rev: number } | { status: 'conflict'; current: DeckRow; copy: DeckRow };

const ID = /^[\w-]{1,64}$/;

const row = (r: typeof decks.$inferSelect): DeckRow => ({
  id: r.id,
  title: r.title,
  text: r.text,
  folder: r.folder,
  label: r.label,
  rehearsal: r.rehearsal,
  rev: r.rev,
  createdAt: r.createdAt.getTime(),
  updatedAt: r.updatedAt.getTime(),
  deletedAt: r.deletedAt?.getTime() ?? null
});

function check(i: PushInput): void {
  if (!ID.test(i.id) || !ID.test(i.copyId) || i.id === i.copyId) throw new UserError('This deck has an address Lectern cannot read.');
  if (typeof i.text !== 'string') throw new UserError('This deck has no text.');
  if (i.text.length > limits.deckChars) throw new UserError(`This deck is too long to save to your account. The limit is ${limits.deckChars.toLocaleString('en-US')} characters.`);
  const slides = slideRanges(i.text).length;
  if (slides > limits.slidesPerDeck) throw new UserError(`This deck has ${slides} slides. An account keeps up to ${limits.slidesPerDeck} per deck, so split it in 2.`);
}

const seconds = (v: unknown): number[] | null => (Array.isArray(v) ? v.slice(0, 2000).map((n) => Math.max(0, Math.min(86400, Number(n) || 0))) : null);

const when = (ms: number, zone?: string): string => {
  const f = (timeZone: string) => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone }).format(ms);
  try {
    if (zone) return f(String(zone).slice(0, 60));
  } catch {
    // Not a time zone this server knows.
  }
  return `${f('UTC')} UTC`;
};

/** Saves a deck, or keeps both versions when another device was faster. */
export async function pushDeck(d: Deps, userId: string, input: PushInput): Promise<PushResult> {
  check(input);
  const now = d.now();
  const values = {
    title: parseDeck(input.text).meta.title.slice(0, 200),
    text: input.text,
    folder: String(input.folder ?? '').trim().slice(0, 80),
    rehearsal: seconds(input.rehearsal),
    updatedAt: new Date(now),
    deletedAt: input.deletedAt ? new Date(Math.min(input.deletedAt, now)) : null
  };
  const mine = and(eq(decks.userId, userId), eq(decks.id, input.id));

  if (input.baseRev > 0) {
    const [saved] = await d.db
      .update(decks)
      .set({ ...values, rev: sql`${decks.rev} + 1` })
      .where(and(mine, eq(decks.rev, input.baseRev)))
      .returning({ rev: decks.rev });
    if (saved) return { status: 'saved', rev: saved.rev };
  }

  const [found] = await d.db.select().from(decks).where(mine);
  if (!found) {
    // New here, or deleted for good elsewhere while it changed on this device.
    const [{ n }] = (await d.db.select({ n: sql<number>`count(*)` }).from(decks).where(eq(decks.userId, userId))) as [{ n: number }];
    if (n >= limits.decks) throw new UserError(`Your account is full: it keeps ${limits.decks} decks, counting the trash. Delete a deck for good, then try again. This one is safe in this browser.`, 409);
    const [made] = await d.db
      .insert(decks)
      .values({ ...values, userId, id: input.id, label: String(input.label ?? '').slice(0, 120), rev: 1, createdAt: new Date(Math.min(input.createdAt || now, now)) })
      .onConflictDoNothing()
      .returning({ rev: decks.rev });
    if (made) return { status: 'saved', rev: made.rev };
    return pushDeck(d, userId, input);
  }

  if (found.text === input.text) {
    // Same words: nothing to keep twice. This save's folder and trash win.
    const same = found.folder === values.folder && (found.deletedAt?.getTime() ?? null) === (values.deletedAt?.getTime() ?? null);
    if (same) return { status: 'saved', rev: found.rev };
    const [saved] = await d.db
      .update(decks)
      .set({ ...values, rev: sql`${decks.rev} + 1` })
      .where(and(mine, eq(decks.rev, found.rev)))
      .returning({ rev: decks.rev });
    return saved ? { status: 'saved', rev: saved.rev } : pushDeck(d, userId, input);
  }

  // 2 devices changed the same deck. The account's version keeps its place,
  // and this one is saved beside it. The limit does not apply: losing words is worse.
  await d.db
    .insert(decks)
    .values({ ...values, userId, id: input.copyId, label: `From ${String(input.device || 'another device').slice(0, 60)}, ${when(now, input.zone)}`, rev: 1, createdAt: new Date(now) })
    .onConflictDoNothing();
  const [copy] = await d.db
    .select()
    .from(decks)
    .where(and(eq(decks.userId, userId), eq(decks.id, input.copyId)));
  return { status: 'conflict', current: row(found), copy: row(copy!) };
}

export type DeckHead = Omit<DeckRow, 'text'>;

/** The account's decks without their text. Clears what the trash has outlived. */
export async function listDecks(d: Deps, userId: string): Promise<DeckHead[]> {
  const cutoff = new Date(d.now() - limits.trashDays * 86400_000);
  const gone = await d.db
    .delete(decks)
    .where(and(eq(decks.userId, userId), isNotNull(decks.deletedAt), lt(decks.deletedAt, cutoff)))
    .returning({ id: decks.id });
  if (gone.length) await cleanUp(d, userId, gone.map((g) => g.id));
  const { text: _text, ...head } = { text: decks.text, id: decks.id, title: decks.title, folder: decks.folder, label: decks.label, rehearsal: decks.rehearsal, rev: decks.rev, createdAt: decks.createdAt, updatedAt: decks.updatedAt, deletedAt: decks.deletedAt };
  const rows = await d.db.select(head).from(decks).where(eq(decks.userId, userId));
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.getTime(), updatedAt: r.updatedAt.getTime(), deletedAt: r.deletedAt?.getTime() ?? null }));
}

export async function pullDecks(d: Deps, userId: string, ids: string[]): Promise<DeckRow[]> {
  const wanted = ids.filter((i) => ID.test(i)).slice(0, 20);
  if (!wanted.length) return [];
  const rows = await d.db
    .select()
    .from(decks)
    .where(and(eq(decks.userId, userId), inArray(decks.id, wanted)));
  return rows.map(row);
}

/** Deletes a deck for good, with its link and the pictures only it used. */
export async function removeDeck(d: Deps, userId: string, id: string): Promise<void> {
  const gone = await d.db
    .delete(decks)
    .where(and(eq(decks.userId, userId), eq(decks.id, id)))
    .returning({ id: decks.id });
  if (gone.length) await cleanUp(d, userId, [id]);
}

async function cleanUp(d: Deps, userId: string, deckIds: string[]): Promise<void> {
  for (let i = 0; i < deckIds.length; i += 50) await d.db.delete(shares).where(and(eq(shares.userId, userId), inArray(shares.deckId, deckIds.slice(i, i + 50))));
  // A picture may arrive before the deck that shows it, so new ones wait a day.
  const loose = await d.db
    .delete(pictures)
    .where(and(eq(pictures.userId, userId), lt(pictures.createdAt, new Date(d.now() - 86400_000)), sql`not exists (select 1 from ${decks} where ${decks.userId} = ${userId} and instr(${decks.text}, ${pictures.hash}) > 0)`))
    .returning({ key: pictures.key });
  if (loose.length) await d.storage.delete(loose.map((l) => l.key));
}

