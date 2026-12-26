import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import { user } from '~/db/schema';
import type { StorageObjectBody } from '~/lib/storage';
import type { Deps } from '~/server/deps';
import type { PushInput } from '~/server/decks';

/** A real SQLite database with the project's own migrations, in memory. */
export async function setup() {
  const client = new DatabaseSync(':memory:');
  const db = drizzle({ client });
  await migrate(db, { migrationsFolder: 'drizzle' });
  const files = new Map<string, ArrayBuffer>();
  const clock = { now: Date.UTC(2026, 4, 14, 15) };
  const deps = {
    db: db as unknown as Deps['db'],
    secret: 'test secret',
    now: () => clock.now,
    storage: {
      put: async (key: string, body: ArrayBuffer) => {
        files.set(key, body);
      },
      get: async (key: string) => (files.has(key) ? ({ key, contentType: 'image/png', body: new Blob([files.get(key)!]).stream() } as unknown as StorageObjectBody) : null),
      delete: async (keys: string | string[]) => [keys].flat().forEach((k) => files.delete(k))
    } as unknown as Deps['storage']
  } satisfies Deps;
  for (const id of ['ana', 'ben']) await deps.db.insert(user).values({ id, name: id, email: `${id}@example.com` });
  return { deps, files, clock };
}

let n = 0;
export const push = (o: Partial<PushInput> & { id: string; text: string }): PushInput => ({
  baseRev: 0,
  copyId: `copy-${++n}`,
  device: 'Chrome on Mac',
  folder: '',
  label: '',
  rehearsal: null,
  createdAt: Date.UTC(2026, 4, 1),
  deletedAt: null,
  ...o
});

/** A tiny but real PNG, different for every seed. */
export function png(seed: number, size = 64): ArrayBuffer {
  const b = new Uint8Array(size);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  b[20] = seed & 255;
  b[21] = seed >> 8;
  return b.buffer;
}
