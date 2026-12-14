import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../../src/app.js';
import { createFakeStore } from '../support/fake-store.js';
import { request, startServer } from '../support/http.js';

async function withApi(options, run) {
  const running = await startServer(createApp(options));
  try {
    await run(running.origin);
  } finally {
    await running.close();
  }
}

function json(value, method = 'POST') {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  };
}

test('health подтверждает БД и не раскрывает Express', async () => {
  await withApi({ store: createFakeStore() }, async (origin) => {
    const { response, body } = await request(origin, '/api/health');
    assert.equal(response.status, 200);
    assert.deepEqual(body, { data: { status: 'ok', database: 'connected' } });
    assert.equal(response.headers.get('x-powered-by'), null);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });
});

test('GET списка применяет четыре фильтра', async () => {
  await withApi({ store: createFakeStore() }, async (origin) => {
    const answer = await request(
      origin,
      '/api/tasks?completed=false&priority=high&categoryId=2&q=%D0%BC%D0%BE%D0%B4%D0%B5%D0%BB%D1%8C',
    );
    assert.equal(answer.response.status, 200);
    assert.deepEqual(
      answer.body.data.map((task) => task.id),
      [4],
    );
    assert.equal(answer.body.meta.total, 1);
  });
});

test('GET по id различает неверный, отсутствующий и существующий id', async () => {
  await withApi({ store: createFakeStore() }, async (origin) => {
    assert.equal((await request(origin, '/api/tasks/0')).response.status, 400);
    assert.equal((await request(origin, '/api/tasks/999')).response.status, 404);
    const found = await request(origin, '/api/tasks/4');
    assert.equal(found.response.status, 200);
    assert.equal(found.body.data.title, 'Подготовить модель задач');
  });
});

test('POST → PATCH → DELETE сохраняет контракт', async () => {
  await withApi({ store: createFakeStore() }, async (origin) => {
    const created = await request(
      origin,
      '/api/tasks',
      json({ title: '  Проверить тесты  ', priority: 'high', categoryId: 2 }),
    );
    assert.equal(created.response.status, 201);
    assert.equal(created.body.data.title, 'Проверить тесты');
    assert.equal(created.response.headers.get('location'), `/api/tasks/${created.body.data.id}`);

    const updated = await request(
      origin,
      `/api/tasks/${created.body.data.id}`,
      json({ completed: true }, 'PATCH'),
    );
    assert.equal(updated.response.status, 200);
    assert.equal(updated.body.data.completed, true);
    assert.equal(updated.body.data.title, 'Проверить тесты');

    const deleted = await request(origin, `/api/tasks/${created.body.data.id}`, {
      method: 'DELETE',
    });
    assert.equal(deleted.response.status, 204);
    assert.equal(deleted.body, null);
  });
});

test('debug reset доступен только при явном включении', async () => {
  await withApi({ store: createFakeStore() }, async (origin) => {
    assert.equal(
      (await request(origin, '/api/debug/reset', { method: 'POST' })).response.status,
      404,
    );
  });
  await withApi({ store: createFakeStore(), enableDebugReset: true }, async (origin) => {
    const answer = await request(origin, '/api/debug/reset', { method: 'POST' });
    assert.equal(answer.response.status, 200);
    assert.deepEqual(answer.body, { data: { reset: true, total: 3 } });
  });
});

