import { Router } from 'express';

export function createHealthRouter({ store, releaseVersion, readinessTimeoutMs = 1000 }) {
  const router = Router({ caseSensitive: true });

  // Liveness проверяет только HTTP-процесс, не обращаясь к базе.
  router.get('/live', (req, res) => res.json({ status: 'ok' }));

  router.get('/ready', async (req, res) => {
    let timer;
    try {
      // Вариант 3: ограничиваем ожидание ping даже при зависшем подключении.
      const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), readinessTimeoutMs);
      });
      const ready = await Promise.race([Promise.resolve().then(() => store.ping()), timeout]);
      if (!ready) {
        throw new Error('Database not ready');
      }
      res.json({ status: 'ready', version: releaseVersion });
    } catch {
      // Не раскрываем внутренние сообщения PostgreSQL клиенту.
      res.status(503).json({ status: 'not_ready', version: releaseVersion });
    } finally {
      clearTimeout(timer);
    }
  });
  return router;
}
