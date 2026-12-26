import { beforeEach, describe, expect, it } from 'vitest';
import { limits } from '~/lib/limits';
import { parseDeck } from '~/engine/parse';
import trains from '~/samples/slower-trains.md?raw';
import { pushDeck } from '~/server/decks';
import { sha256 } from '~/server/deps';
import { putPicture } from '~/server/pictures';
import { claimRemote, endRemote, readRemote, startRemote, syncTalk } from '~/server/remotes';
import { getShare, openShare, setShare, sharedPicture } from '~/server/shares';
import { png, push, setup } from './setup';

let t: Awaited<ReturnType<typeof setup>>;
let shown = '';
let hidden = '';
const SECRET = 'Pause before the punch line';

beforeEach(async () => {
  t = await setup();
  const add = async (seed: number) => {
    const bytes = png(seed);
    const hash = (await sha256(bytes)).slice(0, 32);
    await putPicture(t.deps, 'ana', { hash, bytes, width: 4, height: 3, lum: '' });
    return hash;
  };
  shown = await add(1);
  hidden = await add(2);
  const text = `---\ntitle: Talk\nminutes: 20\n---\n\n# Hello\n\n[time: 1:30]\n![x](pic:${shown})\n\nNotes\n${SECRET}\n![y](pic:${hidden})\n\n---\n\n# Bye\n\nnotes:\n${SECRET} again`;
  await pushDeck(t.deps, 'ana', push({ id: 'talk', text }));
});

const link = (o: object = {}) => setShare(t.deps, 'ana', { deckId: 'talk', ...o });

describe('notes', () => {
  it('never reach a shared link, nor do planned times or pictures in the notes', async () => {
    const { token } = await link();
    const r = await openShare(t.deps, token);
    const all = JSON.stringify(r);
    expect(all).toContain('# Hello');
    for (const s of [SECRET, 'notes', 'Notes', '1:30', 'minutes', hidden, 'ana', 'example.com']) expect(all).not.toContain(s);
    expect(await sharedPicture(t.deps, token, shown, '')).not.toBeNull();
    expect(await sharedPicture(t.deps, token, hidden, '')).toBeNull();
  });

  it('are gone from the full sample deck too', async () => {
    await pushDeck(t.deps, 'ana', push({ id: 'trains', text: trains }));
    const { token } = await link({ deckId: 'trains' });
    const r = await openShare(t.deps, token);
    const text = r.status === 'ok' ? r.deck.text : '';
    const notes = parseDeck(trains).slides.flatMap((s) => s.notes.split('\n')).filter((l) => l.trim().length > 20);
    expect(notes.length).toBeGreaterThan(0);
    expect(parseDeck(text).slides).toHaveLength(parseDeck(trains).slides.length);
    expect(text).not.toMatch(/^notes/im);
    for (const line of notes) expect(text).not.toContain(line.trim());
  });
});

