import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Problem } from '~/components/AccountPage';
import { fontsFor, htmlOf, labelOf, motionOf } from '~/components/bench/scenes';
import { PoweredBy } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Field } from '~/components/ui/input';
import { layoutDeck, type PageRef } from '~/engine/layout';
import { parseDeck } from '~/engine/parse';
import type { Deck } from '~/engine/types';
import { countVisit, visitShare } from '~/lib/api.functions';
import { addInfos, pictureStore, setPictureSource } from '~/lib/pictures';
import { cn } from '~/lib/utils';
import { createStage } from '~/player/player.js';
import type { SharedDeck } from '~/server/shares';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/s/$token')({
  loader: ({ params }) => visitShare({ data: { token: params.token.slice(0, 64), peek: true } }),
  staleTime: Infinity,
  // Private: search engines stay out, and links on slides do not carry the address.
  headers: () => ({ 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'cache-control': 'private, no-store' }),
  head: ({ loaderData }) => seo({ title: loaderData?.status === 'ok' ? loaderData.deck.title : 'A shared deck', description: 'Slides shared with Lectern.', noindex: true }),
  component: SharedPage
});

function SharedPage() {
  const { token } = Route.useParams();
  const first = Route.useLoaderData();
  const [deck, setDeck] = useState<SharedDeck | null>(first.status === 'ok' ? first.deck : null);
  useEffect(() => {
    if (first.status === 'ok') void countVisit({ data: { token, grant: first.deck.grant } }).catch(() => undefined);
  }, [token]);
  if (deck) return <Reader deck={deck} token={token} />;
  if (first.status === 'gone')
    return (
      <Plain>
        <h1 className='text-4xl leading-tight'>This link does not open anything.</h1>
        <p className='mt-3 max-w-[46ch] text-muted-foreground'>It was turned off, it ended, or a letter is missing. Ask the person who sent it for a new one.</p>
      </Plain>
    );
  return <Locked token={token} onOpen={setDeck} />;
}

const Plain = ({ children }: { children: React.ReactNode }) => (
  <div className='flex min-h-dvh flex-col'>
    <main className='flex flex-1 flex-col items-start justify-center px-6 sm:px-16'>{children}</main>
    <footer className='border-t px-6 py-4 sm:px-16'>
      <PoweredBy />
    </footer>
  </div>
);

function Locked({ token, onOpen }: { token: string; onOpen: (d: SharedDeck) => void }) {
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    setProblem('');
    try {
      const r = await visitShare({ data: { token, password } });
      if (r.status === 'ok') return onOpen(r.deck);
      setProblem(r.status === 'wait' ? 'Too many wrong passwords. Wait 10 minutes, then try again.' : r.status === 'gone' ? 'This link no longer works.' : 'That is not the password.');
    } catch {
      setProblem('The deck could not be opened. Check your connection.');
    }
    setBusy(false);
  };
  return (
    <Plain>
      <h1 className='text-4xl leading-tight'>This deck has a password.</h1>
      <form
        className='mt-7 flex w-full max-w-sm flex-col gap-4'
        onSubmit={(e) => {
          e.preventDefault();
          void open();
        }}
      >
        <Field label='Password' type='password' autoComplete='off' autoFocus required maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
        <Problem>{problem}</Problem>
        <Button type='submit' look='ink' size='lg' disabled={busy} className='self-start'>
          {busy ? 'Opening' : 'Open the deck'}
        </Button>
      </form>
    </Plain>
  );
}

function Reader({ deck: shared, token }: { deck: SharedDeck; token: string }) {
  const [phone, setPhone] = useState<boolean | null>(null);
  const infos = pictureStore.use((p) => p.infos);
  useEffect(() => {
    setPictureSource((hash) => `/api/shared/${token}/${hash}?grant=${encodeURIComponent(shared.grant)}`);
    addInfos(Object.fromEntries(shared.pictures.map((p) => [p.hash, { w: p.w, h: p.h, lum: p.lum }])));
    // A tall screen gets the deck set again for a tall screen.
    const m = matchMedia('(max-width: 700px) and (orientation: portrait)');
    const set = () => setPhone(m.matches);
    set();
    m.addEventListener('change', set);
    return () => m.removeEventListener('change', set);
  }, [token, shared]);
  const { deck, pages } = useMemo(() => {
    const d = parseDeck(shared.text);
    const deck: Deck = phone ? { ...d, meta: { ...d.meta, format: '9:16' } } : d;
    return { deck, pages: layoutDeck(shared.text, infos, deck) };
  }, [shared.text, phone, infos]);
  useEffect(() => void fontsFor(deck.meta), [deck]);
  return (
    <div className='flex h-dvh flex-col bg-lectern text-background [--ring:var(--live)]'>
      <h1 className='sr-only'>{shared.title}</h1>
      {phone === null ? <div className='flex-1' /> : phone ? <Scroll deck={deck} pages={pages} title={shared.title} /> : <Turn deck={deck} pages={pages} title={shared.title} />}
    </div>
  );
}

