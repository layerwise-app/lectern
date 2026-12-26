import { Link, useNavigate } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '~/components/ui/button';
import { Menu, MenuItem, MenuRule } from '~/components/ui/menu';
import { layoutSlide } from '~/engine/layout';
import { parseDeck, setDirective } from '~/engine/parse';
import { addBlocks, changeMeta, currentSlide, desk, edit, wave } from '~/lib/desk';
import { flush, onExit, openDeck, takeOver } from '~/lib/open';
import { addPicture, pictureStore } from '~/lib/pictures';
import { samples } from '~/lib/samples';
import { createDeck, loadShelf, onDeckChanged, shelf } from '~/lib/shelf';
import { me, onMoved, startSync } from '~/lib/sync';
import { cn } from '~/lib/utils';
import { Look } from './Look';
import { NotesDialog } from './Notes';
import { Outline } from './Outline';
import { fontsFor, htmlOf, labelOf, layOf } from './scenes';
import { Shortcuts } from './Shortcuts';
import { SlideStage } from './SlideStage';
import { Filmstrip, Settings } from './Strip';
import { Notice, Tools } from './Tools';

const Room = lazy(() => import('../talk/Room').then((m) => ({ default: m.Room })));
const ShareDialog = lazy(() => import('./Share').then((m) => ({ default: m.ShareDialog })));
const ExportDialog = lazy(() => import('./Export').then((m) => ({ default: m.ExportDialog })));

const BLANK = '---\ntheme: timetable\nformat: 16:9\n---\n\n# \n';

type Open = 'share' | 'export' | 'keys' | null;

