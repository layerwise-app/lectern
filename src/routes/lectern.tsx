import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Lectern } from '~/components/talk/Lectern';
import { followTalk, pagesOf, type Talk } from '~/components/talk/session';
import { fontsFor } from '~/components/bench/scenes';
import { planned } from '~/lib/clock';
import { loadInfos, pictureStore } from '~/lib/pictures';
import { startSync, me } from '~/lib/sync';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/lectern')({
  head: () => seo({ title: 'Speaker window', noindex: true }),
  component: SpeakerWindow
});

/** The second window. It follows the talk in the window with the slides. */
function SpeakerWindow() {
  const [text, setText] = useState<string | null>(null);
  const [talk, setTalk] = useState<Talk | null>(null);
  const [late, setLate] = useState(false);
  const line = useRef<ReturnType<typeof followTalk> | null>(null);
  const version = pictureStore.use((p) => Object.keys(p.infos).length);
  useEffect(() => {
    line.current = followTalk({
      deck: (t) => {
        setText(t);
        void fontsFor(pagesOf(t).deck.meta);
        void startSync().then(() => loadInfos(t, !!me.get().user));
        void loadInfos(t, false);
      },
      talk: setTalk
    });
    const t = setTimeout(() => setLate(true), 1500);
    return () => {
      clearTimeout(t);
      line.current?.close();
    };
  }, []);
  const set = useMemo(() => (text === null ? null : pagesOf(text)), [text, version]);
  const plan = useMemo(() => (set ? planned(set.deck) : []), [set]);
  const wish = (w: Parameters<NonNullable<typeof line.current>['wish']>[0]) => line.current?.wish(w);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest('button, a') && (e.key === 'Enter' || e.key === ' ')) return;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) wish({ type: 'next' });
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) wish({ type: 'back' });
      else if (e.key === 'b' || e.key === 'B' || e.key === '.') wish({ type: 'black' });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  if (!set || !talk || talk.ended)
    return (
      <main className='flex h-dvh flex-col items-start justify-center bg-lectern px-10 text-background'>
        <h1 className='text-4xl leading-none'>{talk?.ended ? 'The talk is over.' : late ? 'No talk is running.' : 'Finding the talk'}</h1>
        {(talk?.ended || late) && <p className='mt-4 max-w-[46ch] text-lectern-soft'>{talk?.ended ? 'You can close this window.' : 'Press Present in the window with your deck, then S. This window follows it.'}</p>}
      </main>
    );
  return (
    <main className='h-dvh'>
      <Lectern deck={set.deck} pages={set.pages} plan={plan} talk={talk.page < set.pages.length ? talk : { ...talk, page: set.pages.length - 1 }} wish={wish} rehearse={false} />
    </main>
  );
}
