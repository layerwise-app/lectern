import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { ProjectStorageRpc } from '~/lib/storage';

/** What the server logic needs from outside, so tests can pass their own. */
export type Deps = {
  // D1 in the app, node:sqlite in the tests.
  db: Pick<DrizzleD1Database, 'select' | 'insert' | 'update' | 'delete'>;
  storage: Pick<ProjectStorageRpc, 'put' | 'get' | 'delete'>;
  secret: string;
  now: () => number;
};

/** An error whose message is written for the person using the app. */
export class UserError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
    this.name = 'UserError';
  }
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** 128 random bits. */
export const randomToken = () => b64(crypto.getRandomValues(new Uint8Array(16)));

export async function sha256(data: string | ArrayBuffer): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const keyFor = (secret: string) => crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

export async function sign(secret: string, value: string): Promise<string> {
  return b64(new Uint8Array(await crypto.subtle.sign('HMAC', await keyFor(secret), new TextEncoder().encode(value))));
}

export async function verify(secret: string, value: string, mac: string): Promise<boolean> {
  if (!/^[\w-]{43}$/.test(mac)) return false;
  const raw = Uint8Array.from(atob(mac.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  return crypto.subtle.verify('HMAC', await keyFor(secret), raw, new TextEncoder().encode(value));
}
