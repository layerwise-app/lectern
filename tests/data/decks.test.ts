import { beforeEach, describe, expect, it } from 'vitest';
import { limits } from '~/lib/limits';
import { listDecks, pullDecks, pushDeck, removeDeck } from '~/server/decks';
import { sha256 } from '~/server/deps';
import { getPicture, pictureMeta, putPicture } from '~/server/pictures';
import { png, push, setup } from './setup';

let t: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  t = await setup();
});

const all = async (user: string) => pullDecks(t.deps, user, (await listDecks(t.deps, user)).map((d) => d.id));

const keep = async (user: string, seed: number, size?: number) => {
  const bytes = png(seed, size);
  const hash = (await sha256(bytes)).slice(0, 32);
  await putPicture(t.deps, user, { hash, bytes, width: 10, height: 10, lum: '' });
  return hash;
};

describe('accounts stay apart', () => {
  it('never lists, reads, changes, or deletes another account’s decks', async () => {
    await pushDeck(t.deps, 'ana', push({ id: 'talk', text: '# Private to Ana' }));
    expect(await listDecks(t.deps, 'ben')).toEqual([]);
    expect(await pullDecks(t.deps, 'ben', ['talk'])).toEqual([]);
    // The same ID in another account is another deck.
    const r = await pushDeck(t.deps, 'ben', push({ id: 'talk', text: '# Ben was here', baseRev: 1 }));
    expect(r.status).toBe('saved');
    await removeDeck(t.deps, 'ben', 'talk');
    expect((await all('ana')).map((d) => d.text)).toEqual(['# Private to Ana']);
  });

  it('never reads another account’s pictures', async () => {
    const hash = await keep('ana', 1);
    expect(await getPicture(t.deps, 'ana', hash)).not.toBeNull();
    expect(await getPicture(t.deps, 'ben', hash)).toBeNull();
    expect(await pictureMeta(t.deps, 'ben', [hash])).toEqual([]);
  });
});

describe('the same deck on 2 devices', () => {
  it('keeps both versions and names the second one', async () => {
    await pushDeck(t.deps, 'ana', push({ id: 'talk', text: '# Start' }));
    const laptop = await pushDeck(t.deps, 'ana', push({ id: 'talk', baseRev: 1, text: '# From the laptop' }));
    expect(laptop).toEqual({ status: 'saved', rev: 2 });
    const phone = push({ id: 'talk', baseRev: 1, text: '# From the phone', device: 'Safari on iPhone', copyId: 'second' });
    const r = await pushDeck(t.deps, 'ana', phone);
    expect(r).toMatchObject({ status: 'conflict', current: { id: 'talk', text: '# From the laptop', rev: 2 }, copy: { id: 'second', text: '# From the phone' } });
    if (r.status === 'conflict') expect(r.copy.label).toBe('From Safari on iPhone, May 14, 2026 at 3:00 PM UTC');
    // A repeated request after a lost answer adds nothing.
    await pushDeck(t.deps, 'ana', phone);
    expect((await all('ana')).map((d) => d.text).sort()).toEqual(['# From the laptop', '# From the phone']);
  });

  it('does not call the same words a conflict', async () => {
    await pushDeck(t.deps, 'ana', push({ id: 'talk', text: '# Same' }));
    expect(await pushDeck(t.deps, 'ana', push({ id: 'talk', baseRev: 0, text: '# Same' }))).toEqual({ status: 'saved', rev: 1 });
    expect(await pushDeck(t.deps, 'ana', push({ id: 'talk', baseRev: 0, text: '# Same', folder: 'Work' }))).toEqual({ status: 'saved', rev: 2 });
  });

  it('keeps changes to a deck that was deleted elsewhere', async () => {
    await pushDeck(t.deps, 'ana', push({ id: 'talk', text: '# Start' }));
    await removeDeck(t.deps, 'ana', 'talk');
    expect(await pushDeck(t.deps, 'ana', push({ id: 'talk', baseRev: 1, text: '# Still writing' }))).toEqual({ status: 'saved', rev: 1 });
  });

  it('keeps the second version even in a full account', async () => {
    for (let i = 0; i < limits.decks; i++) await pushDeck(t.deps, 'ana', push({ id: `d${i}`, text: `# ${i}` }));
    await pushDeck(t.deps, 'ana', push({ id: 'd0', baseRev: 1, text: '# A' }));
    expect((await pushDeck(t.deps, 'ana', push({ id: 'd0', baseRev: 1, text: '# B' }))).status).toBe('conflict');
    expect(await listDecks(t.deps, 'ana')).toHaveLength(limits.decks + 1);
  });
});

