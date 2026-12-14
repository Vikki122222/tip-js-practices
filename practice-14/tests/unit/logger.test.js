import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { createLogger, requestLogger } from '../../src/logger.js';

function setup(level = 'info') {
  const lines = [];
  const logger = createLogger({
    level,
    output: (line) => lines.push(line),
    clock: () => new Date('2026-01-01T00:00:00Z'),
  });
  return { logger, lines };
}

test('logger пишет одну JSON-запись с обязательными полями', () => {
  const { logger, lines } = setup();
  logger.info('started', { port: 5505 });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].split('\n').length, 2);
  assert.deepEqual(JSON.parse(lines[0]), {
    timestamp: '2026-01-01T00:00:00.000Z',
    level: 'info',
    event: 'started',
    port: 5505,
  });
});

test('logger отбрасывает события ниже настроенного уровня', () => {
  const { logger, lines } = setup('warn');
  logger.debug('a');
  logger.info('b');
  logger.warn('c');
  logger.error('d');
  assert.deepEqual(
    lines.map((line) => JSON.parse(line).level),
    ['warn', 'error'],
  );
});

test('logger скрывает password, authorization, cookie и connectionString', () => {
  const { logger, lines } = setup();
  const fields = {
    PASSWORD: 'secret',
    nested: { authorization: 'token', list: [{ Cookie: 'cookie', connectionString: 'url' }] },
  };
  logger.info('safe', fields);
  const parsed = JSON.parse(lines[0]);
  assert.equal(parsed.PASSWORD, '[REDACTED]');
  assert.equal(parsed.nested.authorization, '[REDACTED]');
  assert.deepEqual(parsed.nested.list, [{ Cookie: '[REDACTED]', connectionString: '[REDACTED]' }]);
  assert.equal(fields.PASSWORD, 'secret');
});

test('requestLogger возвращает X-Request-Id и фиксирует метод, путь, статус и durationMs', () => {
  const { logger, lines } = setup();
  const res = new EventEmitter();
  const headers = {};
  res.setHeader = (key, value) => {
    headers[key] = value;
  };
  res.statusCode = 201;
  const times = [10, 14.2];
  let nextCalled = false;
  // Подставляем часы и id, чтобы тест не зависел от реального времени.
  requestLogger({ logger, createRequestId: () => 'request-1', clock: () => times.shift() })(
    { method: 'POST', originalUrl: '/api/tasks?password=secret' },
    res,
    () => {
      nextCalled = true;
    },
  );
  assert.equal(headers['X-Request-Id'], 'request-1');
  assert.equal(nextCalled, true);
  assert.equal(lines.length, 0);
  res.emit('finish');
  const parsed = JSON.parse(lines[0]);
  assert.equal(parsed.event, 'http_request');
  assert.equal(parsed.requestId, 'request-1');
  assert.equal(parsed.method, 'POST');
  assert.equal(parsed.path, '/api/tasks');
  assert.equal(parsed.status, 201);
  assert.ok(Math.abs(parsed.durationMs - 4.2) < 0.00001);
});
