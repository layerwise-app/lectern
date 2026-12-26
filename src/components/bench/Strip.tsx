import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Deck, Scene } from '~/engine/types';
import { desk, goTo } from '~/lib/desk';
import { pictureStore } from '~/lib/pictures';
import { cn } from '~/lib/utils';
import { settingName } from './names';
import { htmlOf, layOf } from './scenes';
import { Thumb } from './Thumb';

/** Every slide in a row under the bench. */
export function Filmstrip({ deck, text, eager }: { deck: Deck; text: string; eager?: number }) {
  const at = desk.use((d) => d.slide);
  const row = useRef<HTMLOListElement>(null);
  const w = deck.meta.format === '9:16' ? 48 : 128;
  const moved = useRef(false);
  useEffect(() => {
    const li = row.current?.children[at] as HTMLElement | undefined;
    const box = row.current?.parentElement;
    if (!li || !box) return;
    const still = !moved.current || matchMedia('(prefers-reduced-motion: reduce)').matches;
    moved.current = true;
    box.scrollTo({ left: li.offsetLeft - box.clientWidth / 2 + li.offsetWidth / 2, behavior: still ? 'auto' : 'smooth' });
  }, [at]);
  return (
    <nav aria-label='Slides' className='no-bar relative overflow-x-auto overscroll-x-contain'>
      <ol ref={row} className='flex w-max gap-3 px-6 pt-2 pb-3'>
        {deck.slides.map((s) => (
          <li key={s.index}>
            <button type='button' aria-label={`Slide ${s.index + 1}`} aria-current={s.index === at || undefined} onClick={() => goTo(s.index)} className='group block text-left'>
              <span className={cn('block outline-1 outline-border', s.index === at ? 'outline-2 outline-accent' : 'group-hover:outline-foreground')}>
                <Thumb text={text} slide={s} meta={deck.meta} count={deck.slides.length} width={w} eager={eager !== undefined && s.index < eager} waves />
              </span>
              <span className={cn('tag mt-1.5 block', s.index === at && 'text-accent')}>{s.index + 1}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Still({ scene, width, label }: { scene: Scene; width: number; label: string }) {
  pictureStore.use((p) => p.version);
  const host = useRef<HTMLDivElement>(null);
  const html = htmlOf(scene, label, true);
  useLayoutEffect(() => {
    host.current!.innerHTML = html;
  }, [html]);
  return (
    <span className='relative block overflow-hidden bg-card' style={{ width, height: (width * scene.h) / scene.w }}>
      <span ref={host} className='absolute left-0 top-0 block origin-top-left' style={{ width: scene.w, height: scene.h, transform: `scale(${width / scene.w})` }} />
    </span>
  );
}

/** Other settings of the same words, opened with Tab. */
export function Settings({ onPick, onKeep, onDrop, pinned }: { onPick: (at: number) => void; onKeep: () => void; onDrop: () => void; pinned: boolean }) {
  const t = desk.use((d) => d.trying);
  const row = useRef<HTMLDivElement>(null);
  const at = t?.at ?? 0;
  useEffect(() => {
    const el = row.current?.children[at] as HTMLElement | undefined;
    const box = row.current;
    if (el && box) box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' });
  }, [at]);
  if (!t) return null;
  const tall = t.options[0]!.h > t.options[0]!.w;
  return (
    <section aria-label='Other settings of this slide' className='pt-2 pb-3'>
      <div ref={row} className='no-bar relative flex gap-3 overflow-x-auto px-6 py-0.5' role='radiogroup' aria-label='Setting'>
        {t.options.map((o, i) => (
          <button key={o.setting} type='button' role='radio' aria-checked={i === at} onClick={() => onPick(i)} onDoubleClick={onKeep} className='group shrink-0 text-left'>
            <span className={cn('block outline-1 outline-border', i === at ? 'outline-2 outline-accent' : 'group-hover:outline-foreground')}>
              <Still scene={o} width={tall ? 48 : 128} label={`Setting ${settingName(o.setting)}`} />
            </span>
            <span className={cn('tag mt-1.5 block max-w-32 truncate', i === at && 'text-accent')}>{settingName(o.setting)}</span>
          </button>
        ))}
      </div>
      <p className='flex flex-wrap items-center gap-x-4 gap-y-1 px-6 pt-1 text-sm' aria-live='polite'>
        <span>
          {at + 1} of {t.options.length}
          {pinned ? ', pinned now' : ''}
        </span>
        <button type='button' className='font-semibold text-accent underline underline-offset-4' onClick={onKeep}>
          Keep this one <span className='key ml-1 max-sm:hidden'>Return</span>
        </button>
        <button type='button' className='underline underline-offset-4' onClick={onDrop}>
          Go back <span className='key ml-1 max-sm:hidden'>Esc</span>
        </button>
      </p>
    </section>
  );
}

export const settingsNow = (text: string, deck: Deck, index: number) => layOf(text, deck.slides[index]!, deck.meta, deck.slides.length);