describe('moving in', () => {
  it('brings the browser’s decks once, however often it asks', async () => {
    const local = ['one', 'two', 'three'].map((id) => push({ id, text: `# ${id}` }));
    // 2 tabs, both signed in at the same moment, and 1 retry.
    await Promise.all([...local, ...local].map((p) => pushDeck(t.deps, 'ana', p)));
    for (const p of local) await pushDeck(t.deps, 'ana', p);
    expect((await all('ana')).map((d) => d.text).sort()).toEqual(['# one', '# three', '# two']);
  });
});

describe('limits', () => {
  it('stops at 100 decks with a clear message', async () => {
    for (let i = 0; i < limits.decks; i++) await pushDeck(t.deps, 'ana', push({ id: `d${i}`, text: `# ${i}` }));
    await expect(pushDeck(t.deps, 'ana', push({ id: 'more', text: '# More' }))).rejects.toThrow('it keeps 100 decks');
  });

  it('stops at 150 slides in a deck', async () => {
    const slides = (n: number) => Array.from({ length: n }, (_, i) => `# ${i}`).join('\n---\n');
    expect((await pushDeck(t.deps, 'ana', push({ id: 'ok', text: slides(150) }))).status).toBe('saved');
    await expect(pushDeck(t.deps, 'ana', push({ id: 'big', text: slides(151) }))).rejects.toThrow('151 slides');
  });

  it('stops pictures over 10 MB, and files that only claim to be pictures', async () => {
    await expect(keep('ana', 1, limits.pictureBytes + 1)).rejects.toThrow('The limit is 10 MB');
    const bytes = new TextEncoder().encode('<svg onload="alert(1)"></svg> and more').buffer as ArrayBuffer;
    await expect(putPicture(t.deps, 'ana', { hash: (await sha256(bytes)).slice(0, 32), bytes, width: 1, height: 1, lum: '' })).rejects.toThrow('not a picture');
    await expect(putPicture(t.deps, 'ana', { hash: '0'.repeat(32), bytes: png(1), width: 1, height: 1, lum: '' })).rejects.toThrow('changed on its way');
  });

  it('stops at 200 MB for each account, also for uploads at the same moment', async () => {
    for (let i = 0; i < 19; i++) await keep('ana', i, 10 * 1024 * 1024);
    const r = await Promise.allSettled([keep('ana', 100, 10 * 1024 * 1024), keep('ana', 101, 10 * 1024 * 1024)]);
    expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(t.files.size).toBe(20);
    await keep('ben', 500);
  });
});

describe('the trash', () => {
  it('is emptied after 30 days, with the pictures only that deck used', async () => {
    const gone = await keep('ana', 1);
    const shared = await keep('ana', 2);
    const text = `![a](pic:${gone})\n\n![b](pic:${shared})`;
    await pushDeck(t.deps, 'ana', push({ id: 'old', text, deletedAt: t.clock.now }));
    await pushDeck(t.deps, 'ana', push({ id: 'kept', text: `![b](pic:${shared})` }));
    t.clock.now += 29 * 86400_000;
    expect(await listDecks(t.deps, 'ana')).toHaveLength(2);
    t.clock.now += 2 * 86400_000;
    expect((await listDecks(t.deps, 'ana')).map((d) => d.id)).toEqual(['kept']);
    expect(await getPicture(t.deps, 'ana', gone)).toBeNull();
    expect(await getPicture(t.deps, 'ana', shared)).not.toBeNull();
  });
});