const btn = 'inline-flex min-h-10 items-center px-3 text-sm font-semibold hover:bg-background/14 disabled:opacity-40';

/** On a computer: 1 slide at a time, with the same motion as in the room. */
function Turn({ deck, pages, title }: { deck: Deck; pages: PageRef[]; title: string }) {
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<ReturnType<typeof createStage> | null>(null);
  const version = pictureStore.use((p) => p.version);
  const go = (n: number) => setAt((v) => Math.max(0, Math.min(pages.length - 1, n < 0 ? v - 1 : v + 1)));
  useEffect(() => {
    const s = pages[0]!.scene;
    stage.current = createStage(box.current!, { w: s.w, h: s.h, motion: motionOf(deck.meta), reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, html: (i) => htmlOf(pages[i]!.scene, labelOf(deck.slides[pages[i]!.slide]!, deck.slides.length), false, true) });
    stage.current.go(Math.min(at, pages.length - 1), { instant: true });
    return () => stage.current?.destroy();
  }, [deck, pages]);
  useEffect(() => void (stage.current && stage.current.index !== at && stage.current.go(at)), [at]);
  useEffect(() => stage.current?.refresh(), [version]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest('button, a') && (e.key === 'Enter' || e.key === ' ')) return;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) go(1);
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) go(-1);
      else if (e.key === 'Home') setAt(0);
      else if (e.key === 'End') setAt(pages.length - 1);
      else if (e.key === 'f' || e.key === 'F') void full();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [pages]);
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : root.current!.requestFullscreen()).catch(() => undefined);
  const start = useRef(0);
  return (
    <div ref={root} className='flex min-h-0 flex-1 flex-col bg-lectern'>
      <main
        className='relative min-h-0 flex-1 touch-pan-y'
        onPointerDown={(e) => (start.current = e.clientX)}
        onPointerUp={(e) => {
          if ((e.target as HTMLElement).closest('a')) return;
          const dx = e.clientX - start.current;
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
          else if (Math.abs(dx) < 10) go(e.clientX < e.currentTarget.clientWidth / 3 ? -1 : 1);
        }}
      >
        <div ref={box} className='absolute inset-0' />
      </main>
      <footer className='flex items-center gap-2 border-t border-lectern-rule px-4 py-1.5'>
        <span className='min-w-0 truncate text-sm'>{title}</span>
        <span className='mx-auto flex items-center'>
          <button type='button' className={btn} aria-label='Slide before' disabled={at === 0} onClick={() => go(-1)}>
            ←
          </button>
          <span className='min-w-16 text-center font-mono text-xs' role='status'>
            {pages[at]!.slide + 1} / {deck.slides.length}
          </span>
          <button type='button' className={btn} aria-label='Next slide' disabled={at === pages.length - 1} onClick={() => go(1)}>
            →
          </button>
        </span>
        <button type='button' className={btn} onClick={() => void full()}>
          Full screen
        </button>
        <PoweredBy dark className='ml-2 max-md:hidden' />
      </footer>
    </div>
  );
}

/** On a phone: every slide set for the tall screen, 1 under the other. */
function Scroll({ deck, pages, title }: { deck: Deck; pages: PageRef[]; title: string }) {
  const [w, setW] = useState(0);
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const version = pictureStore.use((p) => p.version);
  useEffect(() => {
    const ro = new ResizeObserver(() => setW(list.current!.clientWidth));
    ro.observe(list.current!);
    return () => ro.disconnect();
  }, []);
  const s = pages[0]!.scene;
  const k = w / s.w;
  const h = s.h * k;
  return (
    <>
      <header className='flex items-center justify-between gap-4 border-b border-lectern-rule px-4 py-2 text-sm'>
        <span className='min-w-0 truncate'>{title}</span>
        <span className='shrink-0 font-mono text-xs' role='status'>
          {pages[at]!.slide + 1} / {deck.slides.length}
        </span>
      </header>
      <main ref={list} className='min-h-0 flex-1 overflow-y-auto overscroll-contain' tabIndex={0} aria-label='Slides' onScroll={(e) => h && setAt(Math.max(0, Math.min(pages.length - 1, Math.round(e.currentTarget.scrollTop / (h + 8)))))}>
        {w > 0 &&
          pages.map((p, i) => (
            <section key={i} className='relative mb-2 overflow-hidden' style={{ height: h }}>
              {Math.abs(i - at) < 4 && <div data-v={version} className='absolute top-0 left-0 origin-top-left' style={{ transform: `scale(${k})`, width: s.w, height: s.h }} dangerouslySetInnerHTML={{ __html: htmlOf(p.scene, labelOf(deck.slides[p.slide]!, deck.slides.length), false, true) }} />}
            </section>
          ))}
        <footer className={cn('px-4 py-8')}>
          <PoweredBy dark />
        </footer>
      </main>
    </>
  );
}
