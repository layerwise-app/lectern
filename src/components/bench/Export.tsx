import { useEffect, useRef, useState } from 'react';
import { Problem } from '~/components/AccountPage';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { pictureRefs } from '~/engine/parse';
import type { Deck } from '~/engine/types';
import { track } from '~/lib/analytics';
import { desk } from '~/lib/desk';
import { fileName, toMarkdown } from '~/lib/markdown';
import { dataUrl, isSample, loadInfos, pictureBlob, pictureStore } from '~/lib/pictures';
import { me } from '~/lib/sync';
import type { ExportJob, ExportKind, ExportNews } from '~/workers/export.worker';

type Kind = ExportKind | 'md' | 'png-1';

const KINDS: { id: Kind; name: string; about: string }[] = [
  { id: 'pdf', name: 'PDF', about: 'Real text and embedded fonts, 1 slide per page' },
  { id: 'pdf-notes', name: 'PDF with notes', about: 'A slide and its notes on each page, to print' },
  { id: 'pptx', name: 'PowerPoint', about: 'Text you can edit, notes included. Charts are pictures' },
  { id: 'html', name: '1 HTML file', about: 'Presents in any browser with no connection. Notes stay out' },
  { id: 'png', name: 'PNG pictures', about: 'Every slide, in a ZIP file' },
  { id: 'png-1', name: 'PNG of this slide', about: 'Only the slide on the bench' },
  { id: 'md', name: 'Markdown', about: 'The outline and its pictures. Opens here again as the same deck' }
];

function save(file: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

export function ExportDialog({ text, deck, onClose }: { text: string; deck: Deck; onClose: () => void }) {
  const [busy, setBusy] = useState<{ kind: Kind; done: number; total: number } | null>(null);
  const [done, setDone] = useState('');
  const [problem, setProblem] = useState('');
  const worker = useRef<Worker | null>(null);
  const run = useRef(0);
  const stop = () => {
    run.current++;
    worker.current?.terminate();
    worker.current = null;
    setBusy(null);
  };
  useEffect(() => stop, []);

  const start = async (kind: Kind) => {
    stop();
    const mine = ++run.current;
    setDone('');
    setProblem('');
    setBusy({ kind, done: 0, total: deck.slides.length });
    try {
      await loadInfos(text, !!me.get().user);
      if (kind === 'md') {
        // Pictures that ship with Lectern keep their name; the rest go along.
        const file = await toMarkdown(text, async (ref) => (isSample(ref) ? null : dataUrl(ref)));
        if (mine !== run.current) return;
        save(new Blob([file], { type: 'text/markdown' }), `${fileName(deck.meta.title)}.md`);
        setDone(`${fileName(deck.meta.title)}.md`);
        return setBusy(null);
      }
      const { infos } = pictureStore.get();
      const sources: Record<string, Blob> = {};
      for (const ref of pictureRefs(text)) {
        const b = await pictureBlob(ref);
        if (b) sources[ref] = b;
      }
      if (mine !== run.current) return;
      const w = new Worker(new URL('../../workers/export.worker.ts', import.meta.url), { type: 'module' });
      worker.current = w;
      w.onerror = () => {
        stop();
        setProblem('The file could not be made. Reload the page and try again.');
      };
      w.onmessage = (e: MessageEvent<ExportNews>) => {
        const m = e.data;
        if ('total' in m) return setBusy({ kind, ...m });
        stop();
        if ('error' in m) return setProblem(m.error);
        save(m.file, m.name);
        setDone(m.name);
        track('deck_exported', { kind });
      };
      const used = Object.fromEntries(pictureRefs(text).map((r) => [r, infos[r]]));
      w.postMessage({ kind: kind === 'png-1' ? 'png' : kind, text, infos: used, sources, ...(kind === 'png-1' ? { only: Math.min(desk.get().slide, deck.slides.length - 1) } : {}) } satisfies ExportJob);
    } catch (e) {
      stop();
      setProblem(e instanceof Error ? e.message : 'The file could not be made.');
    }
  };

  return (
    <Dialog open onClose={onClose} title='Export' about='Files are made in this browser. Nothing is uploaded.'>
      <ul>
        {KINDS.map((k) => {
          const on = busy?.kind === k.id;
          return (
            <li key={k.id} className='flex min-h-15 items-center justify-between gap-4 border-t py-2 first:border-t-0'>
              <div className='min-w-0'>
                <h3 className='text-sm'>{k.name}</h3>
                <p className='text-sm text-muted-foreground'>{k.about}</p>
                {on && (
                  <div className='mt-1.5 h-1 bg-muted' role='progressbar' aria-label={`Making ${k.name}`} aria-valuemin={0} aria-valuemax={busy.total} aria-valuenow={busy.done}>
                    <div className='h-full origin-left bg-accent transition-transform duration-150' style={{ transform: `scaleX(${busy.total ? busy.done / busy.total : 0})` }} />
                  </div>
                )}
              </div>
              {on ? (
                <Button size='sm' look='quiet' onClick={stop} className='tabular-nums'>
                  Cancel
                  <span className='tag'>
                    {busy.done}/{busy.total}
                  </span>
                </Button>
              ) : (
                <Button size='sm' disabled={!!busy} onClick={() => void start(k.id)} aria-label={`Save as ${k.name}`}>
                  Save
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <div aria-live='polite' className='mt-3 text-sm'>
        <Problem>{problem}</Problem>
        {done && <p>Saved as {done}.</p>}
      </div>
    </Dialog>
  );
}
