import { env } from 'cloudflare:workers';
import { db } from '~/db';
import { auth } from '~/lib/auth';
import { getStorageErrorCode } from '~/lib/storage';
import { type Deps, UserError } from './deps';

export function deps(): Deps {
  const secret = env.BETTER_AUTH_SECRET || (import.meta.env.DEV ? 'local preview only' : '');
  if (!secret) throw new Error('BETTER_AUTH_SECRET is not set');
  return { db, storage: env.STORAGE, secret, now: () => Date.now() };
}

/** The signed-in user, always from the session cookie. */
export async function userOf(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user ?? null;
}

/** Session cookies travel with embedded requests, so changes must come from this site. */
export function sameOrigin(request: Request): boolean {
  if (request.method === 'GET' || request.method === 'HEAD') return true;
  const origin = request.headers.get('origin');
  return !origin || new URL(origin).host === new URL(request.url).host || request.headers.get('sec-fetch-site') === 'same-origin';
}

/** Turns anything unexpected into a plain sentence, and logs the rest. */
export function explain(error: unknown): UserError {
  if (error instanceof UserError) return error;
  const code = getStorageErrorCode(error);
  if (code === 'StorageQuotaExceeded') return new UserError('Picture storage is full, so this picture stays in this browser only. Delete some decks with pictures, then try again.', 507);
  if (code === 'FileTooLarge') return new UserError('This picture is too large. The limit is 10 MB.', 413);
  console.error('[lectern]', error);
  return new UserError('Something went wrong on our side. Your deck is safe in this browser. Try again in a minute.', 500);
}