export function Bench({ wanted }: { wanted?: string }) {
  const navigate = useNavigate();
  const text = desk.use((d) => d.text);
  const id = desk.use((d) => d.id);
  const ready = desk.use((d) => d.ready);
  const trying = desk.use((d) => d.trying);
  const deck = useMemo(() => parseDeck(text), [text]);
  const [look, setLook] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [talk, setTalk] = useState<{ from: number; rehearse: boolean } | null>(null);
  const [intro, setIntro] = useState(true);
  const file = useRef<HTMLInputElement>(null);
  const [first] = useState(() => {
    const s = deck.slides[0]!;
    return { text: text.slice(s.from).trimStart(), html: htmlOf(layOf(text, s, deck.meta, deck.slides.length).scenes[0]!, labelOf(s, deck.slides.length)) };
  });

  /* Opening and keeping decks */
  useEffect(() => {
    let gone = false;
    void (async () => {
      let last: string | null = null;
      try {
        last = localStorage.getItem('lectern-last');
        setIntro(!localStorage.getItem('lectern-intro'));
      } catch {
        // Storage is blocked; start with the sample.
      }
      await loadShelf();
      const go = async (deckId: string) => {
        if (gone) return true;
        const r = await openDeck(deckId);
        if (r === 'trash') toast('This deck is in the trash. Put it back on the shelf to open it.');
        return r === 'ok';
      };
      const id = wanted ?? last ?? samples[0]!.id;
      if (!(await go(id))) {
        // It may be in the account and not here yet.
        await startSync();
        if (!(await go(id))) {
          if (wanted) toast('This deck is not in this browser. Sign in to the account it belongs to, or open another from the shelf.');
          const any = shelf.get().decks.find((d) => !d.deletedAt);
          if (!(any && (await go(any.id)))) {
            const d = await createDeck(BLANK);
            await go(d.id);
          }
        }
      }
      if (!gone) {
        const now = desk.get().id;
        if (now !== wanted && !(now === samples[0]!.id && !wanted)) void navigate({ to: '/', search: { d: now }, replace: true });
      }
      void startSync();
    })();
    return () => {
      gone = true;
    };
  }, [wanted]);

  useEffect(() => {
    const off = [onDeckChanged(takeOver), onExit()];
    onMoved((from, to) => {
      if (desk.get().id !== from) return;
      desk.set({ id: to });
      void navigate({ to: '/', search: { d: to }, replace: true });
    });
    return () => {
      off.forEach((f) => f());
      onMoved(() => undefined);
      void flush();
    };
  }, [navigate]);

  /* A new look runs through the deck in under a second */
  useEffect(() => {
    let frame = 0;
    let run = 0;
    const start = () => {
      const w = wave.get();
      if (!w.old || w.at !== -1 || frame) return;
      const mine = ++run;
      frame = 1;
      const d = parseDeck(desk.get().text);
      void fontsFor(d.meta).then(() => {
        if (mine !== run) return;
        const n = d.slides.length;
        const t0 = performance.now();
        const span = Math.min(600, 120 + n * 34);
        const step = (now: number) => {
          const to = Math.floor(((now - t0) / span) * n);
          if (to >= n) {
            wave.set({ old: null, at: 0 });
            frame = 0;
            return;
          }
          if (to !== wave.get().at) wave.set({ at: to });
          frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      });
    };
    const off = wave.subscribe(start);
    return () => {
      off();
      run++;
      cancelAnimationFrame(frame);
      wave.set({ old: null, at: 0 });
    };
  }, []);

  /* Tab: the same words, set another way */
  const tryNext = (step: 1 | -1) => {
    const d = desk.get();
    const s = currentSlide();
    let t = d.trying;
    if (!t || t.slide !== s.index) {
      const dk = parseDeck(d.text);
      const laid = layOf(d.text, s, dk.meta, dk.slides.length);
      if (laid.over) return;
      const now = laid.scenes[0]!.setting;
      const options = layoutSlide(d.text, s, dk.meta, dk.slides.length, pictureStore.get().infos, true).options.slice(0, 12);
      if (!options.some((o) => o.setting === now)) options.unshift(laid.scenes[0]!);
      if (options.length < 2) return;
      t = { slide: s.index, options, at: options.findIndex((o) => o.setting === now) };
    }
    desk.set({ trying: { ...t, at: (t.at + step + t.options.length) % t.options.length } });
  };
  const keep = () => {
    const t = desk.get().trying;
    if (!t) return false;
    const s = currentSlide();
    const chosen = t.options[t.at]!;
    const best = [...t.options].sort((a, b) => b.score - a.score)[0]!;
    const { text } = desk.get();
    const change = setDirective(text, s, 'layout', chosen === best ? null : chosen.setting);
    if (change.length) edit(change);
    desk.set({ trying: null });
    return true;
  };
  const drop = () => {
    if (!desk.get().trying) return false;
    desk.set({ trying: null });
    return true;
  };

  const addFiles = async (files: File[]) => {
    for (const f of files) {
      try {
        const ref = await addPicture(f);
        addBlocks(`![](pic:${ref})`, [2, 2]);
      } catch (e) {
        toast(e instanceof Error ? e.message : 'This picture could not be added.');
      }
    }
  };

  const present = async (rehearse = false, from = desk.get().slide) => {
    drop();
    await flush();
    if (!rehearse && document.documentElement.requestFullscreen) void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
    setTalk({ from, rehearse });
  };
  const openNew = async (outline: string) => {
    const d = await createDeck(outline);
    setNotes(null);
    setLook(false);
    void navigate({ to: '/', search: { d: d.id } });
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (talk || el.closest('input, textarea, select, [contenteditable=true], [role=dialog], [role=menu]')) return;
      if (e.key === '?') setOpen('keys');
      else if (e.key === 'Enter' && e.shiftKey && (e.metaKey || e.ctrlKey)) void present();
      else if (e.key === 'Escape' && look) setLook(false);
      else if ((e.key === 'z' || e.key === 'Z') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        void import('@codemirror/commands').then(({ undo, redo }) => import('~/lib/desk').then(({ getEditor }) => getEditor() && (e.shiftKey ? redo : undo)(getEditor()!)));
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [talk, look]);

  const isSample = id === samples[0]!.id;
  const showIntro = isSample && intro;

  return (
    <>
      <div className={cn('flex h-dvh flex-col overflow-hidden', talk && 'hidden')}>
        <Bar title={deck.meta.title} look={look} onLook={() => setLook(!look)} onShare={() => setOpen('share')} onExport={() => setOpen('export')} onPresent={() => void present()} onRehearse={() => void present(true, 0)} onKeys={() => setOpen('keys')} onNotes={() => setNotes('')} onBlank={() => void openNew(BLANK)} />
        <Warnings />
        {look && <Look deck={deck} text={text} onDone={() => setLook(false)} />}
        <main className={cn('min-h-0 flex-1 grid-cols-[minmax(22rem,38fr)_minmax(0,62fr)] max-md:flex max-md:flex-col md:grid', look && 'hidden!')}>
          <section aria-label='Writing' className='flex min-h-0 min-w-0 flex-col border-r max-md:order-2 max-md:flex-1 max-md:border-t max-md:border-r-0'>
            {showIntro ? (
              <div className='border-b px-6 py-4 max-md:px-4 max-md:py-3'>
                <h1 className='text-xl leading-tight'>Write the outline. The slides set themselves.</h1>
                <p className='mt-1 text-sm text-pretty text-muted-foreground max-md:hidden'>This is a sample deck. Change a line and watch the slide, or press Tab to see it set another way.</p>
                <p className='mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-sm'>
                  <button type='button' className='font-semibold underline underline-offset-4 hover:text-accent' onClick={() => setNotes('')}>
                    Start from your notes
                  </button>
                  <button type='button' className='underline underline-offset-4 hover:text-accent' onClick={() => void openNew(BLANK)}>
                    Empty deck
                  </button>
                  <button
                    type='button'
                    className='ml-auto text-muted-foreground underline underline-offset-4 hover:text-accent'
                    onClick={() => {
                      setIntro(false);
                      try {
                        localStorage.setItem('lectern-intro', 'seen');
                      } catch {
                        // It shows again next time.
                      }
                    }}
                  >
                    Hide
                  </button>
                </p>
              </div>
            ) : (
              <h1 className='sr-only'>{deck.meta.title}</h1>
            )}
            <div className={cn('min-h-0 flex-1 transition-opacity', !ready && wanted && 'opacity-40')}>
              <Outline first={first.text} events={{ try: tryNext, keep, drop, present: () => void present(), notes: setNotes, files: (f) => void addFiles(f) }} />
            </div>
          </section>
          <section aria-label='Slide' className='flex min-h-0 min-w-0 flex-col bg-bench max-md:shrink-0'>
            <Tools deck={deck} text={text} onPicture={() => file.current?.click()} onTry={() => tryNext(1)} />
            <div className={cn('relative min-h-0 flex-1 px-9 py-6 max-md:flex-none max-md:px-0 max-md:py-0', deck.meta.format === '9:16' ? 'max-md:h-[38dvh]' : 'max-md:h-[min(34dvh,56.25vw)]')}>
              <div className='relative h-full w-full'>
                <SlideStage deck={deck} text={text} first={first.html} />
              </div>
            </div>
            <Notice deck={deck} text={text} />
            <div className={cn('shrink-0', !trying && 'max-md:hidden')}>{trying ? <Settings onPick={(at) => desk.set({ trying: { ...trying, at } })} onKeep={keep} onDrop={drop} pinned={!!deck.slides[trying.slide]?.pin} /> : <Filmstrip deck={deck} text={text} eager={8} />}</div>
          </section>
        </main>
        <input
          ref={file}
          type='file'
          accept='image/png,image/jpeg,image/webp,image/avif,image/gif,image/svg+xml'
          multiple
          hidden
          onChange={(e) => {
            void addFiles([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>
      {talk && (
        <Suspense fallback={<div className='fixed inset-0 bg-stage' />}>
          <Room text={text} deckId={id} from={talk.from} rehearse={talk.rehearse} onEnd={() => setTalk(null)} />
        </Suspense>
      )}
      <NotesDialog
        start={notes}
        onClose={() => setNotes(null)}
        onMake={(o) => void openNew(o)}
        onAdd={(o) => {
          const { text } = desk.get();
          const s = currentSlide();
          const empty = !text.slice(deck.slides[0]!.from).replace(/[#\s]/g, '');
          edit([empty ? { from: s.from, to: text.length, insert: `\n${o}` } : { from: s.to, to: s.to, insert: `${text.slice(0, s.to).endsWith('\n') ? '' : '\n'}\n---\n\n${o.trimEnd()}\n${s.to < text.length ? '\n' : ''}` }]);
          setNotes(null);
        }}
      />
      <Shortcuts open={open === 'keys'} onClose={() => setOpen(null)} />
      <Suspense>
        {open === 'share' && <ShareDialog deckId={id} title={deck.meta.title} onClose={() => setOpen(null)} />}
        {open === 'export' && <ExportDialog text={text} deck={deck} onClose={() => setOpen(null)} />}
      </Suspense>
    </>
  );
}

const act = 'inline-flex min-h-9 items-center px-2.5 text-sm font-semibold hover:bg-foreground/8';

function Bar(p: { title: string; look: boolean; onLook: () => void; onShare: () => void; onExport: () => void; onPresent: () => void; onRehearse: () => void; onKeys: () => void; onNotes: () => void; onBlank: () => void }) {
  const user = me.use((m) => m.user);
  return (
    <header className='flex h-13 shrink-0 items-center gap-2 border-b px-4 max-md:gap-1 max-md:px-2'>
      <Link to='/shelf' className={cn(act, 'gap-2 px-2')} title='All your decks'>
        <img src='/logo.svg' alt='' width={22} height={22} />
        <span className='max-sm:sr-only'>Lectern</span>
        <span className='font-normal text-muted-foreground max-sm:sr-only'>Shelf</span>
      </Link>
      <span className='h-5 w-px bg-border max-sm:hidden' />
      <Title title={p.title} />
      <Saved />
      <span className='ml-auto flex items-center gap-0.5'>
        <button type='button' className={cn(act, p.look && 'bg-foreground text-background hover:bg-foreground')} aria-pressed={p.look} onClick={p.onLook}>
          Look
        </button>
        <button type='button' className={cn(act, 'max-md:hidden')} onClick={p.onShare}>
          Share
        </button>
        <button type='button' className={cn(act, 'max-md:hidden')} onClick={p.onExport}>
          Export
        </button>
        <button type='button' className={cn(act, 'max-md:hidden')} onClick={p.onRehearse}>
          Rehearse
        </button>
        <Menu trigger={<button type='button' className={act}>More</button>} className='w-72'>
          <span className='md:hidden'>
            <MenuItem onSelect={p.onShare}>Share</MenuItem>
            <MenuItem onSelect={p.onExport}>Export</MenuItem>
            <MenuItem onSelect={p.onRehearse}>Rehearse</MenuItem>
            <MenuRule />
          </span>
          <MenuItem onSelect={p.onNotes} about='Paste them and get slides'>
            New deck from notes
          </MenuItem>
          <MenuItem onSelect={p.onBlank}>New empty deck</MenuItem>
          <MenuItem href='/shelf'>All decks</MenuItem>
          <MenuRule />
          <MenuItem onSelect={p.onKeys} keys='?'>
            Shortcuts
          </MenuItem>
          {user ? (
            <MenuItem href='/dashboard'>Account</MenuItem>
          ) : (
            <MenuItem href='/sign-in' about='Decks on every device, and share links'>
              Sign in
            </MenuItem>
          )}
          <MenuRule />
          <a href='https://layerwise.app' target='_blank' rel='noopener' className='tag block px-3.5 py-1.5 underline underline-offset-4 hover:text-accent'>
            Powered by Layerwise
          </a>
        </Menu>
        <Button look='live' onClick={p.onPresent} className='ml-1.5'>
          Present
        </Button>
      </span>
    </header>
  );
}

function Title({ title }: { title: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    if (draft !== null && draft.trim() && draft.trim() !== title) changeMeta({ title: draft });
    setDraft(null);
  };
  return <input aria-label='Deck title' value={draft ?? title} onChange={(e) => setDraft(e.target.value)} onBlur={save} onKeyDown={(e) => (e.key === 'Enter' ? e.currentTarget.blur() : e.key === 'Escape' && setDraft(null))} className='h-9 min-w-0 flex-1 truncate bg-transparent px-2 text-sm hover:bg-foreground/5 sm:max-w-72' />;
}

/** Where the deck is kept, in a few words. */
function Saved() {
  const s = shelf.use((x) => x.sync);
  const blocked = shelf.use((x) => x.blocked);
  const ready = desk.use((d) => d.ready);
  const words = blocked ? 'Not saved' : s === 'saving' ? 'Saving' : s === 'saved' ? 'Saved to your account' : s === 'offline' ? 'Offline, saved here' : s === 'error' ? 'Not in your account' : ready ? 'Saved in this browser' : '';
  return (
    <span className='tag whitespace-nowrap max-lg:hidden' role='status'>
      {words}
    </span>
  );
}

export function Warnings() {
  const blocked = shelf.use((x) => x.blocked);
  const message = shelf.use((x) => x.message);
  const error = shelf.use((x) => x.sync === 'error');
  if (!blocked && !message) return null;
  return (
    <div role='alert' className={cn('flex items-center gap-4 border-b px-5 py-2 text-sm', blocked || error ? 'bg-accent text-accent-foreground' : 'bg-foreground text-background')}>
      <span className='flex-1'>{blocked ? 'This browser is not letting Lectern keep your deck. Export it as Markdown before you close this page.' : message}</span>
      {message && !blocked && (
        <button type='button' className='font-semibold underline underline-offset-4' onClick={() => shelf.set({ message: '' })}>
          OK
        </button>
      )}
    </div>
  );
}
