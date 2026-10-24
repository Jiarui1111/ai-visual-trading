import type { ObservationRun, ObservationSnapshot } from '../../shared/observation.ts';

export interface ObservationView {
  snapshot(): ObservationSnapshot;
  getRun(id: string): ObservationRun | null;
}

export function handleObservationRequest(request: Request, view?: ObservationView): Response | null {
  const path = new URL(request.url).pathname;
  if (path !== '/api/observation' && !path.startsWith('/api/observation/')) return null;
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
  if (!view) return json({ error: 'observation_unavailable' }, 503);
  if (path === '/api/observation') return json(view.snapshot());
  const match = /^\/api\/observation\/runs\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.exec(path);
  if (!match) return json({ error: 'not_found' }, 404);
  const run = view.getRun(match[1]);
  return run ? json(run) : json({ error: 'not_found' }, 404);
}
