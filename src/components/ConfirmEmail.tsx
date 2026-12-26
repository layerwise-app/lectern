import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { authClient } from '~/lib/auth-client';
import { Problem } from './AccountPage';
import { Button } from './ui/button';
import { Field } from './ui/input';

const CODE = { inputMode: 'numeric', autoComplete: 'one-time-code', pattern: '[0-9]{6}', maxLength: 6, required: true } as const;

export function CodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Field label='6-digit code' {...CODE} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} className='w-44 font-mono text-lg tracking-[0.3em]' />;
}

/** The code from the email that confirms an address. */
export function ConfirmEmail({ email, sent, onDone }: { email: string; sent: boolean; onDone: () => void }) {
  const [code, setCode] = useState('');
  const [isSent, setSent] = useState(sent);
  const send = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: 'email-verification' });
      if (error) throw new Error(error.status === 429 ? 'Too many codes were sent. Try again in an hour.' : 'The code could not be sent. Try again in a minute.');
    },
    onSuccess: () => {
      setSent(true);
      setCode('');
      confirm.reset();
    }
  });
  const confirm = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.verifyEmail({ email, otp: code });
      if (error) throw new Error(error.status === 403 || /attempts/i.test(error.message ?? '') ? 'That code was tried too often. Send a new one.' : 'That code is wrong or older than 5 minutes.');
    },
    onSuccess: onDone
  });
  return (
    <div className='flex flex-col gap-4'>
      {isSent ? (
        <form
          className='flex flex-col items-start gap-4'
          onSubmit={(e) => {
            e.preventDefault();
            confirm.mutate();
          }}
        >
          <CodeField value={code} onChange={setCode} />
          <Problem>{confirm.error?.message ?? send.error?.message}</Problem>
          <div className='flex flex-wrap items-center gap-4'>
            <Button type='submit' look='ink' disabled={code.length < 6 || confirm.isPending}>
              {confirm.isPending ? 'Checking' : 'Confirm email'}
            </Button>
            <Button look='text' onClick={() => send.mutate()} disabled={send.isPending}>
              {send.isSuccess ? 'New code sent' : 'Send a new code'}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <Problem>{send.error?.message}</Problem>
          <Button onClick={() => send.mutate()} disabled={send.isPending} className='self-start'>
            {send.isPending ? 'Sending' : 'Send a code'}
          </Button>
        </>
      )}
    </div>
  );
}
