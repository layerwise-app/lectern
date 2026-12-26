import { type PointerEvent as RPointer, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '~/components/ui/button';
import { apply, parseDeck, setDirective } from '~/engine/parse';
import { clock, slideName } from '~/lib/clock';
import { desk, edit } from '~/lib/desk';
import { pictureStore } from '~/lib/pictures';
import { changeDeck } from '~/lib/shelf';
import { me } from '~/lib/sync';
import { cn } from '~/lib/utils';
import { createStage } from '~/player/player.js';
import { fontsFor, htmlOf, labelOf, motionOf } from '../bench/scenes';
import { Lectern } from './Lectern';
import { PhonePanel } from './PhonePanel';
import { createSession, elapsed, type Session } from './session';

type Props = { text: string; deckId: string; from: number; rehearse: boolean; onEnd: () => void };

export function Room(props: Props) {
  const [session, setSession] = useState<Session | null>(null);
  const [run, setRun] = useState(0);
  useEffect(() => {
    const s = createSession(props.text, run ? 0 : props.from, props.rehearse, () => !!me.get().user);
    s.warm();
    setSession(s);
    // Keeps the screen on for as long as the talk lasts.
    let lock: { release: () => Promise<void> } | null = null;
    const hold = () => document.visibilityState === 'visible' && navigator.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => undefined);
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      s.close();
      document.removeEventListener('visibilitychange', hold);
      void lock?.release().catch(() => undefined);
    };
  }, [run]);
  if (!session) return <div className='fixed inset-0 bg-stage' />;
  return <Live key={run} {...props} session={session} onAgain={() => setRun(run + 1)} />;
}

function Live({ session, deckId, rehearse, onEnd, onAgain }: Props & { session: Session; onAgain: () => void }) {
  const { deck, pages, plan, wish, store } = session;
  const talk = store.use((t) => t);
  const [typed, setTyped] = useState('');
  const [spot, setSpot] = useState(false);
  const [pen, setPen] = useState(false);
  const [notes, setNotes] = useState(false);
  const [phone, setPhone] = useState(false);
  const typing = useRef(0);

  const leave = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    onEnd();
  };
  useEffect(() => {
    if (!talk.ended) return;
    if (rehearse) void changeDeck(deckId, { rehearsal: talk.spent.map((v) => Math.round(v / 1000)) });
    else leave();
  }, [talk.ended]);

  const full = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => undefined);

  const digits = useRef('');
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (talk.ended || e.metaKey || e.ctrlKey || e.altKey) return;
      const on = e.target as HTMLElement;
      const press = on.closest('button, a, input') && (e.key === 'Enter' || e.key === ' ');
      if (/^\d$/.test(e.key)) {
        digits.current = (digits.current + e.key).slice(-3);
        setTyped(digits.current);
        clearTimeout(typing.current);
        typing.current = window.setTimeout(() => ((digits.current = ''), setTyped('')), 2500);
        return;
      }
      if (e.key === 'Enter' && digits.current) {
        const n = Number(digits.current) - 1;
        const page = pages.findIndex((p) => p.slide === Math.min(n, deck.slides.length - 1));
        if (n >= 0 && page >= 0) wish({ type: 'go', page });
        digits.current = '';
        setTyped('');
        e.preventDefault();
        return;
      }
      if (press) return;
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
        case 'PageDown':
        case ' ':
        case 'Enter':
          wish({ type: 'next' });
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
        case 'PageUp':
        case 'Backspace':
          wish({ type: 'back' });
          break;
        case 'Home':
          wish({ type: 'go', page: 0 });
          break;
        case 'End':
          wish({ type: 'go', page: pages.length - 1 });
          break;
        case 'b':
        case 'B':
        case '.':
          wish({ type: 'black' });
          break;
        case 'l':
        case 'L':
          setSpot((v) => !v);
          setPen(false);
          break;
        case 'd':
        case 'D':
          setPen((v) => !v);
          setSpot(false);
          break;
        case 'n':
        case 'N':
          setNotes((v) => !v);
          break;
        case 's':
        case 'S':
          void second();
          break;
        case 'f':
        case 'F':
          void full();
          break;
        case 'Escape':
          if (typed) {
            digits.current = '';
            setTyped('');
          } else if (pen || spot) {
            setPen(false);
            setSpot(false);
          } else wish({ type: 'end' });
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [talk.ended, typed, pen, spot]);

  if (rehearse)
    return (
      <div className='fixed inset-0 z-40'>
        {talk.ended ? <Results session={session} onAgain={onAgain} onEnd={leave} /> : <Lectern deck={deck} pages={pages} plan={plan} talk={talk} wish={wish} rehearse />}
        {typed && <Typed value={typed} />}
      </div>
    );
  return (
    <div className='fixed inset-0 z-40 flex flex-col bg-stage'>
      <Screen session={session} spot={spot} pen={pen} onWish={wish}>
        {typed && <Typed value={typed} />}
        <Controls session={session} pen={pen} spot={spot} notes={notes} onPen={() => (setPen(!pen), setSpot(false))} onSpot={() => (setSpot(!spot), setPen(false))} onNotes={() => setNotes(!notes)} onPhone={() => (setPhone(!phone), !phone && talk.phone.status === 'off' && wish({ type: 'phone', on: true }))} onFull={() => void full()} />
        {phone && <PhonePanel phone={talk.phone} wish={wish} onClose={() => setPhone(false)} />}
      </Screen>
      {notes && (
        <section aria-label='Notes' className='max-h-[30dvh] shrink-0 overflow-y-auto border-t border-lectern-rule bg-lectern px-6 py-4 text-xl leading-snug whitespace-pre-line text-background'>
          {deck.slides[pages[talk.page]!.slide]!.notes || 'No notes for this slide.'}
        </section>
      )}
      <p className='sr-only' role='status'>
        Slide {pages[talk.page]!.slide + 1} of {deck.slides.length}: {slideName(deck.slides[pages[talk.page]!.slide])}
      </p>
    </div>
  );
}

