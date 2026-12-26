import { Link } from '@tanstack/react-router';
import { type ReactNode, useMemo } from 'react';
import { layoutSlide } from '~/engine/layout';
import { parseDeck } from '~/engine/parse';
import { sceneHtml } from '~/player/player.js';
import { PoweredBy } from './ui/badge';

/** Sign-in pages: the form on paper, and what the account is for on a slide. */
export function AccountPage({ title, about, slide, theme, children }: { title: string; about?: ReactNode; slide: string; theme: string; children: ReactNode }) {
  const art = useMemo(() => {
    const text = `---\ntheme: ${theme}\ntitle: Lectern\n---\n\n${slide}\n`;
    const d = parseDeck(text);
    const scene = layoutSlide(text, d.slides[0]!, d.meta, 1, {}).scenes[0]!;
    return { html: sceneHtml(scene, { pic: () => undefined }), w: scene.w, h: scene.h };
  }, [slide, theme]);
  return (
    <div className='grid min-h-dvh grid-rows-[auto_1fr_auto] md:grid-cols-[minmax(24rem,41fr)_minmax(0,59fr)] md:grid-rows-[auto_1fr_auto]'>
      <header className='flex h-13 items-center border-b px-4 md:col-span-2'>
        <Link to='/' className='inline-flex min-h-9 items-center gap-2 px-2 text-sm font-semibold'>
          <img src='/logo.svg' alt='' width={22} height={22} />
          Lectern
        </Link>
      </header>
      <main className='flex flex-col justify-center border-r px-6 py-10 sm:px-12'>
        <div className='w-full max-w-sm'>
          <h1 className='text-3xl leading-tight'>{title}</h1>
          {about && <p className='mt-2 text-muted-foreground'>{about}</p>}
          <div className='mt-7'>{children}</div>
        </div>
      </main>
      <div className='relative flex items-center justify-center bg-bench p-12 max-md:hidden' aria-hidden='true'>
        <div className='relative w-full max-w-[56rem]' style={{ aspectRatio: `${art.w}/${art.h}` }}>
          <div className='crop' />
          <svg viewBox={`0 0 ${art.w} ${art.h}`} className='absolute inset-0 h-full w-full'>
            <foreignObject width={art.w} height={art.h}>
              <div dangerouslySetInnerHTML={{ __html: art.html }} />
            </foreignObject>
          </svg>
        </div>
      </div>
      <footer className='flex border-t px-6 py-4 md:col-span-2'>
        <PoweredBy />
      </footer>
    </div>
  );
}

export const Problem = ({ children }: { children: ReactNode }) =>
  children ? (
    <p role='alert' className='border-l-3 border-destructive pl-3 text-sm text-destructive'>
      {children}
    </p>
  ) : null;

/** Only paths on this site; anything else goes to the bench. */
export const safeNext = (v: unknown): string | undefined => (typeof v === 'string' && /^\/(?![/\\])[\w\-/?=&.%]*$/.test(v) ? v : undefined);
