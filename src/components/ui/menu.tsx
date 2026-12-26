import { DropdownMenu as M } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '~/lib/utils';

export function Menu({ trigger, children, align = 'end', className }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'end'; className?: string }) {
  return (
    <M.Root>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content align={align} sideOffset={6} collisionPadding={8} className={cn('z-50 max-h-[min(34rem,var(--radix-dropdown-menu-content-available-height))] min-w-56 overflow-y-auto border border-foreground bg-popover py-1.5 text-sm', className)}>
          {children}
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}

const row = 'flex min-h-9 cursor-pointer items-center justify-between gap-6 px-3.5 py-1.5 outline-none select-none data-[highlighted]:bg-foreground data-[highlighted]:text-background data-[disabled]:pointer-events-none data-[disabled]:opacity-45 max-sm:min-h-11';

export function MenuItem({ children, keys, about, onSelect, disabled, href, danger }: { children: ReactNode; keys?: string; about?: string; onSelect?: () => void; disabled?: boolean; href?: string; danger?: boolean }) {
  const inner = (
    <>
      <span>
        <span className={cn('font-semibold', danger && 'text-destructive in-data-[highlighted]:text-inherit')}>{children}</span>
        {about && <span className='block max-w-60 text-xs opacity-75'>{about}</span>}
      </span>
      {keys && <span className='font-mono text-2xs opacity-75'>{keys}</span>}
    </>
  );
  return href ? (
    <M.Item asChild className={row}>
      <a href={href}>{inner}</a>
    </M.Item>
  ) : (
    <M.Item className={row} disabled={disabled} onSelect={() => onSelect?.()}>
      {inner}
    </M.Item>
  );
}

export const MenuLabel = ({ children }: { children: ReactNode }) => <M.Label className='tag px-3.5 pt-2 pb-1'>{children}</M.Label>;
export const MenuRule = () => <M.Separator className='my-1.5 h-px bg-border' />;