test('POST отклоняет неверный media type, пустой и сломанный JSON', async () => {
  await withApi({ store: createFakeStore() }, async (origin) => {
    for (const [type, body, status, code] of [
      ['text/plain', '{}', 415, 'UNSUPPORTED_MEDIA_TYPE'],
      ['application/json', '', 400, 'INVALID_JSON'],
      ['application/json', '{', 400, 'INVALID_JSON'],
    ]) {
      const answer = await request(origin, '/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': type },
        body,
      });
      assert.equal(answer.response.status, status);
      assert.match(answer.response.headers.get('content-type'), /application\/json/);
      assert.equal(answer.body.error.code, code);
    }
  });
});
test('валидация отклоняет неизвестное поле и несуществующую категорию без изменения данных', async () => {
  await withApi({ store: createFakeStore() }, async (origin) => {
    const before = (await request(origin, '/api/tasks')).body;
    const cases = [
      [{ title: 'X', priority: 'high', categoryId: 2, extra: true }, 'extra'],
      [{ title: 'X', priority: 'high', categoryId: 99 }, 'categoryId'],
    ];
    for (const [value, field] of cases) {
      const answer = await request(origin, '/api/tasks', json(value));
      assert.equal(answer.response.status, 400);
      assert.equal(answer.body.error.code, 'VALIDATION_ERROR');
      assert.ok(Object.hasOwn(answer.body.error.details, field));
    }
    const patch = await request(
      origin,
      '/api/tasks/4',
      json({ title: 'X', categoryId: 99 }, 'PATCH'),
    );
    assert.equal(patch.response.status, 400);
    assert.ok(Object.hasOwn(patch.body.error.details, 'categoryId'));
    assert.deepEqual((await request(origin, '/api/tasks')).body, before);
  });
});
test('405 содержит Allow, а OPTIONS возвращает CORS-заголовки', async () => {
  await withApi({ store: createFakeStore() }, async (origin) => {
    const denied = await request(origin, '/api/tasks', { method: 'PUT' });
    assert.equal(denied.response.status, 405);
    assert.equal(denied.response.headers.get('allow'), 'GET, HEAD, POST, OPTIONS');
    assert.equal(denied.body.error.code, 'METHOD_NOT_ALLOWED');
    const preflight = await request(origin, '/api/tasks/4', { method: 'OPTIONS' });
    assert.equal(preflight.response.status, 204);
    assert.equal(preflight.body, null);
    assert.equal(preflight.response.headers.get('access-control-allow-origin'), '*');
    assert.match(preflight.response.headers.get('access-control-allow-methods'), /PATCH/);
    assert.match(preflight.response.headers.get('access-control-allow-headers'), /Content-Type/i);
  });
});
test('SQLSTATE внешнего ключа и соединения переводятся в безопасные ошибки API', async () => {
  for (const [sqlstate, status, code] of [
    ['23503', 400, 'VALIDATION_ERROR'],
    ['08006', 503, 'DATABASE_UNAVAILABLE'],
    ['23514', 400, 'VALIDATION_ERROR'],
    ['XX000', 500, 'INTERNAL_ERROR'],
  ]) {
    const store = createFakeStore();
    store.createTask = async () => {
      throw Object.assign(new Error('database detail'), { code: sqlstate });
    };
    await withApi({ store }, async (origin) => {
      const answer = await request(
        origin,
        '/api/tasks',
        json({ title: 'X', priority: 'high', categoryId: 2 }),
      );
      assert.equal(answer.response.status, status);
      assert.equal(answer.body.error.code, code);
      assert.equal(JSON.stringify(answer.body).includes('database detail'), false);
      assert.equal(JSON.stringify(answer.body).includes(sqlstate), false);
    });
  }
});
test('гонка удаления между requireTask и PATCH возвращает 404', async () => {
  const store = createFakeStore();
  const update = store.updateTask;
  let calls = 0;
  store.updateTask = async (id, changes) => {
    calls += 1;
    assert.equal(await store.deleteTask(id), true);
    return update(id, changes);
  };
  await withApi({ store }, async (origin) => {
    const answer = await request(origin, '/api/tasks/4', json({ completed: true }, 'PATCH'));
    assert.equal(answer.response.status, 404);
    assert.equal(answer.body.error.code, 'TASK_NOT_FOUND');
    assert.equal(answer.body.error.details.id, 4);
    assert.equal(calls, 1);
    assert.equal((await request(origin, '/api/tasks/4')).response.status, 404);
  });
});
