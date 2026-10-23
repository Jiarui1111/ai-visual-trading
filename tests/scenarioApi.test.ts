import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApiRequest } from '../src/server/api/scenarios.ts';

test('scenario API returns labeled sample data without trade credentials', async () => {
  const response = handleApiRequest(new Request('http://localhost/api/scenarios/office-shift'));
  assert.ok(response);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.kind, 'sample_replay');
  assert.equal(body.openingBalance, 1000);
  assert.deepEqual(body.market, { symbol: 'LUMA', chain: 'Solana' });
  assert.equal(body.events.length, 11);
  assert.ok(body.events[1].candidates.every((candidate: { address: string }) => candidate.address.startsWith('EXAMPLE-')));
});

test('scenario API refuses writes and unknown routes', () => {
  const write = handleApiRequest(new Request('http://localhost/api/scenarios/office-shift', { method: 'POST' }));
  assert.equal(write?.status, 405);
  const missing = handleApiRequest(new Request('http://localhost/api/scenarios/missing'));
  assert.equal(missing?.status, 404);
});
