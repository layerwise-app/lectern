import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

export const PageBar = ({ children }: { children?: ReactNode }) => (
  <header className='flex h-13 items-center gap-2 border-b px-4 max-sm:px-2'>
    <Link to='/' className='inline-flex min-h-9 items-center gap-2 px-2 text-sm font-semibold hover:bg-foreground/8'>
      <img src='/logo.svg' alt='' width={22} height={22} />
      Lectern
    </Link>
    <span className='ml-auto flex items-center gap-1'>{children}</span>
  </header>
);
