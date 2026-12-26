import { createFileRoute } from '@tanstack/react-router';
import { deps } from '~/server/request';
import { sharedPicture } from '~/server/shares';
import { pictureResponse } from './pictures.$hash';

export const Route = createFileRoute('/api/shared/$token/$hash')({
  server: {
    handlers: {
      GET: async ({ request, params }) =>
        // Kept for minutes only, so turning a link off takes effect.
        pictureResponse(await sharedPicture(deps(), params.token, params.hash, new URL(request.url).searchParams.get('grant') ?? ''), 'private, max-age=300')
    }
  }
});
