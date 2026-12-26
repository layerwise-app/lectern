import { useEffect, useMemo, useRef, useState } from 'react';
import type { PageRef } from '~/engine/layout';
import type { Deck } from '~/engine/types';
import { clock, pace, slideName } from '~/lib/clock';
import { pictureStore } from '~/lib/pictures';
import { cn } from '~/lib/utils';
import { createStage } from '~/player/player.js';
import { htmlOf, labelOf, motionOf } from '../bench/scenes';
import { PhonePanel } from './PhonePanel';
import { behind, elapsed, onSlide, type Talk, type Wishes } from './session';

const SIZES = [18, 22, 26, 32, 38, 46, 56];

/** A slide as the room sees it, small. */
function Mini({ deck, pages, at, moves }: { deck: Deck; pages: PageRef[]; at: number; moves?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<ReturnType<typeof createStage> | null>(null);
  const version = pictureStore.use((p) => p.version);
  useEffect(() => {
    const s = pages[0]!.scene;
    stage.current = createStage(box.current!, { w: s.w, h: s.h, motion: motionOf(deck.meta), reduced: !moves || matchMedia('(prefers-reduced-motion: reduce)').matches, html: (i) => htmlOf(pages[i]!.scene, labelOf(deck.slides[pages[i]!.slide]!, deck.slides.length)) });
    return () => stage.current?.destroy();
  }, [deck, pages, moves]);
  useEffect(() => void (pages[at] && stage.current?.go(at)), [at, deck, pages, moves]);
  useEffect(() => stage.current?.refresh(), [version]);
  return <div ref={box} className='relative h-full w-full overflow-hidden' />;
}

/** What only the speaker sees: notes, the next slide, and an honest clock. */
export function Lectern({ deck, pages, plan, talk, wish, rehearse, onSecond }: { deck: Deck; pages: PageRef[]; plan: number[]; talk: Talk; wish: (w: Wishes) => void; rehearse: boolean; onSecond?: () => void }) {
  const [, tick] = useState(0);
  const [size, setSize] = useState(3);
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const t = setInterval(() => tick((v) => v + 1), 250);
    try {
      const v = Number(localStorage.getItem('lectern-notes-size') ?? NaN);
      if (SIZES[v]) setSize(v);
      else if (window.innerWidth < 640) setSize(1);
    } catch {
      // The usual size is fine.
    }
    return () => clearInterval(t);
  }, []);
  const resize = (d: number) => {
    const v = Math.max(0, Math.min(SIZES.length - 1, size + d));
    setSize(v);
    try {
      localStorage.setItem('lectern-notes-size', String(v));
    } catch {
      // Kept for this talk only.
    }
  };
  const ref = pages[talk.page]!;
  const slide = deck.slides[ref.slide]!;
  const next = pages[talk.page + 1];
  const total = useMemo(() => plan.reduce((a, b) => a + b, 0), [plan]);
  const secs = elapsed(talk) / 1000;
  const started = talk.running || talk.base > 0;
  const p = pace(started ? behind(talk, pages, plan) : 0);
  const here = onSlide(talk, ref.slide) / 1000;
  const notes = useRef<HTMLDivElement>(null);
  useEffect(() => void notes.current?.scrollTo(0, 0), [talk.page]);

  const btn = 'inline-flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center px-4 text-sm font-semibold hover:bg-background/12 disabled:opacity-40';
  const small = 'font-mono text-xs text-lectern-soft';
  return (
    <div className='relative flex h-full flex-col bg-lectern text-background [--ring:var(--live)]'>
      <div className='flex flex-wrap items-end gap-x-10 gap-y-3 border-b border-lectern-rule px-6 pt-5 pb-4 max-sm:gap-x-5 max-sm:px-4 max-sm:pt-3'>
        <div>
          <p className={small}>{talk.running ? 'Clock' : started ? 'Clock, paused' : 'Clock, starts with the next slide'}</p>
          <p className='mt-1 text-6xl leading-none font-semibold tabular-nums max-sm:text-4xl'>
            {clock(secs)}
            <span className='ml-3 text-xl font-normal text-lectern-soft max-sm:text-base'>of {clock(total)}</span>
          </p>
        </div>
        <p role='status' className={cn('text-4xl leading-none font-semibold max-sm:text-2xl', !started && 'text-lectern-soft', p.tone === 'late' && 'text-live')}>
          {started ? p.text : 'Ready'}
        </p>
        <div className='ml-auto text-right'>
          <p className={small}>
            Slide {ref.slide + 1} of {deck.slides.length}
            {ref.parts > 1 ? `, part ${ref.part + 1} of ${ref.parts}` : ''}
          </p>
          <p className='mt-1 text-xl leading-none tabular-nums'>
            {clock(here)} <span className='text-lectern-soft'>of {clock(plan[ref.slide]!)}</span>
          </p>
        </div>
        <Timeline plan={plan} total={total} slide={ref.slide} secs={secs} />
      </div>
      <div className='grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] max-md:grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_minmax(18rem,38%)]'>
        <section aria-label='Notes' className='relative flex min-h-0 flex-col max-md:order-2'>
          <div ref={notes} tabIndex={0} className='min-h-0 flex-1 overflow-y-auto px-6 py-6 outline-offset-[-3px] max-sm:px-4'>
            {slide.notes ? (
              slide.notes.split('\n').map((l, i) => (
                <p key={i} className='mb-[0.6em] max-w-[34em] leading-[1.32] text-pretty' style={{ fontSize: SIZES[size] }}>
                  {l || '\u00a0'}
                </p>
              ))
            ) : (
              <p className='text-lectern-soft'>No notes for this slide.</p>
            )}
          </div>
        </section>
        <section aria-label='Slides' className='flex min-h-0 flex-col gap-4 border-l border-lectern-rule p-5 max-md:order-1 max-md:h-[24dvh] max-md:flex-row max-md:border-l-0 max-md:border-b max-md:p-3'>
          <div className='flex min-h-0 min-w-0 flex-[3] flex-col max-md:flex-[1.4]'>
            <p className={cn(small, 'mb-1.5')}><span className='whitespace-nowrap'>{talk.black ? 'Screen is black' : 'On screen'}</span></p>
            <div className={cn('min-h-0 flex-1', talk.black && 'opacity-25')}>
              <Mini deck={deck} pages={pages} at={talk.page} moves />
            </div>
          </div>
          <div className='flex min-h-0 min-w-0 flex-[2] flex-col max-md:flex-1'>
            <p className={cn(small, 'mb-1.5 truncate')}>{next ? `Next: ${slideName(deck.slides[next.slide])}` : 'This is the last slide'}</p>
            <div className='min-h-0 flex-1'>{next && <Mini deck={deck} pages={pages} at={talk.page + 1} />}</div>
          </div>
        </section>
      </div>
      <div className='no-bar flex items-center gap-1 overflow-x-auto border-t border-lectern-rule px-4 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]'>
        <button type='button' className={btn} onClick={() => wish({ type: 'back' })} disabled={talk.page === 0 && !talk.black}>
          Back
        </button>
        <button type='button' className={cn(btn, 'min-w-28 bg-background text-lectern hover:bg-background/85')} onClick={() => wish({ type: 'next' })} disabled={!next && !talk.black}>
          Next
        </button>
        <button type='button' className={btn} aria-pressed={talk.black} onClick={() => wish({ type: 'black' })}>
          {talk.black ? 'Show slide' : 'Black'}
        </button>
        <button type='button' className={btn} onClick={() => wish({ type: 'clock' })}>
          {talk.running ? 'Pause clock' : 'Start clock'}
        </button>
        <button type='button' className={cn(btn, 'max-lg:hidden')} onClick={() => wish({ type: 'reset' })}>
          Clock to 0:00
        </button>
        <span className='ml-auto flex shrink-0 items-center gap-1'>
          <span className='flex items-center' role='group' aria-label='Size of the notes'>
            <button type='button' className={btn} aria-label='Smaller notes' disabled={size === 0} onClick={() => resize(-1)}>
              A−
            </button>
            <button type='button' className={cn(btn, 'text-lg')} aria-label='Larger notes' disabled={size === SIZES.length - 1} onClick={() => resize(1)}>
              A+
            </button>
          </span>
          {!rehearse && (
            <button
              type='button'
              className={btn}
              aria-expanded={phone}
              onClick={() => {
                setPhone(!phone);
                if (!phone && talk.phone.status === 'off') wish({ type: 'phone', on: true });
              }}
            >
              Phone
            </button>
          )}
          {onSecond && (
            <button type='button' className={cn(btn, 'max-md:hidden')} onClick={onSecond}>
              Speaker window
            </button>
          )}
          <button type='button' className={btn} onClick={() => wish({ type: 'end' })}>
            {rehearse ? 'Finish' : 'End'}
          </button>
        </span>
      </div>
      {phone && <PhonePanel phone={talk.phone} wish={wish} onClose={() => setPhone(false)} />}
    </div>
  );
}

/** The plan as a line of slides, with the clock running along it. */
function Timeline({ plan, total, slide, secs }: { plan: number[]; total: number; slide: number; secs: number }) {
  let x = 0;
  return (
    <div className='relative h-2.5 w-full' aria-hidden='true'>
      {plan.map((v, i) => {
        const left = (x / total) * 100;
        x += v;
        return <i key={i} className={cn('absolute top-1 h-0.5', i < slide ? 'bg-lectern-soft' : i === slide ? 'bg-background' : 'bg-lectern-rule')} style={{ left: `${left}%`, width: `calc(${(v / total) * 100}% - 2px)` }} />;
      })}
      <i className='absolute top-0 h-2.5 w-0.5 bg-live' style={{ left: `${Math.min(100, (secs / total) * 100)}%` }} />
    </div>
  );
}
