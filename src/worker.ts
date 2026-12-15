import { ApiError, enforceLimit, failure, json, type Limiter } from './server/http';
import { checkPublishHeaders, diagram, galleryQuery, readBody } from './server/validation';
import { detail, insert, list, type Database } from './server/database';

export interface Env {
  DB: Database;
  ASSETS: { fetch(request: Request): Promise<Response> };
  PUBLISH_LIMIT: Limiter;
  READ_LIMIT: Limiter;
}

function method(request: Request, allowed: string) {
  if (request.method !== allowed) throw new ApiError(405, 'Method not allowed', { Allow: allowed });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
    let operation = 'route';
    try {
      if (path === '/api/health') {
        method(request, 'GET');
        return json({ ok: true });
      }
      if (path === '/api/diagrams') {
        operation = 'publish';
        method(request, 'POST');
        checkPublishHeaders(request, url.origin);
        await enforceLimit(request, env.PUBLISH_LIMIT);
        const input = diagram(await readBody(request));
        const id = await insert(env.DB, input);
        return json({ id, shareUrl: url.origin + '/d/' + id }, 201);
      }
      if (path === '/api/gallery') {
        operation = 'gallery';
        method(request, 'GET');
        const query = galleryQuery(url);
        await enforceLimit(request, env.READ_LIMIT);
        return json(await list(env.DB, query));
      }
      const match = path.match(/^\/api\/diagrams\/([a-z0-9_-]{6,64})$/i);
      if (match) {
        operation = 'detail';
        method(request, 'GET');
        await enforceLimit(request, env.READ_LIMIT);
        return json({ item: await detail(env.DB, match[1]) });
      }
      throw new ApiError(404, 'Not found');
    } catch (error) {
      return failure(error, operation);
    }
  },
};
