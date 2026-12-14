import { Pool } from 'pg';

export function createPool(connectionString, logger) {
  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 10000,
    allowExitOnIdle: true,
  });
  // Не выводим текст драйвера: в нём могут быть параметры подключения.
  pool.on('error', () => {
    if (logger) {
      logger.error('postgres_idle_error');
    } else {
      console.error('Ошибка простаивающего подключения PostgreSQL.');
    }
  });
  return pool;
}