type Screens = { screens: (Screen & { availLeft: number; availTop: number; isInternal: boolean })[]; currentScreen: Screen & { availLeft: number; availTop: number } };

/**
 * Opens the speaker's window. With 2 screens, and the person's permission,
 * the slides go to the other screen and the notes stay on this one.
 */
export async function second(): Promise<void> {
  const w = window as unknown as { getScreenDetails?: () => Promise<Screens> };
  const extended = (screen as unknown as { isExtended?: boolean }).isExtended;
  let place = 'width=1180,height=760';
  if (extended && w.getScreenDetails) {
    try {
      const d = await w.getScreenDetails();
      const here = d.currentScreen;
      const other = d.screens.find((s) => s.availLeft !== here.availLeft || s.availTop !== here.availTop);
      if (other) {
        await document.documentElement.requestFullscreen({ screen: other, navigationUI: 'hide' } as FullscreenOptions).catch(() => undefined);
        place = `left=${here.availLeft + 40},top=${here.availTop + 40},width=${Math.min(1400, here.availWidth - 80)},height=${Math.min(900, here.availHeight - 80)}`;
      }
    } catch {
      // Not allowed; the window opens here and can be moved by hand.
    }
  }
  window.open('/lectern', 'lectern-speaker', `popup,${place}`);
}

const Typed = ({ value }: { value: string }) => (
  <div className='pointer-events-none absolute bottom-6 left-6 z-30 bg-background px-5 py-3 text-foreground' role='status'>
    <span className='text-4xl font-semibold tabular-nums'>{value}</span>
    <span className='tag ml-3'>Return to go there</span>
  </div>
);

