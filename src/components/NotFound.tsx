import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { PageBar } from './PageBar';
import { Button } from './ui/button';

export function NotFound({ children }: { children?: ReactNode }) {
  return (
    <div className='flex min-h-dvh flex-col'>
      <PageBar />
      <main className='flex flex-1 flex-col items-start justify-center px-6 sm:px-16'>
        <h1 className='text-4xl leading-none sm:text-6xl'>This page is blank.</h1>
        <div className='mt-4 max-w-[48ch] text-muted-foreground'>{children ?? 'Nothing is kept at this address. It may have moved, or the link lost a letter on the way.'}</div>
        <Button asChild look='ink' className='mt-7'>
          <Link to='/'>Go to the bench</Link>
        </Button>
      </main>
    </div>
  );
}
