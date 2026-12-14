import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../../src/app.js';
import { request, startServer } from '../support/http.js';
import { createPool } from '../../src/db.js';
import { createPostgresStore } from '../../src/store.js';

test('CRUD работает на отдельной учебной базе PostgreSQL', async () => {
  const connectionString = process.env.DATABASE_URL?.trim();
  assert.ok(connectionString, 'Для test:db требуется локальный DATABASE_URL.');

  const pool = createPool(connectionString);
  const store = createPostgresStore(pool);
  try {
    assert.equal(await store.ping(), true);
    await store.reset();
    assert.equal((await store.listTasks()).length, 12);

    const created = await store.createTask({
      title: 'Проверка качества',
      priority: 'high',
      categoryId: 2,
    });
    assert.ok(created.id > 34);
    assert.deepEqual(await store.getTask(created.id), created);

    const updated = await store.updateTask(created.id, { completed: true });
    assert.equal(updated.completed, true);
    assert.equal(await store.deleteTask(created.id), true);
    assert.equal(await store.getTask(created.id), null);
  } finally {
    try {
      await store.reset();
    } finally {
      await pool.end();
    }
  }
});

// КР5: работаем только с отдельной учебной базой.
function createTestPool() {
  const url = process.env.DATABASE_URL?.trim();
  assert.ok(url, 'Укажите DATABASE_URL.');
  assert.equal(new URL(url).pathname, '/tip_tasks_test', 'Нужна тестовая база.');
  return createPool(url);
}

test('КР5: транзакция откатывает первую операцию при ошибке второй', async () => {
  const pool = createTestPool();
  try {
    const client = await pool.connect();
    let id;
    try {
      await client.query('BEGIN');
      console.log('BEGIN');
      try {
        const first = await client.query(
          'INSERT INTO public.tasks (title, priority, category_id) VALUES ($1, $2, $3) RETURNING id',
          ['КР5: проверка отката', 'high', 1],
        );
        id = first.rows[0].id;
        console.log(`INSERT 1: id=${id}`);
        // Невалидный приоритет нарушает ограничение CHECK в PostgreSQL.
        await assert.rejects(
          client.query(
            'INSERT INTO public.tasks (title, priority, category_id) VALUES ($1, $2, $3)',
            ['КР5: ошибочная запись', 'invalid', 1],
          ),
          (error) => {
            assert.equal(error.code, '23514');
            console.log(`INSERT 2: SQLSTATE ${error.code} (CHECK violation)`);
            return true;
          },
        );
      } finally {
        await client.query('ROLLBACK');
        console.log('ROLLBACK');
      }
      const check = await client.query('SELECT id FROM public.tasks WHERE id = $1', [id]);
      assert.equal(check.rowCount, 0);
      console.log(`SELECT id=${id}: rows=${check.rowCount}; первая запись не сохранена`);
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
});

test('КР5: HTTP CRUD изменяет реальные таблицы PostgreSQL', async () => {
  const pool = createTestPool();
  let running;
  let id;
  try {
    // Запускаем настоящий HTTP-сервер с PostgreSQL вместо fake store.
    running = await startServer(createApp({ store: createPostgresStore(pool) }));
    const origin = running.origin;
    const created = await request(origin, '/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'КР5: HTTP CRUD', priority: 'high', categoryId: 1 }),
    });
    assert.equal(created.response.status, 201);
    id = created.body.data.id;
    const inserted = await pool.query(
      'SELECT title, priority, category_id, completed FROM public.tasks WHERE id = $1',
      [id],
    );
    assert.deepEqual(inserted.rows[0], {
      title: 'КР5: HTTP CRUD',
      priority: 'high',
      category_id: 1,
      completed: false,
    });
    console.log(`POST 201: id=${id}; SELECT: запись создана в PostgreSQL`);

    const updated = await request(origin, `/api/tasks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: true }),
    });
    assert.equal(updated.response.status, 200);
    const changed = await pool.query('SELECT completed FROM public.tasks WHERE id = $1', [id]);
    assert.equal(changed.rows[0].completed, true);
    console.log('PATCH 200: SELECT completed=true');

    const deleted = await request(origin, `/api/tasks/${id}`, { method: 'DELETE' });
    assert.equal(deleted.response.status, 204);
    const absent = await pool.query('SELECT id FROM public.tasks WHERE id = $1', [id]);
    assert.equal(absent.rowCount, 0);
    console.log('DELETE 204: SELECT rows=0');
  } finally {
    try {
      if (running) {
        await running.close();
      }
    } finally {
      try {
        if (id !== undefined) {
          await pool.query('DELETE FROM public.tasks WHERE id = $1', [id]);
        }
      } finally {
        await pool.end();
      }
    }
  }
});
