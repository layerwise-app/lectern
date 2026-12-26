import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Warnings } from '~/components/bench/Bench';
import { NotesDialog } from '~/components/bench/Notes';
import { Thumb } from '~/components/bench/Thumb';
import { PageBar } from '~/components/PageBar';
import { PoweredBy } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Field, Input } from '~/components/ui/input';
import { Menu, MenuItem, MenuLabel, MenuRule } from '~/components/ui/menu';
import { parseDeck, setMeta, apply } from '~/engine/parse';
import { slideAt } from '~/lib/desk';
import type { LocalDeck } from '~/lib/idb';
import { fromMarkdown } from '~/lib/markdown';
import { loadInfos, restorePicture } from '~/lib/pictures';
import { changeDeck, createDeck, daysLeft, loadShelf, shelf } from '~/lib/shelf';
import { me, removeForGood, startSync } from '~/lib/sync';
import { cn } from '~/lib/utils';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/shelf')({
  head: () => seo({ title: 'Shelf: your Lectern decks', noindex: true }),
  component: Shelf
});

const day = (t: number) => {
  const d = new Date(t);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return `Today, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
};

type Hit = { deck: LocalDeck; found: string; slide: number };

/** Looks through every word of every deck, notes included. */
function search(decks: LocalDeck[], q: string): Hit[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return decks.map((deck) => ({ deck, found: '', slide: 0 }));
  const out: Hit[] = [];
  for (const deck of decks) {
    const body = deck.text.toLowerCase();
    const name = `${deck.title} ${deck.folder} ${deck.label}`.toLowerCase();
    if (!words.every((w) => body.includes(w) || name.includes(w))) continue;
    const parsed = parseDeck(deck.text);
    const start = parsed.slides[0]!.from;
    const at = body.indexOf(words[0]!, start);
    if (at < 0) {
      out.push({ deck, found: '', slide: 0 });
      continue;
    }
    const slide = slideAt(parsed, at);
    const line = deck.text.slice(deck.text.lastIndexOf('\n', at) + 1, (deck.text.indexOf('\n', at) + 1 || deck.text.length + 1) - 1);
    const clean = line.replace(/^[#>\-—*\s\d.]+(?=\S)/, (m) => (/\d/.test(m) ? m : '')).replace(/\*\*|\]\([^)]*\)(\{[^}]*\})?|!?\[/g, '');
    const k = clean.toLowerCase().indexOf(words[0]!);
    const from = Math.max(0, k - 34);
    out.push({ deck, found: `${from ? '…' : ''}${clean.slice(from, from + 92)}${clean.length > from + 92 ? '…' : ''}`, slide });
  }
  return out;
}

function Shelf() {
  const navigate = useNavigate();
  const { decks, ready } = shelf.use((s) => s);
  const user = me.use((m) => m.user);
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState<string | null>(null);
  const [trash, setTrash] = useState(false);
  const [notes, setNotes] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ kind: 'folder' | 'name' | 'end'; deck: LocalDeck } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void loadShelf().then(() => startSync());
  }, []);

  const live = decks.filter((d) => !d.deletedAt);
  const gone = decks.filter((d) => d.deletedAt);
  const folders = [...new Set(live.map((d) => d.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const pool = trash ? gone : live.filter((d) => folder === null || d.folder === folder);
  const hits = useMemo(() => search([...pool].sort((a, b) => b.updatedAt - a.updatedAt || (a.id === 'sample-trains' ? -1 : b.id === 'sample-trains' ? 1 : 0)), q), [pool, q]);
  useEffect(() => hits.slice(0, 40).forEach((h) => void loadInfos(h.deck.text, !!user)), [hits.length, user]);

  const open = (d: LocalDeck) => navigate({ to: '/', search: { d: d.id } });
  const blank = async () => open(await createDeck('---\ntheme: timetable\nformat: 16:9\n---\n\n# \n', { folder: folder ?? '' }));
  const copy = async (d: LocalDeck) => {
    const c = await createDeck(apply(d.text, setMeta(d.text, { title: `${d.title}, copy` })), { folder: d.folder });
    toast(`Copied. “${c.title}” is on the shelf.`);
  };
  const bin = async (d: LocalDeck) => {
    await changeDeck(d.id, { deletedAt: Date.now() });
    toast(`“${d.title}” is in the trash for 30 days.`, { action: { label: 'Undo', onClick: () => void changeDeck(d.id, { deletedAt: null }) } });
  };
  const bring = async (files: File[]) => {
    let last: LocalDeck | null = null;
    for (const f of files) {
      try {
        if (f.size > 60 * 1024 * 1024) throw new Error('This file is larger than 60 MB.');
        const { text, pictures } = fromMarkdown(await f.text());
        let out = text;
        for (const p of pictures) {
          const ref = await restorePicture(p.ref, p.url);
          if (ref !== p.ref) out = out.replaceAll(`pic:${p.ref}`, `pic:${ref}`);
        }
        last = await createDeck(out, { folder: folder ?? '' });
      } catch (e) {
        toast(`${f.name} could not be opened. ${e instanceof Error ? e.message : ''}`);
      }
    }
    if (last && files.length === 1) void open(last);
  };

  const tab = 'min-h-9 px-3 text-sm whitespace-nowrap hover:bg-foreground/8 aria-pressed:bg-foreground aria-pressed:text-background';
  return (
    <div className='flex min-h-dvh flex-col'>
      <PageBar>
        {user ? (
          <Button look='quiet' asChild>
            <Link to='/dashboard'>Account</Link>
          </Button>
        ) : (
          <Button look='quiet' asChild>
            <Link to='/sign-in'>Sign in</Link>
          </Button>
        )}
      </PageBar>
      <Warnings />
      <main className='flex-1 px-6 pt-8 pb-16 max-sm:px-4 lg:px-10'>
        <div className='flex flex-wrap items-end gap-x-6 gap-y-4'>
          <h1 className='text-4xl leading-none'>{trash ? 'Trash' : 'Shelf'}</h1>
          <Input type='search' aria-label='Search every deck' placeholder='Search every word, notes too' value={q} onChange={(e) => setQ(e.target.value)} className='max-w-xs max-sm:order-last max-sm:max-w-none' />
          <span className='ml-auto flex flex-wrap gap-2 max-sm:ml-0 max-sm:w-full'>
            <Button onClick={() => file.current?.click()}>Open Markdown</Button>
            <Button onClick={() => setNotes('')}>From notes</Button>
            <Button look='live' onClick={() => void blank()}>
              New deck
            </Button>
          </span>
        </div>
        <div className='no-bar mt-6 flex gap-1 overflow-x-auto border-y py-1.5' role='group' aria-label='Folders'>
          <button type='button' className={tab} aria-pressed={!trash && folder === null} onClick={() => (setTrash(false), setFolder(null))}>
            All decks {live.length}
          </button>
          {folders.map((f) => (
            <button key={f} type='button' className={tab} aria-pressed={!trash && folder === f} onClick={() => (setTrash(false), setFolder(f))}>
              {f} {live.filter((d) => d.folder === f).length}
            </button>
          ))}
          <button type='button' className={cn(tab, 'ml-auto')} aria-pressed={trash} onClick={() => setTrash(!trash)}>
            Trash {gone.length}
          </button>
        </div>

        {trash && <p className='mt-4 text-sm text-muted-foreground'>Decks stay here for 30 days, then they are gone for good.</p>}
        {!ready ? (
          <p className='mt-16 text-muted-foreground' role='status'>
            Reading your shelf
          </p>
        ) : hits.length ? (
          <ul className='mt-7 grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-x-6 gap-y-9'>
            {hits.map((h) => (
              <Card key={h.deck.id} hit={h} trash={trash} folders={folders} onOpen={() => void open(h.deck)} onCopy={() => void copy(h.deck)} onBin={() => void bin(h.deck)} onAsk={(kind) => setAsk({ kind, deck: h.deck })} />
            ))}
          </ul>
        ) : (
          <div className='mt-16 max-w-[44ch]'>
            <h2 className='text-xl'>{q ? `No deck says “${q}”` : trash ? 'The trash is empty' : 'This shelf is empty'}</h2>
            <p className='mt-2 text-muted-foreground'>{q ? 'The search looks at slides, notes, titles, and folders. Try 1 word, or fewer letters.' : trash ? 'Decks you delete wait here for 30 days.' : 'Paste your notes and they become slides, or start with an empty outline.'}</p>
          </div>
        )}
      </main>
      <footer className='flex flex-wrap items-center gap-4 border-t px-6 py-4 lg:px-10'>
        <PoweredBy />
      </footer>
      <input
        ref={file}
        type='file'
        accept='.md,.markdown,.txt,text/markdown,text/plain'
        multiple
        hidden
        onChange={(e) => {
          void bring([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <NotesDialog start={notes} onClose={() => setNotes(null)} onMake={(o) => void createDeck(o, { folder: folder ?? '' }).then(open)} />
      {ask && <Ask key={`${ask.kind}${ask.deck.id}`} {...ask} folders={folders} onClose={() => setAsk(null)} />}
    </div>
  );
}

function Card({ hit, trash, folders, onOpen, onCopy, onBin, onAsk }: { hit: Hit; trash: boolean; folders: string[]; onOpen: () => void; onCopy: () => void; onBin: () => void; onAsk: (k: 'folder' | 'name' | 'end') => void }) {
  const { deck: d } = hit;
  const parsed = useMemo(() => parseDeck(d.text), [d.text]);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const tall = parsed.meta.format === '9:16';
  const width = tall ? (w * 9 * 9) / 256 : parsed.meta.format === '4:3' ? (w * 3) / 4 : w;
  const n = parsed.slides.length;
  return (
    <li className='min-w-0'>
      <div ref={box}>
        <button type='button' onClick={trash ? undefined : onOpen} disabled={trash} aria-label={`Open ${d.title}`} className={cn('group flex w-full justify-center bg-bench', trash && 'opacity-60 grayscale')} style={{ height: w ? (w * 9) / 16 : undefined, aspectRatio: w ? undefined : '16/9' }}>
          {w > 0 && (
            <span className='block outline-1 outline-border group-hover:outline-2 group-hover:outline-foreground'>
              <Thumb text={d.text} slide={parsed.slides[hit.slide] ?? parsed.slides[0]!} meta={parsed.meta} count={n} width={Math.round(width)} />
            </span>
          )}
        </button>
      </div>
      <div className='mt-3 flex items-start gap-2'>
        <div className='min-w-0 flex-1'>
          <h2 className='text-base leading-snug break-words'>
            {trash ? (
              d.title
            ) : (
              <button type='button' onClick={onOpen} className='text-left hover:text-accent' tabIndex={-1}>
                {d.title}
              </button>
            )}
          </h2>
          {d.label && <p className='mt-0.5 text-sm text-accent'>{d.label}</p>}
          {hit.found && (
            <p className='mt-0.5 text-sm text-muted-foreground'>
              Slide {hit.slide + 1}: {hit.found}
            </p>
          )}
          <p className='tag mt-1'>
            {n} {n === 1 ? 'slide' : 'slides'}, {trash ? `${daysLeft(d)} ${daysLeft(d) === 1 ? 'day' : 'days'} left` : d.updatedAt ? day(d.updatedAt) : 'sample'}
            {d.folder && !trash ? `, ${d.folder}` : ''}
          </p>
        </div>
        {trash ? (
          <span className='flex shrink-0 gap-1'>
            <Button size='sm' onClick={() => void changeDeck(d.id, { deletedAt: null })}>
              Put back
            </Button>
            <Button size='sm' look='quiet' onClick={() => onAsk('end')}>
              Delete
            </Button>
          </span>
        ) : (
          <Menu
            trigger={
              <button type='button' aria-label={`More for ${d.title}`} className='-mt-1 min-h-9 px-2 text-sm font-semibold hover:bg-foreground/8'>
                More
              </button>
            }
          >
            <MenuItem onSelect={onOpen}>Open</MenuItem>
            <MenuItem onSelect={() => onAsk('name')}>Rename</MenuItem>
            <MenuItem onSelect={onCopy}>Duplicate</MenuItem>
            <MenuRule />
            <MenuLabel>Folder</MenuLabel>
            {folders
              .filter((f) => f !== d.folder)
              .slice(0, 8)
              .map((f) => (
                <MenuItem key={f} onSelect={() => void changeDeck(d.id, { folder: f })}>
                  Move to {f}
                </MenuItem>
              ))}
            {d.folder && <MenuItem onSelect={() => void changeDeck(d.id, { folder: '' })}>Take out of {d.folder}</MenuItem>}
            <MenuItem onSelect={() => onAsk('folder')}>New folder</MenuItem>
            <MenuRule />
            <MenuItem danger onSelect={onBin}>
              Move to trash
            </MenuItem>
          </Menu>
        )}
      </div>
    </li>
  );
}

function Ask({ kind, deck, folders, onClose }: { kind: 'folder' | 'name' | 'end'; deck: LocalDeck; folders: string[]; onClose: () => void }) {
  const [v, setV] = useState(kind === 'name' ? deck.title : '');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  if (kind === 'end')
    return (
      <Dialog
        open
        onClose={onClose}
        title={`Delete “${deck.title}” for good?`}
        about={deck.owner ? 'It goes from every device, and its share link stops working. This cannot be undone.' : 'This cannot be undone.'}
        foot={
          <>
            <Button
              look='live'
              disabled={busy}
              onClick={() => {
                setBusy(true);
                removeForGood(deck.id).then(onClose, () => {
                  setBusy(false);
                  setProblem('Your account could not be reached. Try again when you are online.');
                });
              }}
            >
              Delete for good
            </Button>
            <Button look='quiet' onClick={onClose}>
              Keep it
            </Button>
          </>
        }
      >
        {problem ? <p className='text-sm text-destructive'>{problem}</p> : <p className='text-sm text-muted-foreground'>It would leave the trash by itself in {daysLeft(deck)} days.</p>}
      </Dialog>
    );
  const save = () => {
    const name = v.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name) return setProblem('Type a name first.');
    void (kind === 'name' ? changeDeck(deck.id, { text: apply(deck.text, setMeta(deck.text, { title: name })) }) : changeDeck(deck.id, { folder: folders.find((f) => f.toLowerCase() === name.toLowerCase()) ?? name }));
    onClose();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={kind === 'name' ? 'Rename deck' : 'New folder'}
      foot={
        <Button look='ink' onClick={save}>
          {kind === 'name' ? 'Rename' : `Move the deck there`}
        </Button>
      }
    >
      <Field label='Name' autoFocus value={v} error={problem} maxLength={80} onChange={(e) => (setV(e.target.value), setProblem(''))} onKeyDown={(e) => e.key === 'Enter' && save()} />
    </Dialog>
  );
}