describe('links', () => {
  it('have 128 random bits', async () => {
    const { token } = await link();
    expect(token).toMatch(/^[\w-]{22}$/);
    expect((await link({ renew: true })).token).not.toBe(token);
    expect(await openShare(t.deps, token)).toEqual({ status: 'gone' });
  });

  it('can be turned off, and end on their date', async () => {
    const { token } = await link({ expiresAt: t.clock.now + 1000 });
    expect((await openShare(t.deps, token)).status).toBe('ok');
    t.clock.now += 1000;
    expect(await openShare(t.deps, token)).toEqual({ status: 'gone' });
    expect(await sharedPicture(t.deps, token, shown, '')).toBeNull();
    await link({ expiresAt: null });
    expect((await openShare(t.deps, token)).status).toBe('ok');
    await link({ active: false });
    expect(await openShare(t.deps, token)).toEqual({ status: 'gone' });
    expect(await sharedPicture(t.deps, token, shown, '')).toBeNull();
  });

  it('ask for the password before anything else', async () => {
    const { token } = await link({ password: 'slow train' });
    expect(await openShare(t.deps, token)).toEqual({ status: 'password', wrong: false });
    expect(await openShare(t.deps, token, { password: 'fast train' })).toEqual({ status: 'password', wrong: true });
    expect(await sharedPicture(t.deps, token, shown, '')).toBeNull();
    const r = await openShare(t.deps, token, { password: 'slow train' });
    if (r.status !== 'ok') throw new Error('should open');
    expect(await sharedPicture(t.deps, token, shown, r.deck.grant)).not.toBeNull();
    expect((await openShare(t.deps, token, { grant: r.deck.grant })).status).toBe('ok');
    // A forged, late, or outdated grant opens nothing.
    expect(await sharedPicture(t.deps, token, shown, r.deck.grant.replace(/^\d/, '9'))).toBeNull();
    await link({ password: 'new password' });
    expect((await openShare(t.deps, token, { grant: r.deck.grant })).status).toBe('password');
  });

  it('rest after too many wrong passwords', async () => {
    const { token } = await link({ password: 'slow train' });
    for (let i = 0; i < limits.shareTries; i++) expect((await openShare(t.deps, token, { password: `${i}` })).status).toBe('password');
    expect(await openShare(t.deps, token, { password: 'slow train' })).toEqual({ status: 'wait' });
    t.clock.now += 601_000;
    expect((await openShare(t.deps, token, { password: 'slow train' })).status).toBe('ok');
  });

  it('count their openings', async () => {
    const { token } = await link();
    await openShare(t.deps, token);
    await openShare(t.deps, token);
    expect((await getShare(t.deps, 'ana', 'talk'))?.opens).toBe(2);
  });

  it('belong to the deck’s owner alone', async () => {
    await link();
    expect(await getShare(t.deps, 'ben', 'talk')).toBeNull();
    await expect(setShare(t.deps, 'ben', { deckId: 'talk' })).rejects.toThrow('Save this deck');
  });

  it('stop when the deck is in the trash', async () => {
    const { token } = await link();
    await pushDeck(t.deps, 'ana', push({ id: 'talk', baseRev: 1, text: '# x', deletedAt: t.clock.now }));
    expect(await openShare(t.deps, token)).toEqual({ status: 'gone' });
  });
});

describe('the phone remote', () => {
  const state = { index: 0, black: false, elapsed: 0, running: true, behind: null };
  const start = () => startRemote(t.deps, 'ana', { title: 'Talk', slides: [{ title: 'Hello', notes: SECRET }] }, state);

  it('lets a code in once', async () => {
    const { code } = await start();
    const tries = await Promise.all([claimRemote(t.deps, code), claimRemote(t.deps, code), claimRemote(t.deps, code)]);
    expect(tries.filter(Boolean)).toHaveLength(1);
    expect(await claimRemote(t.deps, code)).toBeNull();
  });

  it('carries a wish to the screen and the slide back', async () => {
    const { id, code } = await start();
    const phone = (await claimRemote(t.deps, code))!;
    expect(phone.script.slides[0]!.notes).toBe(SECRET);
    await readRemote(t.deps, phone.key, { index: 3 });
    expect(await syncTalk(t.deps, 'ana', id)).toMatchObject({ joined: true, wish: { index: 3 }, seq: 1 });
    await syncTalk(t.deps, 'ana', id, { ...state, index: 3 });
    expect((await readRemote(t.deps, phone.key))?.state.index).toBe(3);
  });

  it('ends with the talk', async () => {
    const { id, code } = await start();
    const phone = (await claimRemote(t.deps, code))!;
    await endRemote(t.deps, 'ben', id);
    expect(await readRemote(t.deps, phone.key)).not.toBeNull();
    expect(await syncTalk(t.deps, 'ben', id)).toBeNull();
    await endRemote(t.deps, 'ana', id);
    expect(await readRemote(t.deps, phone.key, { index: 1 })).toBeNull();
    const late = await start();
    t.clock.now += limits.remoteHours * 3600_000 + 1;
    expect(await claimRemote(t.deps, late.code)).toBeNull();
  });
});
