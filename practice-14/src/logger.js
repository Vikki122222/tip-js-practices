import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';

const levels = ['debug', 'info', 'warn', 'error'];
const secretKeys = new Set(['password', 'authorization', 'cookie', 'connectionstring']);

// Рекурсивно скрываем чувствительные поля, не изменяя исходный объект.
function redact(value) {
  if (Array.isArray(value)) {
    return value.map(redact);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        secretKeys.has(key.toLowerCase()) ? '[REDACTED]' : redact(item),
      ]),
    );
  }
  return value;
}

export function createLogger({
  level = 'info',
  output = (line) => process.stdout.write(line),
  clock = () => new Date(),
} = {}) {
  return Object.fromEntries(
    levels.map((name, index) => [
      name,
      (event, fields = {}) => {
        if (index >= levels.indexOf(level)) {
          output(
            JSON.stringify({
              ...redact(fields),
              timestamp: clock().toISOString(),
              level: name,
              event,
            }) + '\n',
          );
        }
      },
    ]),
  );
}

export function requestLogger({
  logger,
  createRequestId = randomUUID,
  clock = () => performance.now(),
}) {
  return (req, res, next) => {
    const requestId = createRequestId();
    const start = clock();
    res.setHeader('X-Request-Id', requestId);
    // В конце запроса уже известны настоящий HTTP-статус и длительность.
    res.once('finish', () => {
      logger.info('http_request', {
        requestId,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        durationMs: clock() - start,
      });
    });
    next();
  };
}
