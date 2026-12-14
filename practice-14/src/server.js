import { createApp } from './app.js';
import { readConfig } from './config.js';
import { createPool } from './db.js';
import { createPostgresStore } from './store.js';
import { createLogger } from './logger.js';
import { createShutdown } from './lifecycle.js';

let pool;
let logger = createLogger();
try {
  const config = readConfig();
  logger = createLogger({ level: config.logLevel });
  pool = createPool(config.connectionString, logger);
  const store = createPostgresStore(pool);
  // Процесс может отвечать на liveness даже при недоступности PostgreSQL.
  const server = createApp({
    store,
    logger,
    releaseVersion: config.releaseVersion,
    enableDebugReset: config.enableDebugReset,
  }).listen(config.port, config.host, () => {
    logger.info('server_started', {
      host: config.host,
      port: config.port,
      version: config.releaseVersion,
    });
  });
  const shutdown = createShutdown({ server, pool, logger });
  server.once('error', async (error) => {
    logger.error('server_error', { code: error.code });
    process.exitCode = 1;
    await pool.end().catch(() => {});
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      shutdown(signal).then(
        () => {
          process.exitCode = 0;
        },
        () => {
          process.exitCode = 1;
          // При зависшем shutdown принудительно завершаем именно точку входа.
          process.exit(1);
        },
      );
    });
  }
} catch {
  logger.error('startup_failed');
  if (pool) {
    await pool.end().catch(() => {});
  }
  process.exitCode = 1;
}
