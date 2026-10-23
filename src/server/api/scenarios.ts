import { officeShift } from '../scenarios/officeShift.ts';

export function handleApiRequest(request: Request): Response | null {
  const path = new URL(request.url).pathname;
  if (!path.startsWith('/api/')) return null;
  if (path !== '/api/scenarios/office-shift') return new Response('Not found', { status: 404 });
  if (request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
  }
  return Response.json(officeShift, {
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
