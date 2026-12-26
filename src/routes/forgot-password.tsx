import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { AccountPage, Problem } from '~/components/AccountPage';
import { CodeField } from '~/components/ConfirmEmail';
import { Button } from '~/components/ui/button';
import { Field } from '~/components/ui/input';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/forgot-password')({
  head: () => seo({ title: 'Reset your Lectern password', noindex: true }),
  component: ForgotPasswordPage
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const ask = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.requestPasswordReset({ email });
      if (error) throw new Error(error.status === 429 ? 'Too many codes were sent. Try again in an hour.' : 'The code could not be sent. Try again in a minute.');
    },
    onSuccess: () => {
      setCode('');
      reset.reset();
    }
  });
  const reset = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.resetPassword({ email, otp: code, password });
      if (error) throw new Error(error.status === 403 || /attempts/i.test(error.message ?? '') ? 'That code was tried too often. Ask for a new one.' : /password/i.test(error.message ?? '') ? error.message! : 'That code is wrong or older than 5 minutes.');
    },
    onSuccess: () => track('password_reset_completed')
  });
  const slide = '# Forget it, then set a new one';
  if (reset.isSuccess)
    return (
      <AccountPage title='Your password is changed' about='Every other device was signed out.' theme='atelier' slide={slide}>
        <Button asChild look='ink' size='lg'>
          <Link to='/sign-in'>Sign in</Link>
        </Button>
      </AccountPage>
    );
  return (
    <AccountPage title='Reset your password' about={ask.isSuccess ? `If ${email} has an account, a code is on its way. It works for 5 minutes.` : 'We send a 6-digit code to your email.'} theme='atelier' slide={slide}>
      {ask.isSuccess ? (
        <form
          className='flex flex-col gap-4'
          onSubmit={(e) => {
            e.preventDefault();
            reset.mutate();
          }}
        >
          <CodeField value={code} onChange={setCode} />
          <Field label='New password' type='password' autoComplete='new-password' minLength={8} maxLength={128} required hint='8 characters or more.' value={password} onChange={(e) => setPassword(e.target.value)} />
          <Problem>{reset.error?.message}</Problem>
          <div className='flex flex-wrap items-center gap-4'>
            <Button type='submit' look='ink' size='lg' disabled={code.length < 6 || reset.isPending}>
              {reset.isPending ? 'Changing' : 'Change password'}
            </Button>
            <Button look='text' className='text-sm' onClick={() => ask.reset()}>
              Send another code
            </Button>
          </div>
        </form>
      ) : (
        <form
          className='flex flex-col gap-4'
          onSubmit={(e) => {
            e.preventDefault();
            ask.mutate();
          }}
        >
          <Field label='Email' type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Problem>{ask.error?.message}</Problem>
          <Button type='submit' look='ink' size='lg' disabled={ask.isPending}>
            {ask.isPending ? 'Sending' : 'Send a code'}
          </Button>
        </form>
      )}
      <p className='mt-6 text-sm'>
        <Link to='/sign-in' className='underline underline-offset-4 hover:text-accent'>
          Back to sign in
        </Link>
      </p>
    </AccountPage>
  );
}
