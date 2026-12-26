import { type ComponentProps, type ReactNode, useId } from 'react';
import { cn } from '~/lib/utils';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn('h-10 w-full min-w-0 border border-input bg-card px-3 text-base text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive disabled:opacity-50 max-sm:text-[16px]', className)} {...props} />;
}

/** A labeled input with its hint or its error under it. */
export function Field({ label, hint, error, children, ...props }: ComponentProps<'input'> & { label: string; hint?: ReactNode; error?: ReactNode }) {
  const id = useId();
  const about = error || hint ? `${id}-about` : undefined;
  return (
    <div className='flex flex-col gap-1.5'>
      <label htmlFor={id} className='text-sm font-semibold'>
        {label}
      </label>
      <Input id={id} aria-describedby={about} aria-invalid={error ? true : undefined} {...props} />
      {about && (
        <p id={about} className={cn('text-sm', error ? 'text-destructive' : 'text-muted-foreground')}>
          {error || hint}
        </p>
      )}
      {children}
    </div>
  );
}
