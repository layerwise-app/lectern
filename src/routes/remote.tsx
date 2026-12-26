import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { joinRemote, steerRemote } from '~/lib/api.functions';
import { clock, pace } from '~/lib/clock';
import { cn } from '~/lib/utils';
import type { Script, TalkState, Wish } from '~/server/remotes';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/remote')({
  head: () => seo({ title: 'Lectern remote', noindex: true }),
  component: Remote
});

type Phase = 'joining' | 'live' | 'used' | 'over' | 'none' | 'offline';

/** A code works once, so this page must never trade it twice, even if it mounts again. */
const joins = new Map<string, ReturnType<typeof joinRemote>>();
const joinOnce = (code: string) => {
  let j = joins.get(code);
  if (!j) {
    j = joinRemote({ data: { code } });
    joins.set(code, j);
    j.catch(() => joins.delete(code));
  }
  return j;
};

/** The phone in the speaker's hand. */
function Remote() {
  const [phase, setPhase] = useState<Phase>('joining');
  const [script, setScript] = useState<Script | null>(null);
  const [state, setState] = useState<TalkState | null>(null);
  const [lost, setLost] = useState(false);
  const [, tick] = useState(0);
  const key = useRef('');
  const got = useRef(0);
  const want = useRef<{ wish: Wish; until: number; heard: number } | null>(null);
  const send = useRef<(w: Wish) => void>(() => undefined);

  useEffect(() => {
    let on = true;
    const KEEP = 'lectern-remote';
    const join = async () => {
      const code = location.hash.slice(1);
      try {
        if (code) {
          const r = await joinOnce(code);
          if (!r) return setPhase('used');
          history.replaceState(history.state, '', '/remote');
          key.current = r.key;
          sessionStorage.setItem(KEEP, JSON.stringify(r));
          setScript(r.script);
        } else {
          const kept = sessionStorage.getItem(KEEP);
          if (!kept) return setPhase('none');
          const r = JSON.parse(kept) as { key: string; script: Script };
          key.current = r.key;
          setScript(r.script);
        }
      } catch {
        return setPhase('offline');
      }
      if (!on) return;
      setPhase('live');
      let misses = 0;
      let busy = false;
      const ask = async (wish?: Wish) => {
        const v = await steerRemote({ data: { key: key.current, ...(wish ? { wish } : {}) } });
        if (!on) return;
        misses = 0;
        setLost(false);
        if (!v) {
          on = false;
          sessionStorage.removeItem(KEEP);
          return setPhase('over');
        }
        got.current = Date.now() - Math.max(0, v.now - v.state.at);
        const w = want.current;
        if (wish && w?.wish === wish) w.heard = v.now;
        const s = v.state;
        // Shows what was asked for until the big screen has caught up.
        if (w && Date.now() < w.until && !(w.heard && v.state.at > w.heard) && ((w.wish.index !== undefined && w.wish.index !== s.index) || (w.wish.black !== undefined && w.wish.black !== s.black))) setState({ ...s, ...w.wish });
        else {
          want.current = null;
          setState(s);
        }
      };
      const miss = () => {
        if (++misses > 1) setLost(true);
      };
      send.current = (wish) => {
        want.current = { wish, until: Date.now() + 2500, heard: 0 };
        setState((s) => s && { ...s, ...wish });
        navigator.vibrate?.(12);
        void ask(wish).catch(miss);
      };
      while (on) {
        if (!busy && document.visibilityState === 'visible') {
          busy = true;
          await ask().catch(miss);
          busy = false;
        }
        await new Promise((r) => setTimeout(r, misses ? 1500 : 650));
      }
    };
    void join();
    const t = setInterval(() => tick((v) => v + 1), 500);
    let lock: { release: () => Promise<void> } | null = null;
    const hold = () => document.visibilityState === 'visible' && navigator.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => undefined);
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      on = false;
      clearInterval(t);
      document.removeEventListener('visibilitychange', hold);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  if (phase !== 'live' || !script || !state) {
    const words: Record<Phase, [string, string]> = {
      joining: ['Connecting', ''],
      live: ['Connecting', ''],
      used: ['This code was already used.', 'Each code works for 1 phone and 1 talk. Open “Phone” on your computer for a new one.'],
      over: ['The talk is over.', 'You can put the phone away.'],
      none: ['Scan a code to start.', 'On your computer, press Present, then Phone. Point this phone’s camera at the code.'],
      offline: ['No connection.', 'Check the phone’s internet, then reload this page. The keyboard on your computer still works.']
    };
    return (
      <main className='flex h-dvh flex-col justify-center bg-lectern px-6 text-background' aria-live='polite'>
        <h1 className='text-3xl leading-tight'>{words[phase][0]}</h1>
        <p className='mt-3 max-w-[40ch] text-lectern-soft'>{words[phase][1]}</p>
        {phase === 'offline' && (
          <button type='button' className='mt-6 min-h-11 self-start border border-background px-5 font-semibold' onClick={() => location.reload()}>
            Try again
          </button>
        )}
      </main>
    );
  }
  const s = script.slides[state.index];
  const next = script.slides[state.index + 1];
  const secs = (state.elapsed + (state.running ? Date.now() - got.current : 0)) / 1000;
  const p = pace(state.behind);
  return (
    <main className='flex h-dvh flex-col bg-lectern text-background [--ring:var(--live)]'>
      <header className='border-b border-lectern-rule px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3'>
        <div className='flex items-baseline justify-between gap-4'>
          <p className='text-4xl leading-none font-semibold tabular-nums'>{clock(secs)}</p>
          <p role='status' className={cn('text-lg leading-none font-semibold', p.tone === 'late' && 'text-live', state.behind === null && 'text-lectern-soft')}>
            {state.behind === null ? 'Ready' : p.text}
          </p>
        </div>
        <p className='mt-2.5 truncate text-sm text-lectern-soft'>
          {state.index + 1} / {script.slides.length} <span className='ml-2 text-background'>{s?.title}</span>
        </p>
      </header>
      {lost && (
        <p role='alert' className='bg-live px-5 py-2 text-sm font-semibold text-lectern'>
          No connection. The keyboard on your computer still works.
        </p>
      )}
      <section key={state.index} aria-label='Notes' tabIndex={0} className='min-h-0 flex-1 overflow-y-auto px-5 py-5 text-[1.375rem] leading-[1.36] outline-offset-[-3px]'>
        {s?.notes ? (
          s.notes.split('\n').map((l, i) => (
            <p key={i} className='mb-3 text-pretty'>
              {l || '\u00a0'}
            </p>
          ))
        ) : (
          <p className='text-lectern-soft'>No notes for this slide.</p>
        )}
      </section>
      <p className='truncate border-t border-lectern-rule px-5 py-2.5 text-sm text-lectern-soft'>{next ? `Next: ${next.title}` : 'This is the last slide'}</p>
      <nav aria-label='Slides' className='grid grid-cols-[1fr_1fr_2.2fr] gap-px bg-lectern-rule pb-[env(safe-area-inset-bottom)]'>
        <button type='button' className='min-h-24 bg-lectern font-semibold active:bg-lectern-rule disabled:text-lectern-soft' disabled={state.index === 0} onClick={() => send.current({ index: state.index - 1, black: false })}>
          Back
        </button>
        <button type='button' aria-pressed={state.black} className='min-h-24 bg-lectern font-semibold active:bg-lectern-rule aria-pressed:bg-live aria-pressed:text-lectern' onClick={() => send.current({ black: !state.black })}>
          {state.black ? 'Show' : 'Black'}
        </button>
        <button type='button' className='min-h-24 bg-background text-xl font-semibold text-lectern active:bg-lectern-soft disabled:bg-lectern disabled:text-lectern-soft' disabled={!next} onClick={() => send.current({ index: state.index + 1, black: false })}>
          Next
        </button>
      </nav>
    </main>
  );
}
