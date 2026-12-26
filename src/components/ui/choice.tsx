import { ToggleGroup as T } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '~/lib/utils';

/** 1 of a few: a row of words with the chosen one inked in. */
export function Choice<V extends string>({ label, value, options, onChange, className }: { label: string; value: V; options: { value: V; name: ReactNode }[]; onChange: (v: V) => void; className?: string }) {
  return (
    <T.Root type='single' aria-label={label} value={value} onValueChange={(v) => v && onChange(v as V)} className={cn('inline-flex border border-foreground bg-card', className)}>
      {options.map((o) => (
        <T.Item key={o.value} value={o.value} className='min-h-8 border-l border-foreground px-2.5 text-sm first:border-l-0 hover:bg-foreground/8 focus-visible:z-10 data-[state=on]:bg-foreground data-[state=on]:text-background'>
          {o.name}
        </T.Item>
      ))}
    </T.Root>
  );
}
