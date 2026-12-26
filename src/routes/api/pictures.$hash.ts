import { createFileRoute } from '@tanstack/react-router';
import { limits, megabytes } from '~/lib/limits';
import type { StorageObjectBody } from '~/lib/storage';
import { getPicture, putPicture } from '~/server/pictures';
import { deps, explain, sameOrigin, userOf } from '~/server/request';

export const pictureResponse = (o: StorageObjectBody | null, cache: string) =>
  o
    ? new Response(o.body, {
        headers: {
          'content-type': o.contentType,
          'cache-control': cache,
          // Shown as a picture and nothing else, even when opened alone.
          'x-content-type-options': 'nosniff',
          'content-security-policy': "default-src 'none'; sandbox",
          'x-robots-tag': 'noindex'
        }
      })
    : new Response('Not found', { status: 404 });

const refuse = (message: string, status: number) => Response.json({ message }, { status });

export const Route = createFileRoute('/api/pictures/$hash')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const user = await userOf(request);
        if (!user) return refuse('Sign in to see this picture.', 401);
        return pictureResponse(await getPicture(deps(), user.id, params.hash), 'private, max-age=31536000, immutable');
      },
      PUT: async ({ request, params }) => {
        if (!sameOrigin(request)) return refuse('This request came from another site.', 403);
        const user = await userOf(request);
        if (!user) return refuse('Sign in to save this picture.', 401);
        if (Number(request.headers.get('content-length')) > limits.pictureBytes) return refuse(`This picture is too large. The limit is ${megabytes(limits.pictureBytes)}.`, 413);
        const q = new URL(request.url).searchParams;
        try {
          await putPicture(deps(), user.id, { hash: params.hash, bytes: await request.arrayBuffer(), width: Number(q.get('w')), height: Number(q.get('h')), lum: q.get('lum') ?? '' });
          return Response.json({ ok: true });
        } catch (error) {
          const e = explain(error);
          return refuse(e.message, e.status);
        }
      }
    }
  }
});
