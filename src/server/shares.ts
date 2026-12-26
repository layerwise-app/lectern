import { and, eq, isNull, or, lt, sql } from 'drizzle-orm';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { decks, shares } from '~/db/schema';
import { parseDeck, pictureRefs, publicText } from '~/engine/parse';
import { limits } from '~/lib/limits';
import { type Deps, randomToken, sign, UserError, verify } from './deps';
import { getPicture, pictureMeta, type PictureMeta } from './pictures';

export type ShareInfo = { token: string; hasPassword: boolean; expiresAt: number | null; active: boolean; opens: number };

const info = (s: typeof shares.$inferSelect): ShareInfo => ({ token: s.token, hasPassword: !!s.passwordHash, expiresAt: s.expiresAt?.getTime() ?? null, active: s.active, opens: s.opens });

const own = (userId: string, deckId: string) => and(eq(shares.userId, userId), eq(shares.deckId, deckId));

export async function getShare(d: Deps, userId: string, deckId: string): Promise<ShareInfo | null> {
  const [s] = await d.db.select().from(shares).where(own(userId, deckId));
  return s ? info(s) : null;
}

export type ShareChange = {
  deckId: string;
  active?: boolean;
  /** A new password, null to remove it, or undefined to leave it. */
  password?: string | null;
  expiresAt?: number | null;
  /** A new address; the old one stops working. */
  renew?: boolean;
};

export async function setShare(d: Deps, userId: string, c: ShareChange): Promise<ShareInfo> {
  const [deck] = await d.db
    .select({ id: decks.id })
    .from(decks)
    .where(and(eq(decks.userId, userId), eq(decks.id, c.deckId)));
  if (!deck) throw new UserError('Save this deck to your account before you share it.', 404);
  if (c.password && (c.password.length < 4 || c.password.length > 128)) throw new UserError('Use a password of 4 to 128 characters.');
  const now = d.now();
  if (c.expiresAt && !(c.expiresAt > now && c.expiresAt < now + 10 * 366 * 86400_000)) throw new UserError('Choose an end date after today.');
  await d.db
    .insert(shares)
    .values({ id: crypto.randomUUID(), userId, deckId: c.deckId, token: randomToken(), createdAt: new Date(now) })
    .onConflictDoNothing();
  const [s] = await d.db
    .update(shares)
    .set({
      active: c.active ?? sql`${shares.active}`,
      ...(c.password !== undefined ? { passwordHash: c.password ? await hashPassword(c.password) : null, tries: 0 } : {}),
      ...(c.expiresAt !== undefined ? { expiresAt: c.expiresAt ? new Date(c.expiresAt) : null } : {}),
      ...(c.renew ? { token: randomToken(), opens: 0 } : {})
    })
    .where(own(userId, c.deckId))
    .returning();
  return info(s!);
}

export type SharedDeck = { text: string; title: string; pictures: PictureMeta[]; grant: string };
export type OpenResult = { status: 'gone' } | { status: 'password'; wrong: boolean } | { status: 'wait' } | { status: 'ok'; deck: SharedDeck };

const TOKEN = /^[\w-]{22}$/;

async function live(d: Deps, token: string) {
  if (!TOKEN.test(token)) return null;
  const [s] = await d.db.select().from(shares).where(eq(shares.token, token));
  if (!s?.active || (s.expiresAt && s.expiresAt.getTime() <= d.now())) return null;
  return s;
}

const claim = (s: { id: string; token: string; passwordHash: string | null }, until: number) => `share:${s.id}:${s.token}:${s.passwordHash ?? ''}:${until}`;

/** Proof, good for 12 hours, that someone knew the password. No cookie needed. */
async function grantFor(d: Deps, s: typeof shares.$inferSelect): Promise<string> {
  const until = d.now() + 12 * 3600_000;
  return `${until}.${await sign(d.secret, claim(s, until))}`;
}

async function granted(d: Deps, s: typeof shares.$inferSelect, grant: string): Promise<boolean> {
  const [until, mac] = grant.split('.');
  return !!mac && Number(until) > d.now() && verify(d.secret, claim(s, Number(until)), mac);
}

/** What a visitor with the link gets: never notes, times, or the owner's name. */
export async function openShare(d: Deps, token: string, o: { password?: string; grant?: string; peek?: boolean } = {}): Promise<OpenResult> {
  const s = await live(d, token);
  if (!s) return { status: 'gone' };
  if (s.passwordHash && !(o.grant && (await granted(d, s, o.grant)))) {
    if (!o.password) return { status: 'password', wrong: false };
    const now = new Date(d.now());
    const since = new Date(d.now() - 600_000);
    // Each try is counted before the password is looked at.
    const [slot] = await d.db
      .update(shares)
      .set({ tries: sql`case when ${shares.triesSince} is null or ${shares.triesSince} < ${since.getTime()} then 1 else ${shares.tries} + 1 end`, triesSince: sql`case when ${shares.triesSince} is null or ${shares.triesSince} < ${since.getTime()} then ${now.getTime()} else ${shares.triesSince} end` })
      .where(and(eq(shares.id, s.id), or(isNull(shares.triesSince), lt(shares.triesSince, since), lt(shares.tries, limits.shareTries))))
      .returning({ id: shares.id });
    if (!slot) return { status: 'wait' };
    if (!(await verifyPassword({ hash: s.passwordHash, password: o.password.slice(0, 128) }))) return { status: 'password', wrong: true };
    await d.db.update(shares).set({ tries: 0 }).where(eq(shares.id, s.id));
  }
  const [deck] = await d.db
    .select({ text: decks.text })
    .from(decks)
    .where(and(eq(decks.userId, s.userId), eq(decks.id, s.deckId), isNull(decks.deletedAt)));
  if (!deck) return { status: 'gone' };
  const text = publicText(deck.text);
  if (!o.grant && !o.peek) await d.db.update(shares).set({ opens: sql`${shares.opens} + 1` }).where(eq(shares.id, s.id));
  return { status: 'ok', deck: { text, title: parseDeck(text).meta.title, pictures: await pictureMeta(d, s.userId, pictureRefs(text)), grant: await grantFor(d, s) } };
}

/** Counts 1 opening, once the page is really on someone's screen. No cookie, no address. */
export async function countOpen(d: Deps, token: string, grant: string): Promise<void> {
  const s = await live(d, token);
  if (s && (await granted(d, s, grant))) await d.db.update(shares).set({ opens: sql`${shares.opens} + 1` }).where(eq(shares.id, s.id));
}

/** A picture on a shared deck: only while the link works, only if a slide shows it. */
export async function sharedPicture(d: Deps, token: string, hash: string, grant: string) {
  const s = await live(d, token);
  if (!s || (s.passwordHash && !(await granted(d, s, grant)))) return null;
  const [deck] = await d.db
    .select({ text: decks.text })
    .from(decks)
    .where(and(eq(decks.userId, s.userId), eq(decks.id, s.deckId), isNull(decks.deletedAt)));
  if (!deck || !pictureRefs(publicText(deck.text)).includes(hash)) return null;
  return getPicture(d, s.userId, hash);
}
