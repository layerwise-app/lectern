import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '~/lib/utils';

const looks = {
  ink: 'bg-primary text-primary-foreground hover:bg-[#3a3a37]',
  live: 'bg-accent text-accent-foreground hover:bg-[#a92a08]',
  line: 'border border-foreground bg-card hover:bg-foreground hover:text-background',
  quiet: 'hover:bg-foreground/8',
  text: 'underline decoration-1 underline-offset-4 hover:text-accent'
} as const;

const sizes = {
  sm: 'min-h-8 px-2.5 text-sm',
  md: 'min-h-9 px-3.5 text-sm',
  lg: 'min-h-11 px-5 text-base',
  none: ''
} as const;

export function Button({ look = 'line', size = 'md', asChild, className, ...props }: ComponentProps<'button'> & { look?: keyof typeof looks; size?: keyof typeof sizes; asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button';
  return <Comp {...(asChild ? {} : { type: 'button' as const })} className={cn('inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-semibold transition-colors duration-100 disabled:pointer-events-none disabled:opacity-45', looks[look], look === 'text' ? '' : sizes[size], className)} {...props} />;
}
