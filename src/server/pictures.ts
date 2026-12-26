import { and, eq, inArray, sql } from 'drizzle-orm';
import { pictures } from '~/db/schema';
import { limits, megabytes } from '~/lib/limits';
import type { StorageObjectBody } from '~/lib/storage';
import { type Deps, sha256, UserError } from './deps';

export const HASH = /^[0-9a-f]{32}$/;

/** The type the bytes say they are; what the browser claims does not count. */
export function sniff(b: Uint8Array): string | null {
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && at(1, 'PNG')) return 'image/png';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  if (at(0, 'GIF8')) return 'image/gif';
  if (at(4, 'ftypavif') || at(4, 'ftypavis')) return 'image/avif';
  return null;
}

export type PictureInput = { hash: string; bytes: ArrayBuffer; width: number; height: number; lum: string };

/** Keeps a picture in the account, within its limits. */
export async function putPicture(d: Deps, userId: string, p: PictureInput): Promise<void> {
  if (!HASH.test(p.hash)) throw new UserError('This picture has a name Lectern cannot read.');
  const size = p.bytes.byteLength;
  if (size > limits.pictureBytes) throw new UserError(`This picture is ${megabytes(size)}. The limit is ${megabytes(limits.pictureBytes)}.`, 413);
  const type = sniff(new Uint8Array(p.bytes, 0, Math.min(size, 16)));
  if (!type) throw new UserError('This file is not a picture Lectern can show. Use JPEG, PNG, WebP, AVIF, or GIF.', 415);
  if ((await sha256(p.bytes)).slice(0, 32) !== p.hash) throw new UserError('This picture changed on its way here. Try again.');
  const px = (n: number) => Math.max(1, Math.min(20000, Math.round(n) || 1));
  const key = `pictures/${userId}/${p.hash}`;
  // Room is claimed first, in 1 statement, so 2 uploads cannot both take the last of it.
  const claimed = await d.db
    .insert(pictures)
    .select(
      sql`select ${userId}, ${p.hash}, ${key}, ${type}, ${size}, ${px(p.width)}, ${px(p.height)}, ${/^\d{512}$/.test(p.lum) ? p.lum : ''}, 0, ${d.now()} where (select coalesce(sum(${sql.raw('size')}), 0) from ${pictures} where ${sql.raw('user_id')} = ${userId}) + ${size} <= ${limits.accountBytes}`
    )
    .onConflictDoNothing()
    .returning({ hash: pictures.hash });
  const mine = and(eq(pictures.userId, userId), eq(pictures.hash, p.hash));
  if (!claimed.length) {
    const [old] = await d.db.select({ ready: pictures.ready }).from(pictures).where(mine);
    if (old?.ready) return;
    if (!old) throw new UserError(`Your account is out of room for pictures: it holds ${megabytes(limits.accountBytes)}. Delete a deck with pictures for good, then try again. This picture is safe in this browser.`, 409);
  }
  try {
    await d.storage.put(key, p.bytes, { contentType: type });
  } catch (error) {
    if (claimed.length) await d.db.delete(pictures).where(mine);
    throw error;
  }
  await d.db.update(pictures).set({ ready: true }).where(mine);
}

export async function getPicture(d: Deps, userId: string, hash: string): Promise<StorageObjectBody | null> {
  if (!HASH.test(hash)) return null;
  const [p] = await d.db
    .select({ key: pictures.key })
    .from(pictures)
    .where(and(eq(pictures.userId, userId), eq(pictures.hash, hash), eq(pictures.ready, true)));
  return p ? d.storage.get(p.key) : null;
}

export type PictureMeta = { hash: string; w: number; h: number; lum: string };

/** Sizes and tones of an account's pictures, for the ones asked about. */
export async function pictureMeta(d: Deps, userId: string, hashes: string[]): Promise<PictureMeta[]> {
  const wanted = hashes.filter((h) => HASH.test(h)).slice(0, 600);
  const out: PictureMeta[] = [];
  for (let i = 0; i < wanted.length; i += 80)
    out.push(
      ...(await d.db
        .select({ hash: pictures.hash, w: pictures.width, h: pictures.height, lum: pictures.lum })
        .from(pictures)
        .where(and(eq(pictures.userId, userId), eq(pictures.ready, true), inArray(pictures.hash, wanted.slice(i, i + 80)))))
    );
  return out;
}

export async function usage(d: Deps, userId: string): Promise<{ bytes: number; pictures: number }> {
  const [r] = await d.db
    .select({ bytes: sql<number>`coalesce(sum(${pictures.size}), 0)`, pictures: sql<number>`count(*)` })
    .from(pictures)
    .where(eq(pictures.userId, userId));
  return { bytes: Number(r?.bytes ?? 0), pictures: Number(r?.pictures ?? 0) };
}
