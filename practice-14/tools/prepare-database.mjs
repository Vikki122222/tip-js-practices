import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) {
  throw new Error('Для подготовки базы требуется DATABASE_URL.');
}

const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000 });

try {
  const schema = await readFile(new URL('../sql/01_schema.sql', import.meta.url), 'utf8');
  const seed = await readFile(new URL('../sql/02_seed.sql', import.meta.url), 'utf8');
  // Не перезаписываем уже подготовленную базу из предыдущей практики.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const {
      rows: [state],
    } = await client.query(
      "SELECT to_regclass('public.categories') AS categories, to_regclass('public.tasks') AS tasks",
    );
    if (!state.categories && !state.tasks) {
      await client.query(schema);
      await client.query(seed);
      console.log('Схема и исходные данные PostgreSQL подготовлены.');
    } else if (state.categories && state.tasks) {
      console.log('Схема уже существует; данные сохранены.');
    } else {
      throw new Error('Неполная схема: используйте отдельную пустую учебную базу.');
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
