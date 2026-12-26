import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { AccountPage, Problem, safeNext } from '~/components/AccountPage';
import { ConfirmEmail } from '~/components/ConfirmEmail';
import { Button } from '~/components/ui/button';
import { Field } from '~/components/ui/input';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { refreshUser } from '~/lib/sync';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/sign-up')({
  validateSearch: (s: Record<string, unknown>): { next?: string } => (safeNext(s.next) ? { next: safeNext(s.next) } : {}),
  head: () => seo({ title: 'Create a Lectern account', noindex: true }),
  component: SignUpPage
});

function SignUpPage() {
  const { next } = Route.useSearch();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const leave = () => window.location.assign(next ?? '/shelf');
  const signUp = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.signUp.email({ name, email, password });
      if (error) throw new Error(error.code?.startsWith('USER_ALREADY_EXISTS') ? 'There is already an account with this email. Sign in instead.' : (error.message ?? 'The account could not be created. Try again.'));
      // The decks in this browser move in right away.
      await refreshUser();
    },
    onSuccess: () => track('signup_completed', { method: 'password' })
  });
  if (signUp.isSuccess)
    return (
      <AccountPage
        title='Confirm your email'
        about={
          <>
            We sent a code to <b className='wrap-anywhere text-foreground'>{email}</b>. It works for 5 minutes. Your decks are already in your account.
          </>
        }
        theme='broadside'
        slide={'# Check your mail'}
      >
        <ConfirmEmail email={email} sent onDone={leave} />
        <Button look='text' className='mt-6 text-sm' onClick={leave}>
          Do this later
        </Button>
      </AccountPage>
    );
  return (
    <AccountPage title='Create an account' about='The decks in this browser come with you. Writing, presenting, and exporting stay free of accounts.' theme='broadside' slide={'# Every deck on every device'}>
      <form
        className='flex flex-col gap-4'
        onSubmit={(e) => {
          e.preventDefault();
          signUp.mutate();
        }}
      >
        <Field label='Name' autoComplete='name' required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <Field label='Email' type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label='Password' type='password' autoComplete='new-password' minLength={8} maxLength={128} required hint='8 characters or more.' value={password} onChange={(e) => setPassword(e.target.value)} />
        <Problem>{signUp.error?.message}</Problem>
        <Button type='submit' look='ink' size='lg' disabled={signUp.isPending}>
          {signUp.isPending ? 'Creating your account' : 'Create account'}
        </Button>
      </form>
      <p className='mt-6 text-sm'>
        Already have one?{' '}
        <Link to='/sign-in' search={next ? { next } : {}} className='font-semibold underline underline-offset-4 hover:text-accent'>
          Sign in
        </Link>
      </p>
    </AccountPage>
  );
}
