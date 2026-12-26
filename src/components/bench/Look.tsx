import { useEffect, useMemo, useRef, useState } from 'react';
import { contrast } from '~/engine/color';
import { FORMATS } from '~/engine/layout';
import { headingFonts, textFonts, themeById, themes } from '~/engine/themes';
import type { Deck, DeckMeta, FormatId } from '~/engine/types';
import { Choice } from '~/components/ui/choice';
import { changeMeta, desk, goTo, moveSlide } from '~/lib/desk';
import { clock, planned } from '~/lib/clock';
import { cn } from '~/lib/utils';
import { fontsFor, htmlOf, labelOf, layOf } from './scenes';
import { Thumb } from './Thumb';

/** The look of the whole deck, next to every slide in it. */
export function Look({ deck, text, onDone }: { deck: Deck; text: string; onDone: () => void }) {
  const grid = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState({ n: 5, w: 200 });
  const tall = deck.meta.format === '9:16';
  useEffect(() => {
    const el = grid.current!;
    const measure = () => {
      const w = el.clientWidth;
      // As many slides as fit on 1 screen, down to a size that still reads.
      const least = tall ? 84 : w < 500 ? 150 : 158;
      let n = Math.max(2, Math.floor((w + 14) / (least + 14)));
      const f = FORMATS[deck.meta.format];
      for (let k = tall ? 4 : 2; k < n; k++) {
        const cw = (w - 14 * (k - 1)) / k;
        if (Math.ceil(deck.slides.length / k) * ((cw * f.h) / f.w + 34) <= el.parentElement!.clientHeight - 40) {
          n = k;
          break;
        }
      }
      setCols({ n, w: Math.floor((w - 14 * (n - 1)) / n) });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [deck.slides.length, deck.meta.format, tall]);
  useEffect(() => void themes.forEach((t) => void fontsFor({ ...deck.meta, theme: t.id })), []);

  // Sets the other 5 themes while nothing else happens, so a change is only drawing.
  const k0 = useRef(false);
  useEffect(() => {
    let stop = false;
    let k = 0;
    const n = deck.slides.length;
    const others = themes.filter((t) => t.id !== deck.meta.theme);
    const idle = window.requestIdleCallback ?? ((fn: (d: { timeRemaining: () => number }) => void) => window.setTimeout(() => fn({ timeRemaining: () => 6 }), 30));
    const work = (d: { timeRemaining: () => number }) => {
      while (!stop && k < n * others.length && d.timeRemaining() > 4) {
        const s = deck.slides[k % n]!;
        const meta = { ...deck.meta, theme: others[Math.floor(k / n)]!.id };
        htmlOf(layOf(text, s, meta, n).scenes[0]!, labelOf(s, n), true);
        k++;
      }
      if (!stop && k < n * others.length) idle(work);
    };
    const t = setTimeout(() => idle(work), k0.current ? 1400 : 200);
    k0.current = true;
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [text]);

  const plan = useMemo(() => planned(deck), [deck]);
  const at = desk.use((d) => d.slide);
  const [drag, setDrag] = useState<number | null>(null);

  return (
    <div className='grid min-h-0 flex-1 bg-bench grid-cols-[minmax(0,1fr)] max-lg:grid-rows-[auto_1fr] max-lg:overflow-y-auto lg:grid-cols-[20rem_minmax(0,1fr)]'>
      <LookPanel deck={deck} text={text} onDone={onDone} />
      <div className='min-h-0 px-4 pb-8 sm:px-6 lg:overflow-y-auto'>
        <div ref={grid} className='pt-5'>
          <ol className='grid gap-x-3.5 gap-y-3' style={{ gridTemplateColumns: `repeat(${cols.n}, ${cols.w}px)` }}>
            {deck.slides.map((s) => {
              const over = layOf(text, s, deck.meta, deck.slides.length).over;
              return (
                <li key={s.index} onDragOver={(e) => drag !== null && e.preventDefault()} onDrop={() => drag !== null && (moveSlide(drag, s.index), setDrag(null))}>
                  <button
                    type='button'
                    draggable
                    onDragStart={() => setDrag(s.index)}
                    onDragEnd={() => setDrag(null)}
                    onClick={() => {
                      goTo(s.index);
                      onDone();
                    }}
                    onKeyDown={(e) => {
                      if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
                      e.preventDefault();
                      const to = s.index + (e.key === 'ArrowLeft' ? -1 : 1);
                      moveSlide(s.index, to);
                      (e.currentTarget.closest('ol')?.children[to]?.querySelector('button') as HTMLElement | null)?.focus();
                    }}
                    aria-label={`Open slide ${s.index + 1}`}
                    className={cn('group block text-left', drag === s.index && 'opacity-40')}
                  >
                    <span className={cn('block outline-1 outline-border', s.index === at ? 'outline-2 outline-accent' : 'group-hover:outline-foreground')}>
                      <Thumb text={text} slide={s} meta={deck.meta} count={deck.slides.length} width={cols.w} waves />
                    </span>
                    <span className='tag mt-1.5 flex justify-between'>
                      <span>{s.index + 1}</span>
                      <span className={over ? 'text-accent' : ''}>{over ? 'too long' : clock(plan[s.index]!)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}

function LookPanel({ deck, text, onDone }: { deck: Deck; text: string; onDone: () => void }) {
  const { meta } = deck;
  const th = themeById(meta.theme);
  const pick = async (id: string) => {
    if (id === meta.theme) return;
    await fontsFor({ ...meta, theme: id });
    // Each theme brings its own colors; a person's own stay when they set them.
    changeMeta({ theme: id });
  };
  return (
    <div className='no-bar min-w-0 border-b bg-background px-5 py-5 lg:overflow-y-auto lg:border-r lg:border-b-0'>
      <div className='flex items-baseline justify-between'>
        <h2 className='text-lg'>Look</h2>
        <button type='button' onClick={onDone} className='text-sm font-semibold underline underline-offset-4 hover:text-accent'>
          Back to writing
        </button>
      </div>
      <div role='radiogroup' aria-label='Theme' className='no-bar mt-4 grid grid-cols-2 gap-x-3 gap-y-4 max-lg:-mx-5 max-lg:flex max-lg:overflow-x-auto max-lg:px-5 max-lg:py-1'>
        {themes.map((t) => (
          <button key={t.id} type='button' role='radio' aria-checked={t.id === meta.theme} onClick={() => void pick(t.id)} className='group shrink-0 text-left' title={t.note}>
            <span className={cn('block outline-1 outline-border', t.id === meta.theme ? 'outline-2 outline-accent' : 'group-hover:outline-foreground')}>
              <Thumb text={text} slide={deck.slides[0]!} meta={{ ...meta, theme: t.id, format: '16:9' }} count={deck.slides.length} width={132} eager />
            </span>
            <span className={cn('mt-1.5 block text-sm font-semibold', t.id === meta.theme && 'text-accent')}>{t.name}</span>
          </button>
        ))}
      </div>
      <p className='mt-3 text-sm text-muted-foreground'>{th.note}</p>
      <div className='mt-5 grid gap-5 max-lg:grid-cols-2 max-sm:grid-cols-1'>
        <div>
          <h3 className='tag mb-2 font-normal'>Slide shape</h3>
          <Choice label='Slide shape' value={meta.format} onChange={(v) => changeMeta({ format: v })} options={(Object.keys(FORMATS) as FormatId[]).map((k) => ({ value: k, name: k }))} />
        </div>
        <div className='flex flex-col gap-2.5'>
          <h3 className='tag font-normal'>Colors</h3>
          <Color name='Paper' value={meta.paper} own={th.colors.paper} onChange={(v) => changeMeta({ paper: v })} />
          <Color name='Accent' value={meta.accent} own={th.colors.accent} onChange={(v) => changeMeta({ accent: v })} />
          <Readable meta={meta} />
        </div>
        <div className='flex flex-col gap-2.5'>
          <h3 className='tag font-normal'>Type</h3>
          <Font name='Headings' value={meta.display} fonts={headingFonts} onChange={(v) => changeMeta({ display: v })} />
          <Font name='Text' value={meta.text} fonts={textFonts} onChange={(v) => changeMeta({ text: v })} />
        </div>
      </div>
    </div>
  );
}

function Readable({ meta }: { meta: DeckMeta }) {
  if (!meta.paper && !meta.accent) return null;
  const th = themeById(meta.theme);
  const c = contrast(meta.accent ?? th.colors.accent, meta.paper ?? th.colors.paper);
  return <p className='text-xs text-muted-foreground'>{c < 4.5 ? 'Accent and paper are close, so words use a darker or lighter version that stays readable.' : 'Words stay readable in these colors.'}</p>;
}

function Color({ name, value, own, onChange }: { name: string; value: string | null; own: string; onChange: (v: string | null) => void }) {
  const [draft, setDraft] = useState(value ?? own);
  useEffect(() => setDraft(value ?? own), [value, own]);
  const timer = useRef(0);
  const later = (v: string) => {
    setDraft(v);
    clearTimeout(timer.current);
    if (/^#[0-9a-f]{6}$/i.test(v)) timer.current = window.setTimeout(() => onChange(v.toLowerCase() === own.toLowerCase() ? null : v.toLowerCase()), 180);
  };
  return (
    <div className='flex items-center gap-2.5 text-sm'>
      <span className='w-16 font-semibold'>{name}</span>
      <input type='color' aria-label={`${name} color`} value={/^#[0-9a-f]{6}$/i.test(draft) ? draft : own} onChange={(e) => later(e.target.value)} className='h-8 w-11 cursor-pointer border border-input bg-card p-0.5' />
      <input aria-label={`${name} color code`} value={draft} spellCheck={false} onChange={(e) => later(e.target.value.trim())} className='h-8 w-22 border border-input bg-card px-2 font-mono text-xs max-sm:text-[16px]' />
      {value && (
        <button type='button' onClick={() => onChange(null)} className='text-xs underline underline-offset-4'>
          Reset
        </button>
      )}
    </div>
  );
}

function Font({ name, value, fonts, onChange }: { name: string; value: string | null; fonts: Record<string, { name: string }>; onChange: (v: string | null) => void }) {
  return (
    <label className='flex items-center gap-2.5 text-sm'>
      <span className='w-16 font-semibold'>{name}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} className='h-8 min-w-0 flex-1 border border-input bg-card px-2 max-sm:text-[16px]'>
        <option value=''>Theme’s own</option>
        {Object.entries(fonts).map(([id, f]) => (
          <option key={id} value={id}>
            {f.name}
          </option>
        ))}
      </select>
    </label>
  );
}
