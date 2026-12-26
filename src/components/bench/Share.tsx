import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { Problem } from '~/components/AccountPage';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Field } from '~/components/ui/input';
import { changeShare, readShare } from '~/lib/api.functions';
import { track } from '~/lib/analytics';
import { flush } from '~/lib/open';
import { changeDeck, shelf } from '~/lib/shelf';
import { me, syncNow } from '~/lib/sync';
import type { ShareChange } from '~/server/shares';

const dayOf = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
/** The last moment of a day the person picked, in their own time zone. */
const endOf = (v: string) => new Date(`${v}T23:59:59`).getTime();
const inputDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function ShareDialog({ deckId, title, onClose }: { deckId: string; title: string; onClose: () => void }) {
  const user = me.use((m) => m.user);
  const known = me.use((m) => m.known);
  if (!user)
    return (
      <Dialog
        open
        onClose={onClose}
        title='Share a link'
        about='A link needs a place to live, so sharing works with an account. Writing, presenting, and exporting do not.'
        foot={
          <>
            <Button look='live' asChild>
              <Link to='/sign-up' search={{ next: `/?d=${deckId}` }}>
                Create an account
              </Link>
            </Button>
            <Button asChild>
              <Link to='/sign-in' search={{ next: `/?d=${deckId}` }}>
                Sign in
              </Link>
            </Button>
          </>
        }
      >
        <ul className='flex flex-col text-sm'>
          {['A private address nobody can guess', 'A password and an end date, if you want them', 'Your notes are never part of it', 'Turn it off at any time'].map((t) => (
            <li key={t} className='border-t py-2.5 first:border-t-0'>
              {t}
            </li>
          ))}
        </ul>
        {!known && <p className='tag'>Checking your account</p>}
      </Dialog>
    );
  return <Shared deckId={deckId} title={title} onClose={onClose} />;
}

function Shared({ deckId, title, onClose }: { deckId: string; title: string; onClose: () => void }) {
  const client = useQueryClient();
  const key = ['share', deckId];
  const share = useQuery({ queryKey: key, queryFn: () => readShare({ data: { deckId } }), staleTime: 0, refetchInterval: 15_000 });
  const [copied, setCopied] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: async (c: Omit<ShareChange, 'deckId'>) => {
      // The link shows what the account has, so the latest words go up first.
      await flush();
      if (!shelf.get().decks.find((d) => d.id === deckId)?.owner) await changeDeck(deckId, {});
      await syncNow();
      return changeShare({ data: { deckId, ...c } });
    },
    onSuccess: (s) => {
      client.setQueryData(key, s);
      setPassword(null);
    }
  });
  const s = share.data;
  const url = s ? `${window.location.origin}/s/${s.token}` : '';
  const over = !!s?.expiresAt && s.expiresAt <= Date.now();
  useEffect(() => setCopied(false), [url]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      document.querySelector<HTMLInputElement>('#share-url')?.select();
    }
  };
  return (
    <Dialog open onClose={onClose} title={`Share “${title}”`} about='Anyone with the link can read the slides on a phone or a computer. Your notes stay with you.'>
      {share.isPending ? (
        <p className='text-sm text-muted-foreground' role='status'>
          Looking up the link
        </p>
      ) : share.error && !s ? (
        <div className='flex flex-col items-start gap-4'>
          <Problem>The link could not be loaded. Check your connection.</Problem>
          <Button onClick={() => void share.refetch()}>Try again</Button>
        </div>
      ) : !s?.active ? (
        <div className='flex flex-col items-start gap-4'>
          <p className='text-sm'>{s ? 'The link is off. Nobody can open it.' : 'There is no link yet.'}</p>
          <Problem>{change.error?.message}</Problem>
          <Button
            look='live'
            disabled={change.isPending}
            onClick={() => {
              change.mutate({ active: true });
              track('deck_shared');
            }}
          >
            {change.isPending ? 'Making the link' : s ? 'Turn the link on' : 'Make a link'}
          </Button>
        </div>
      ) : (
        <div className='flex flex-col gap-6'>
          <div className='flex gap-2'>
            <input id='share-url' readOnly value={url} aria-label='Share link' onFocus={(e) => e.target.select()} className='h-10 min-w-0 flex-1 border border-input bg-background px-3 font-mono text-xs' />
            <Button look='ink' onClick={() => void copy()} className='h-10 min-w-24'>
              <span aria-live='polite'>{copied ? 'Copied' : 'Copy'}</span>
            </Button>
          </div>
          <p className='-mt-3 text-sm text-muted-foreground'>
            Opened {s.opens} {s.opens === 1 ? 'time' : 'times'}. Lectern counts openings, not people: no cookies, no addresses.
          </p>
          {over && <Problem>This link ended on {dayOf(s.expiresAt!)}. Choose a later date to open it again.</Problem>}
          <section className='border-t pt-5'>
            <div className='flex items-center justify-between gap-4'>
              <div>
                <h3 className='text-sm'>Password</h3>
                <p className='text-sm text-muted-foreground'>{s.hasPassword ? 'Readers type it once.' : 'Anyone with the link can read.'}</p>
              </div>
              {password === null && (
                <span className='flex gap-2'>
                  <Button size='sm' onClick={() => setPassword('')}>
                    {s.hasPassword ? 'Change' : 'Set a password'}
                  </Button>
                  {s.hasPassword && (
                    <Button size='sm' look='quiet' onClick={() => change.mutate({ password: null })}>
                      Remove
                    </Button>
                  )}
                </span>
              )}
            </div>
            {password !== null && (
              <form
                className='mt-3 flex items-end gap-2'
                onSubmit={(e) => {
                  e.preventDefault();
                  change.mutate({ password });
                }}
              >
                <div className='flex-1'>
                  <Field label='New password' autoFocus autoComplete='off' minLength={4} maxLength={128} required value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
                <Button type='submit' look='ink' className='h-10' disabled={change.isPending}>
                  Save
                </Button>
                <Button look='quiet' className='h-10' onClick={() => setPassword(null)}>
                  Cancel
                </Button>
              </form>
            )}
          </section>
          <section className='flex items-center justify-between gap-4 border-t pt-5'>
            <div>
              <h3 className='text-sm'>End date</h3>
              <p className='text-sm text-muted-foreground'>{s.expiresAt ? `Works through ${dayOf(s.expiresAt)}.` : 'The link does not end.'}</p>
            </div>
            <span className='flex gap-2'>
              <input
                type='date'
                aria-label='End date'
                min={inputDay(Date.now())}
                value={s.expiresAt ? inputDay(s.expiresAt) : ''}
                onChange={(e) => {
                  const t = endOf(e.target.value);
                  if (t > Date.now()) change.mutate({ expiresAt: t });
                }}
                className='h-8 border border-input bg-card px-2 text-sm max-sm:text-[16px]'
              />
              {s.expiresAt && (
                <Button size='sm' look='quiet' onClick={() => change.mutate({ expiresAt: null })}>
                  Remove
                </Button>
              )}
            </span>
          </section>
          <Problem>{change.error?.message}</Problem>
          <section className='flex flex-wrap items-center gap-2 border-t pt-5'>
            <Button onClick={() => change.mutate({ active: false })} disabled={change.isPending}>
              Turn the link off
            </Button>
            <Button look='quiet' onClick={() => change.mutate({ renew: true })} disabled={change.isPending} title='The old address stops working'>
              Replace with a new address
            </Button>
          </section>
        </div>
      )}
    </Dialog>
  );
}
