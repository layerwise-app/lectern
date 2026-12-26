import { createMiddleware } from '@tanstack/react-start';
import { getRequest, setResponseStatus } from '@tanstack/react-start/server';
import { UserError } from '~/server/deps';
import { deps, explain, sameOrigin, userOf } from '~/server/request';

/** What every server function passes through. The browser gets an empty shell. */
const guarded = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  if (!sameOrigin(getRequest())) {
    setResponseStatus(403);
    throw new UserError('This request came from another site.', 403);
  }
  try {
    return await next({ context: { deps: deps() } });
  } catch (error) {
    // Redirects and responses are thrown too; they pass through.
    if (!(error instanceof Error)) throw error;
    const e = explain(error);
    setResponseStatus(e.status);
    throw new Error(e.message);
  }
});

export const open = guarded;

export const signedIn = createMiddleware({ type: 'function' })
  .middleware([guarded])
  .server(async ({ next }) => {
    const user = await userOf(getRequest());
    if (!user) throw new UserError('Sign in to do this.', 401);
    return next({ context: { userId: user.id } });
  });
