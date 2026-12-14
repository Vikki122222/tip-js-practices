import assert from 'node:assert/strict';
import test from 'node:test';
import { readConfig } from '../../src/config.js';

const env = { DATABASE_URL: 'postgresql://example' };

// Проверяем адрес, используемый при запуске API внутри контейнера.
test('readConfig читает API_HOST и отклоняет пробельное значение', () => {
  assert.equal(readConfig({ ...env, API_HOST: '0.0.0.0' }).host, '0.0.0.0');
  for (const API_HOST of ['', 'a b', ' ', 'a'.repeat(256)]) {
    assert.throws(() => readConfig({ ...env, API_HOST }), /API_HOST/);
  }
});

test('readConfig применяет безопасные значения NODE_ENV, LOG_LEVEL и RELEASE_VERSION', () => {
  const config = readConfig(env);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.environment, 'development');
  assert.equal(config.logLevel, 'info');
  assert.equal(config.releaseVersion, '0.0.0-local');
  const production = readConfig({
    ...env,
    NODE_ENV: 'production',
    LOG_LEVEL: 'warn',
    RELEASE_VERSION: '1.0.0',
  });
  assert.equal(production.environment, 'production');
  assert.equal(production.logLevel, 'warn');
  assert.equal(production.releaseVersion, '1.0.0');
});

test('readConfig отклоняет неизвестные environment, log level и release version', () => {
  assert.throws(() => readConfig({ ...env, NODE_ENV: 'stage' }), /NODE_ENV/);
  assert.throws(() => readConfig({ ...env, LOG_LEVEL: 'trace' }), /LOG_LEVEL/);
  for (const RELEASE_VERSION of ['', 'a b', 'x'.repeat(65)]) {
    assert.throws(() => readConfig({ ...env, RELEASE_VERSION }), /RELEASE_VERSION/);
  }
});

test('readConfig запрещает ENABLE_DEBUG_RESET=true в production', () => {
  assert.throws(
    () => readConfig({ ...env, NODE_ENV: 'production', ENABLE_DEBUG_RESET: 'true' }),
    /ENABLE_DEBUG_RESET/,
  );
  assert.equal(readConfig({ ...env, NODE_ENV: 'production' }).enableDebugReset, false);
});
