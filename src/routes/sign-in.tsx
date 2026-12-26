import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { AccountPage, Problem, safeNext } from '~/components/AccountPage';
import { Button } from '~/components/ui/button';
import { Field } from '~/components/ui/input';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/sign-in')({
  validateSearch: (s: Record<string, unknown>): { next?: string } => (safeNext(s.next) ? { next: safeNext(s.next) } : {}),
  head: () => seo({ title: 'Sign in to Lectern', noindex: true }),
  component: SignInPage
});

function SignInPage() {
  const { next } = Route.useSearch();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const signIn = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.signIn.email({ email, password });
      if (error) throw new Error(error.status === 401 ? 'That email and password do not match.' : (error.message ?? 'Signing in did not work. Try again.'));
    },
    onSuccess: () => {
      track('login_completed', { method: 'password' });
      window.location.assign(next ?? '/shelf');
    }
  });
  return (
    <AccountPage title='Sign in' about='Your decks on every device, and a link to share each one.' theme='observatory' slide={'# Pick up where you stopped'}>
      <form
        className='flex flex-col gap-4'
        onSubmit={(e) => {
          e.preventDefault();
          signIn.mutate();
        }}
      >
        <Field label='Email' type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label='Password' type='password' autoComplete='current-password' required value={password} onChange={(e) => setPassword(e.target.value)} />
        <Problem>{signIn.error?.message}</Problem>
        <Button type='submit' look='ink' size='lg' disabled={signIn.isPending || signIn.isSuccess}>
          {signIn.isPending || signIn.isSuccess ? 'Signing in' : 'Sign in'}
        </Button>
      </form>
      <p className='mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm'>
        <Link to='/sign-up' search={next ? { next } : {}} className='font-semibold underline underline-offset-4 hover:text-accent'>
          Create an account
        </Link>
        <Link to='/forgot-password' className='underline underline-offset-4 hover:text-accent'>
          Forgot your password?
        </Link>
      </p>
    </AccountPage>
  );
}
