import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { parseDeck } from '~/engine/parse';
import { outlineFrom } from '~/lib/importers';
import { limits } from '~/lib/limits';
import { cn } from '~/lib/utils';
import { Thumb } from './Thumb';

type Part = { text: string; cut: boolean };

/** Cuts an outline into the pieces a person can join or part. */
export function toParts(outline: string): Part[] {
  const out: Part[] = [];
  let cut = true;
  let fence = '';
  let buf: string[] = [];
  const end = () => {
    const t = buf.join('\n').trim();
    if (t) {
      out.push({ text: t, cut });
      cut = false;
    }
    buf = [];
  };
  for (const l of outline.split('\n')) {
    if (fence) {
      buf.push(l);
      if (l.startsWith(fence)) fence = '';
      continue;
    }
    const f = /^(```+|~~~+)/.exec(l);
    if (f) fence = f[1]!;
    if (/^-{3,}\s*$/.test(l)) {
      end();
      cut = true;
    } else if (!l.trim()) end();
    else buf.push(l);
  }
  end();
  return out;
}

export const fromParts = (parts: Part[]) => parts.map((p, i) => (i ? (p.cut ? '\n\n---\n\n' : '\n\n') : '') + p.text).join('') + '\n';

/**
 * Pasted notes, cut into slides by fixed rules. Every cut can be undone and
 * a new one made between any 2 lines before the deck is set.
 */
export function NotesDialog({ start, onClose, onMake, onAdd }: { start: string | null; onClose: () => void; onMake: (outline: string) => void; onAdd?: (outline: string) => void }) {
  const [parts, setParts] = useState<Part[]>([]);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (start !== null) setParts(start ? toParts(start) : []);
  }, [start]);
  const outline = useMemo(() => fromParts(parts), [parts]);
  const deck = useMemo(() => parseDeck(outline), [outline]);
  const read = (html: string, text: string) => {
    const o = outlineFrom({ html, text });
    if (o.trim()) setParts(toParts(o));
  };
  const n = deck.slides.length;
  let k = -1;
  return (
    <Dialog
      open={start !== null}
      onClose={onClose}
      title={parts.length ? `${n} ${n === 1 ? 'slide' : 'slides'} from your notes` : 'Start from notes'}
      about={parts.length ? 'Join slides that belong together, or cut between any 2 blocks. The words stay as you wrote them.' : 'Paste from Google Docs, Word, an email, or a text file. Headings start new slides.'}
      className='sm:w-[min(48rem,calc(100vw-2rem))]'
      foot={
        parts.length ? (
          <>
            <Button look='live' onClick={() => onMake(outline)} disabled={n > limits.slidesPerDeck}>
              Set {n} {n === 1 ? 'slide' : 'slides'} as a new deck
            </Button>
            {onAdd && <Button onClick={() => onAdd(outline)}>Add to this deck</Button>}
            <Button look='quiet' onClick={() => setParts([])}>
              Paste something else
            </Button>
            {n > limits.slidesPerDeck && <p className='text-sm text-destructive'>A deck holds {limits.slidesPerDeck} slides. Join some, or paste a part.</p>}
          </>
        ) : (
          <Button look='live' onClick={() => area.current && read('', area.current.value)}>
            Cut into slides
          </Button>
        )
      }
    >
      {parts.length ? (
        <ol className='flex flex-col'>
          {deck.slides.map((s) => {
            const mine: number[] = [];
            for (k++; k < parts.length; k++) {
              mine.push(k);
              if (parts[k + 1]?.cut) break;
            }
            return (
              <li key={s.index}>
                {s.index > 0 && (
                  <div className='flex items-center gap-3 py-2'>
                    <span className='h-px flex-1 bg-border' />
                    <button type='button' onClick={() => setParts(parts.map((p, i) => (i === mine[0] ? { ...p, cut: false } : p)))} className='min-h-8 px-2 text-xs font-semibold hover:bg-foreground hover:text-background' aria-label={`Join slide ${s.index + 1} to slide ${s.index}`}>
                      Join
                    </button>
                    <span className='h-px flex-1 bg-border' />
                  </div>
                )}
                <div className='flex gap-4'>
                  <div className='shrink-0'>
                    <div className='outline-1 outline-border'>
                      <Thumb text={outline} slide={s} meta={deck.meta} count={n} width={150} />
                    </div>
                    <span className='tag mt-1 block'>{s.index + 1}</span>
                  </div>
                  <div className='min-w-0 flex-1 text-sm'>
                    {mine.map((i, j) => (
                      <div key={i}>
                        {j > 0 && (
                          <button type='button' onClick={() => setParts(parts.map((p, x) => (x === i ? { ...p, cut: true } : p)))} className='group flex w-full items-center gap-2 py-1 text-xs text-muted-foreground hover:text-accent focus-visible:text-accent' aria-label='Cut here'>
                            <span className='h-px flex-1 border-t border-dashed border-border group-hover:border-accent' />
                            <span className='opacity-60 group-hover:opacity-100'>Cut</span>
                          </button>
                        )}
                        <p className={cn('line-clamp-4 break-words whitespace-pre-line', /^#{1,2} /.test(parts[i]!.text) && 'font-semibold')}>{parts[i]!.text.replace(/^#{1,6} /gm, '').replace(/\*\*/g, '')}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <textarea
          ref={area}
          autoFocus
          aria-label='Your notes'
          placeholder='Paste here'
          onPaste={(e) => {
            const html = e.clipboardData.getData('text/html');
            const text = e.clipboardData.getData('text/plain');
            if (!html && text.split('\n').length < 3) return;
            e.preventDefault();
            read(html, text);
          }}
          className='block h-72 w-full resize-none border border-input bg-background p-4 font-mono text-sm leading-relaxed max-sm:text-[16px]'
        />
      )}
    </Dialog>
  );
}
