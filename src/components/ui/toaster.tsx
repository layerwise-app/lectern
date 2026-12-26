import { Toaster as Sonner } from 'sonner';

export const Toaster = () => (
  <Sonner
    position='bottom-center'
    duration={6000}
    toastOptions={{
      unstyled: true,
      classNames: {
        toast: 'flex font-sans w-[min(26rem,calc(100vw-2rem))] items-center gap-4 border border-foreground bg-foreground px-4 py-3 text-sm text-background',
        content: 'flex-1',
        actionButton: 'min-h-7 shrink-0 font-semibold underline underline-offset-4',
        closeButton: 'hidden'
      }
    }}
  />
);
