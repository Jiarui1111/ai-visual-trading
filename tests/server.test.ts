import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApplicationServer } from '../src/server/index.ts';

test('HTTP server serves the scenario and only approved static assets', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'trading-office-'));
  await writeFile(join(directory, 'index.html'), '<h1>office</h1>');
  await writeFile(join(directory, 'app.js'), 'console.log("office")');
  const server = createApplicationServer(directory);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('missing test port');
    const origin = `http://127.0.0.1:${address.port}`;
    const page = await fetch(origin);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy') ?? '', /default-src 'self'/);
    assert.match(await page.text(), /office/);
    const scenario = await fetch(`${origin}/api/scenarios/office-shift`);
    assert.equal(scenario.status, 200);
    assert.equal((await scenario.json()).kind, 'sample_replay');
    const unknown = await fetch(`${origin}/package.json`);
    assert.equal(unknown.status, 404);
    const write = await fetch(`${origin}/api/scenarios/office-shift`, { method: 'POST' });
    assert.equal(write.status, 405);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});
