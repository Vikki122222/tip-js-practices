import assert from 'node:assert/strict';
import test from 'node:test';
import { createShutdown } from '../../src/lifecycle.js';

function setup({ hangs = false, timeoutMs = 100 } = {}) {
  const events = [];
  const server = {
    close(callback) {
      events.push('server');
      if (!hangs) {
        callback();
      }
    },
  };
  const pool = {
    async end() {
      events.push('pool');
    },
  };
  const logger = {
    info(event) {
      events.push(event);
    },
    error(event) {
      events.push(event);
    },
  };
  return { events, shutdown: createShutdown({ server, pool, logger, timeoutMs }) };
}

test('shutdown прекращает приём запросов, закрывает pool и пишет итоговый лог', async () => {
  const { shutdown, events } = setup();
  await shutdown('SIGTERM');
  assert.deepEqual(events, ['server', 'pool', 'shutdown_complete']);
});

test('повторный shutdown возвращает тот же promise и не закрывает ресурсы дважды', async () => {
  const { shutdown, events } = setup();
  const first = shutdown('SIGINT');
  assert.equal(shutdown('SIGTERM'), first);
  await first;
  assert.deepEqual(events, ['server', 'pool', 'shutdown_complete']);
});

test('shutdown завершается ошибкой после ограниченного таймаута', async () => {
  // Имитируем незавершённое закрытие HTTP-сервера, не ждём 10 секунд.
  const { shutdown, events } = setup({ hangs: true, timeoutMs: 20 });
  await assert.rejects(shutdown('SIGTERM'), /timeout/);
  assert.deepEqual(events, ['server', 'shutdown_failed']);
});
