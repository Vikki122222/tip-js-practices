export function createShutdown({ server, pool, logger, timeoutMs = 10000 }) {
  let pending;
  return function shutdown(signal) {
    // Повторный сигнал использует тот же Promise и не закрывает ресурсы второй раз.
    if (!pending) {
      let timer;
      const timeout = new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Shutdown timeout')), timeoutMs);
      });
      const close = async () => {
        // Сначала перестаём принимать HTTP-запросы, затем закрываем подключения БД.
        try {
          await new Promise((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
          });
        } finally {
          await pool.end();
        }
      };
      pending = Promise.race([close(), timeout])
        .then(() => logger.info('shutdown_complete', { signal }))
        .catch((error) => {
          logger.error('shutdown_failed', { signal });
          throw error;
        })
        .finally(() => clearTimeout(timer));
    }
    return pending;
  };
}
