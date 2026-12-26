import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { Problem } from '~/components/AccountPage';
import { ConfirmEmail } from '~/components/ConfirmEmail';
import { PageBar } from '~/components/PageBar';
import { PoweredBy } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { myUsage } from '~/lib/api.functions';
import { getAuthSession } from '~/lib/auth.functions';
import { limits, megabytes } from '~/lib/limits';
import { shelf } from '~/lib/shelf';
import { leave, startSync, syncNow, unsaved } from '~/lib/sync';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/dashboard')({
  beforeLoad: async () => {
    const session = await getAuthSession();
    if (!session) throw redirect({ to: '/sign-in', search: { next: '/dashboard' } });
    return { user: session.user };
  },
  loader: () => myUsage(),
  head: () => seo({ title: 'Your Lectern account', noindex: true }),
  component: AccountRoute
});

const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

function Meter({ name, now, of, words }: { name: string; now: number; of: number; words: string }) {
  return (
    <div className='border-t py-4'>
      <div className='flex items-baseline justify-between gap-4'>
        <h3 className='font-semibold'>{name}</h3>
        <span className='text-sm text-muted-foreground'>{words}</span>
      </div>
      <div className='mt-2.5 h-1.5 bg-muted' role='meter' aria-label={name} aria-valuenow={now} aria-valuemin={0} aria-valuemax={of} aria-valuetext={words}>
        <div className='h-full bg-foreground' style={{ width: `${Math.min(100, (now / of) * 100)}%` }} />
      </div>
    </div>
  );
}

function AccountRoute() {
  const { user } = Route.useRouteContext();
  const used = Route.useLoaderData();
  const router = useRouter();
  const decks = shelf.use((s) => s.decks);
  const mine = decks.filter((d) => d.owner === user.id).length;
  const [asking, setAsking] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => void startSync(), []);
  const out = async (sure = false) => {
    setProblem('');
    await syncNow();
    const left = await unsaved().catch(() => 0);
    if (left && !sure) return setAsking(left);
    try {
      await leave();
      window.location.assign('/');
    } catch {
      setProblem('Signing out did not work. Check your connection and try again.');
    }
  };
  return (
    <div className='flex min-h-dvh flex-col'>
      <PageBar>
        <Button look='quiet' asChild>
          <Link to='/shelf'>Shelf</Link>
        </Button>
      </PageBar>
      <main className='mx-auto w-full max-w-2xl flex-1 px-6 py-12'>
        <h1 className='text-3xl leading-tight'>{user.name}</h1>
        <p className='mt-1 break-all text-muted-foreground'>{user.email}</p>
        <p className='tag mt-2'>With Lectern since {day.format(new Date(user.createdAt))}</p>

        {!user.emailVerified && (
          <section className='mt-9 border border-accent px-5 py-5'>
            <h2 className='text-lg'>Confirm your email</h2>
            <p className='mt-1 mb-4 max-w-[52ch] text-sm text-muted-foreground'>If you forget your password, this address is the only way back to your decks.</p>
            <ConfirmEmail email={user.email} sent={false} onDone={() => void router.invalidate()} />
          </section>
        )}

        <section className='mt-10'>
          <h2 className='mb-3 text-lg'>Space</h2>
          <Meter name='Decks' now={mine} of={limits.decks} words={`${mine} of ${limits.decks}`} />
          <Meter name='Pictures' now={used.bytes} of={limits.accountBytes} words={`${megabytes(used.bytes)} of ${megabytes(limits.accountBytes)}`} />
        </section>

        <section className='mt-8 border-t pt-6'>
          <Problem>{problem}</Problem>
          <div className='flex flex-wrap items-center gap-4'>
            <Button onClick={() => void out()}>Sign out</Button>
            <p className='text-sm text-muted-foreground'>Your decks leave this browser and stay in your account.</p>
          </div>
        </section>
      </main>
      <footer className='border-t px-6 py-4'>
        <PoweredBy />
      </footer>
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={`${asking} ${asking === 1 ? 'deck has' : 'decks have'} changes your account does not have`}
        about='Signing out now removes them from this browser for good.'
        foot={
          <>
            <Button look='ink' onClick={() => setAsking(null)}>
              Stay signed in
            </Button>
            <Button onClick={() => void out(true)}>Sign out and lose them</Button>
          </>
        }
      >
        <p className='text-sm'>Connect to the internet and wait for “Saved to your account”, or export the decks first.</p>
      </Dialog>
    </div>
  );
}
