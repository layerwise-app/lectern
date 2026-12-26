import { Dialog as D } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '~/lib/utils';

/** A sheet laid over the bench. Full height on a phone. */
export function Dialog({ open, onClose, title, about, children, className, foot }: { open: boolean; onClose: () => void; title: string; about?: ReactNode; children: ReactNode; className?: string; foot?: ReactNode }) {
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className='veil' />
        <D.Content
          {...(about ? {} : { 'aria-describedby': undefined })}
          className={cn('fixed left-1/2 top-1/2 z-50 flex max-h-[min(92dvh,56rem)] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col border border-foreground bg-card outline-none max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[94dvh] max-sm:w-full max-sm:translate-y-0 max-sm:border-x-0 max-sm:border-b-0', className)}
        >
          <header className='flex items-start justify-between gap-6 border-b px-5 py-4 sm:px-6'>
            <div>
              <D.Title className='text-lg leading-tight'>{title}</D.Title>
              {about && <D.Description className='mt-1 max-w-[52ch] text-sm text-muted-foreground'>{about}</D.Description>}
            </div>
            <D.Close className='-mr-2 min-h-8 px-2 text-sm font-semibold hover:bg-foreground/8'>Close</D.Close>
          </header>
          <div className='min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6'>{children}</div>
          {foot && <footer className='flex flex-wrap items-center gap-3 border-t px-5 py-3.5 sm:px-6'>{foot}</footer>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
