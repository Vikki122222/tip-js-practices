import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/logger.js';
import { startServer, request } from '../support/http.js';

async function run(t, store, options = {}) {
  const server = await startServer(createApp({ store, releaseVersion: '1.0.0', ...options }));
  t.after(server.close);
  return server.origin;
}

test('GET /health/live отвечает 200 без обращения к PostgreSQL', async (t) => {
  // Любое обращение к fake store приводит к ошибке.
  const store = new Proxy(
    {},
    {
      get() {
        throw new Error('Unexpected database access');
      },
    },
  );
  const origin = await run(t, store);
  const { response, body } = await request(origin, '/health/live');
  assert.equal(response.status, 200);
  assert.deepEqual(body, { status: 'ok' });
});

test('GET /health/ready отвечает 200 и сообщает версию при доступной базе', async (t) => {
  let calls = 0;
  const lines = [];
  const logger = createLogger({ output: (line) => lines.push(line) });
  const origin = await run(
    t,
    {
      async ping() {
        calls++;
        return true;
      },
    },
    { logger },
  );
  const { response, body } = await request(origin, '/health/ready');
  assert.equal(response.status, 200);
  assert.deepEqual(body, { status: 'ready', version: '1.0.0' });
  assert.equal(calls, 1);
  const entry = JSON.parse(lines[0]);
  assert.equal(entry.requestId, response.headers.get('x-request-id'));
  assert.equal(entry.path, '/health/ready');
  assert.equal(entry.status, 200);
});

test('GET /health/ready отвечает 503 без внутренних деталей при отказе базы', async (t) => {
  const origin = await run(t, {
    async ping() {
      throw new Error('SQLSTATE 08006 password=secret');
    },
  });
  const { response, body } = await request(origin, '/health/ready');
  assert.equal(response.status, 503);
  assert.deepEqual(body, { status: 'not_ready', version: '1.0.0' });
});

test('Вариант 3: зависший ping ограничен таймаутом и возвращает 503', async (t) => {
  // Promise намеренно не завершается; клиент не должен ждать его бесконечно.
  const origin = await run(t, { ping: () => new Promise(() => {}) }, { readinessTimeoutMs: 20 });
  const { response, body } = await request(origin, '/health/ready', {
    signal: AbortSignal.timeout(2000),
  });
  assert.equal(response.status, 503);
  assert.deepEqual(body, { status: 'not_ready', version: '1.0.0' });
  assert.equal((await request(origin, '/health/live')).response.status, 200);
});
