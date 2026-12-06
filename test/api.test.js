// Plain Node test runner -- no Jest, no extra dependencies.
// Run with: npm test
//
// Why tests matter here: in CI/CD these run automatically on every push.
// If they fail, the pipeline stops and the broken code never reaches AWS.
// That gate is the whole point of "CI" (Continuous Integration).
const test = require('node:test');
const assert = require('node:assert');

const { createApp } = require('../src/app');

// Start the app on a random free port, run a request, then shut it down.
async function withServer(fn) {
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('GET / returns a greeting payload', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.ok(body.message.includes('container'));
    assert.ok(body.servedBy, 'should report the hostname that served it');
  });
});

test('GET /healthz returns ok', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/healthz`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await res.json()).status, 'okay');
  });
});

test('notes can be created, listed and deleted', async () => {
  await withServer(async (base) => {
    const created = await fetch(`${base}/api/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'learn docker' }),
    });
    assert.strictEqual(created.status, 201);
    const note = await created.json();

    const list = await (await fetch(`${base}/api/notes`)).json();
    assert.ok(list.notes.some((n) => n.id === note.id));

    const del = await fetch(`${base}/api/notes/${note.id}`, { method: 'DELETE' });
    assert.strictEqual(del.status, 204);
  });
});

test('POST /api/notes rejects an empty body', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    });
    assert.strictEqual(res.status, 400);
  });
});

test('unknown routes return 404', async () => {
  await withServer(async (base) => {
    assert.strictEqual((await fetch(`${base}/nope`)).status, 404);
  });
});

test('GET /api/info returns server details', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/info`);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.ok(body.node.startsWith('v'), 'node version hona chahiye');
    assert.strictEqual(typeof body.uptimeSeconds, 'number');
    assert.strictEqual(typeof body.memoryMB, 'number');
  });
});
