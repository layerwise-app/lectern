import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import type { Phone, Wishes } from './session';

function Code({ url }: { url: string }) {
  const { d, n } = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(url);
    q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { d, n };
  }, [url]);
  return (
    <svg viewBox={`-3 -3 ${n + 6} ${n + 6}`} role='img' aria-label='Code to scan with your phone' className='w-52 bg-white' shapeRendering='crispEdges'>
      <path d={d} fill='#161615' />
    </svg>
  );
}

/** Turns a phone into the remote. */
export function PhonePanel({ phone, wish, onClose }: { phone: Phone; wish: (w: Wishes) => void; onClose: () => void }) {
  const line = 'text-sm text-lectern-soft';
  return (
    <aside aria-label='Phone remote' className='absolute right-4 bottom-16 z-30 w-72 border border-lectern-rule bg-lectern p-5 text-background'>
      <div className='flex items-baseline justify-between'>
        <h2 className='text-base'>Phone remote</h2>
        <button type='button' className='min-h-8 text-sm underline underline-offset-4' onClick={onClose}>
          Close
        </button>
      </div>
      <div className='mt-3 flex flex-col gap-3' aria-live='polite'>
        {phone.status === 'starting' && <p className={line}>Making a code</p>}
        {phone.status === 'waiting' && phone.url && (
          <>
            <Code url={phone.url} />
            <p className={line}>Scan this with your phone. The code works once and ends with the talk.</p>
          </>
        )}
        {phone.status === 'joined' && <p>Your phone is connected. It shows the notes and the clock.</p>}
        {phone.status === 'lost' && <p>Your phone lost its connection. The keyboard still works, and the phone comes back by itself.</p>}
        {phone.status === 'failed' &&
          (phone.error === 'account' ? (
            <p className={line}>
              The remote needs an account, so only your phone can join.{' '}
              <a href='/sign-in' target='_blank' className='text-background underline underline-offset-4'>
                Sign in
              </a>{' '}
              and start the talk again.
            </p>
          ) : (
            <p>{phone.error}</p>
          ))}
        {(phone.status === 'joined' || phone.status === 'lost' || phone.status === 'waiting') && (
          <button type='button' className='min-h-9 self-start border border-lectern-soft px-3 text-sm font-semibold hover:bg-background hover:text-lectern' onClick={() => wish({ type: 'phone', on: false })}>
            {phone.status === 'waiting' ? 'Cancel' : 'Disconnect the phone'}
          </button>
        )}
      </div>
    </aside>
  );
}
