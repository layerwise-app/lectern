import { Link, useRouter } from '@tanstack/react-router';
import type { ErrorComponentProps } from '@tanstack/react-router';
import { PageBar } from './PageBar';
import { Button } from './ui/button';

export function DefaultCatchBoundary({ error }: ErrorComponentProps) {
  const router = useRouter();
  console.error(error);
  return (
    <div className='flex min-h-dvh flex-col'>
      <PageBar />
      <main className='flex flex-1 flex-col items-start justify-center px-6 sm:px-16'>
        <h1 className='text-4xl leading-none sm:text-6xl'>Something jammed.</h1>
        <p className='mt-4 max-w-[52ch] text-muted-foreground'>Your decks are safe in this browser. Try again, and if it keeps happening, reload the page.</p>
        {import.meta.env.DEV && <pre className='mt-4 max-w-full overflow-auto border p-3 font-mono text-xs'>{error instanceof Error ? error.message : String(error)}</pre>}
        <div className='mt-7 flex gap-3'>
          <Button look='ink' onClick={() => void router.invalidate()}>
            Try again
          </Button>
          <Button asChild>
            <Link to='/'>Go to the bench</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