function Screen({ session, spot, pen, onWish, children }: { session: Session; spot: boolean; pen: boolean; onWish: Session['wish']; children: React.ReactNode }) {
  const { deck, pages, store } = session;
  const page = store.use((t) => t.page);
  const black = store.use((t) => t.black);
  const version = pictureStore.use((p) => p.version);
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<ReturnType<typeof createStage> | null>(null);
  const light = useRef<HTMLDivElement>(null);
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    const s = pages[0]!.scene;
    const st = createStage(box.current!, { w: s.w, h: s.h, motion: motionOf(deck.meta), reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, html: (i) => htmlOf(pages[i]!.scene, labelOf(deck.slides[pages[i]!.slide]!, deck.slides.length)) });
    stage.current = st;
    st.go(store.get().page, { instant: true });
    void fontsFor(deck.meta).then(() => st.refresh());
    return () => st.destroy();
  }, [session]);
  useEffect(() => void (stage.current && stage.current.index !== page && stage.current.go(page)), [page]);
  useEffect(() => stage.current?.refresh(), [version]);

  const timer = useRef(0);
  const wake = () => {
    setIdle(false);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setIdle(true), 2200);
  };
  useEffect(() => {
    wake();
    window.addEventListener('focusin', wake);
    return () => (window.removeEventListener('focusin', wake), clearTimeout(timer.current));
  }, []);

  const touch = useRef<{ x: number; y: number } | null>(null);
  const aim = (e: RPointer) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (light.current) light.current.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`;
  };
  return (
    <div
      className={cn('relative min-h-0 flex-1 touch-none overflow-hidden select-none', idle && !pen && 'cursor-none')}
      data-idle={idle || undefined}
      onPointerMove={(e) => {
        wake();
        aim(e);
      }}
      onPointerDown={(e) => {
        aim(e);
        if ((e.target as HTMLElement).closest('button, aside, a, canvas')) return;
        touch.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const t = touch.current;
        touch.current = null;
        if (!t) return;
        const dx = e.clientX - t.x;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - t.y)) return onWish({ type: dx < 0 ? 'next' : 'back' });
        if (Math.abs(dx) > 12 || Math.abs(e.clientY - t.y) > 12) return;
        // A tap on the left third goes back, like turning a page.
        onWish({ type: e.clientX < e.currentTarget.clientWidth / 3 && e.pointerType !== 'mouse' ? 'back' : 'next' });
      }}
    >
      <div ref={box} className='absolute inset-0' data-room='' />
      {spot && (
        <div className='pointer-events-none absolute inset-0 z-10 overflow-hidden'>
          <div ref={light} className='absolute top-0 left-0' style={{ transform: 'translate(50vw, 50vh)' }}>
            <div className='absolute size-[300vmax] -translate-x-1/2 -translate-y-1/2' style={{ background: 'radial-gradient(circle at center, transparent 0, transparent 14vmin, rgb(0 0 0 / .78) 15vmin)' }} />
          </div>
        </div>
      )}
      {pen && <Pen key={page} color='#ff3b14' />}
      <div className={cn('absolute inset-0 z-20 bg-black transition-opacity duration-200', black ? 'opacity-100' : 'pointer-events-none opacity-0')} />
      {children}
    </div>
  );
}

/** Drawing over a slide. The next slide starts clean. */
function Pen({ color }: { color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const c = ref.current!;
    const k = devicePixelRatio || 1;
    c.width = c.clientWidth * k;
    c.height = c.clientHeight * k;
    const g = c.getContext('2d')!;
    g.scale(k, k);
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = color;
    g.lineWidth = Math.max(4, c.clientWidth / 260);
  }, [color]);
  const draw = (e: RPointer<HTMLCanvasElement>) => {
    if (!last.current) return;
    const g = ref.current!.getContext('2d')!;
    const r = ref.current!.getBoundingClientRect();
    for (const p of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) {
      const x = p.clientX - r.left;
      const y = p.clientY - r.top;
      g.beginPath();
      g.moveTo(last.current.x, last.current.y);
      g.lineTo(x, y);
      g.stroke();
      last.current = { x, y };
    }
  };
  return (
    <canvas
      ref={ref}
      aria-label='Drawing on the slide'
      className='absolute inset-0 z-10 h-full w-full cursor-crosshair touch-none'
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        last.current = { x: e.clientX - r.left, y: e.clientY - r.top };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={draw}
      onPointerUp={() => (last.current = null)}
      onPointerCancel={() => (last.current = null)}
    />
  );
}

function Controls({ session, pen, spot, notes, onPen, onSpot, onNotes, onPhone, onFull }: { session: Session; pen: boolean; spot: boolean; notes: boolean; onPen: () => void; onSpot: () => void; onNotes: () => void; onPhone: () => void; onFull: () => void }) {
  const { store, pages, deck, wish } = session;
  const t = store.use((x) => x);
  const b = 'inline-flex min-h-10 items-center px-3 text-sm font-semibold whitespace-nowrap hover:bg-background/14 aria-pressed:bg-background aria-pressed:text-lectern disabled:opacity-40';
  return (
    <div className='no-bar absolute right-4 bottom-4 z-30 flex max-w-[calc(100%-2rem)] items-center overflow-x-auto border border-lectern-rule bg-lectern text-background transition-opacity duration-150 [--ring:var(--live)] in-data-[idle]:pointer-events-none in-data-[idle]:opacity-0 focus-within:pointer-events-auto focus-within:opacity-100'>
      <button type='button' className={b} aria-label='Slide before' disabled={t.page === 0} onClick={() => wish({ type: 'back' })}>
        ←
      </button>
      <span className='px-1 font-mono text-xs whitespace-nowrap'>
        {pages[t.page]!.slide + 1} / {deck.slides.length}
      </span>
      <button type='button' className={b} aria-label='Next slide' disabled={t.page === t.pages - 1} onClick={() => wish({ type: 'next' })}>
        →
      </button>
      <button type='button' className={cn(b, 'border-l border-lectern-rule max-md:hidden')} onClick={() => void second()}>
        {t.second ? 'Speaker window is open' : 'Speaker window'}
      </button>
      <button type='button' className={cn(b, 'max-md:hidden')} onClick={onPhone}>
        Phone
      </button>
      <button type='button' className={b} aria-pressed={notes} onClick={onNotes}>
        Notes
      </button>
      <button type='button' className={cn(b, 'max-sm:hidden')} aria-pressed={spot} onClick={onSpot}>
        Spotlight
      </button>
      <button type='button' className={b} aria-pressed={pen} onClick={onPen}>
        Draw
      </button>
      <button type='button' className={cn(b, 'max-md:hidden')} onClick={onFull}>
        Full screen
      </button>
      <button type='button' className={cn(b, 'border-l border-lectern-rule')} onClick={() => wish({ type: 'end' })}>
        End
      </button>
    </div>
  );
}

/** After a rehearsal: what each slide took, next to its plan. */
function Results({ session, onAgain, onEnd }: { session: Session; onAgain: () => void; onEnd: () => void }) {
  const { deck, plan, store } = session;
  const t = store.get();
  const took = t.spent.map((v) => v / 1000);
  const most = Math.max(1, ...took, ...plan);
  const total = elapsed(t) / 1000;
  const whole = plan.reduce((a, b) => a + b, 0);
  const seen = took.filter((v) => v >= 1).length;
  const worst = useMemo(() => took.map((v, i) => ({ i, d: v - plan[i]! })).sort((a, b) => b.d - a.d)[0]!, []);
  const use = () => {
    // 1 change to the outline, so 1 undo takes it back.
    let text = desk.get().text;
    const before = text;
    deck.slides.forEach((_, i) => {
      if (took[i]! < 1) return;
      const s = parseDeck(text).slides[i];
      if (s) text = apply(text, setDirective(text, s, 'time', clock(took[i]!)));
    });
    edit([{ from: 0, to: before.length, insert: text }]);
    onEnd();
  };
  return (
    <div className='h-full overflow-y-auto bg-background'>
      <div className='mx-auto max-w-3xl px-6 py-12 max-sm:px-4 max-sm:py-8'>
        <h1 className='text-4xl leading-none'>{clock(total)}</h1>
        <p className='mt-3 text-lg text-pretty'>
          The plan was {clock(whole)}.{' '}
          {seen < deck.slides.length ? `You reached ${seen} of ${deck.slides.length} slides.` : Math.abs(total - whole) < 15 ? 'You are on time.' : `You were ${clock(Math.abs(total - whole))} ${total > whole ? 'over' : 'under'}.`}
          {worst.d > 10 ? ` Slide ${worst.i + 1} ran the longest over its plan.` : ''}
        </p>
        <div className='mt-6 flex flex-wrap gap-3'>
          <Button look='live' onClick={use}>
            Use these times as the plan
          </Button>
          <Button onClick={onAgain}>Rehearse again</Button>
          <Button look='quiet' onClick={onEnd}>
            Back to writing
          </Button>
        </div>
        <table className='mt-9 w-full text-sm'>
          <thead className='tag text-left'>
            <tr>
              <th className='pb-2 font-normal'>Slide</th>
              <th className='w-2/5 pb-2 font-normal max-sm:hidden'>
                <span className='mr-3'>
                  <i className='mr-1.5 inline-block h-2 w-3 bg-accent' />
                  Took
                </span>
                <span>
                  <i className='mr-1.5 inline-block h-3 w-0.5 bg-foreground align-[-2px]' />
                  Plan
                </span>
              </th>
              <th className='pb-2 text-right font-normal'>Took</th>
              <th className='pb-2 text-right font-normal'>Plan</th>
            </tr>
          </thead>
          <tbody>
            {deck.slides.map((s, i) => (
              <tr key={i} className='border-t'>
                <td className='py-2 pr-4'>
                  <span className='mr-2 inline-block w-5 font-mono text-xs text-muted-foreground'>{i + 1}</span>
                  {slideName(s)}
                </td>
                <td className='py-2 max-sm:hidden'>
                  <span className='relative block h-4'>
                    <i className='absolute top-1 h-2 bg-accent' style={{ width: `${(took[i]! / most) * 100}%` }} />
                    <i className='absolute top-0 h-4 w-0.5 bg-foreground' style={{ left: `${(plan[i]! / most) * 100}%` }} />
                  </span>
                </td>
                <td className='py-2 pl-4 text-right font-mono text-xs whitespace-nowrap'>{took[i]! < 1 ? '–' : clock(took[i]!)}</td>
                <td className='py-2 pl-6 text-right font-mono text-xs text-muted-foreground'>{clock(plan[i]!)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
