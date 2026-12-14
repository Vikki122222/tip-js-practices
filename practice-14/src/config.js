function parsePort(raw) {
  if (!/^\d+$/.test(raw)) {
    throw new Error('API_PORT должен быть целым числом от 1024 до 65535.');
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error('API_PORT должен быть целым числом от 1024 до 65535.');
  }
  return port;
}

function parseBoolean(raw, name) {
  if (raw === undefined) {
    return false;
  }
  if (raw === 'true') {
    return true;
  }
  if (raw === 'false') {
    return false;
  }
  throw new Error(`${name} должен быть true или false.`);
}

// Проверяем настройки до запуска сервера, чтобы не работать с неверной конфигурацией.
function parseChoice(raw, name, allowed) {
  if (!allowed.includes(raw)) {
    throw new Error(`${name}: недопустимое значение.`);
  }
  return raw;
}

export function readConfig(env = process.env) {
  const connectionString = env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error('Не задан DATABASE_URL. Создайте .env по образцу .env.example.');
  }
  const host = env.API_HOST ?? '127.0.0.1';
  if (!host || host.length > 255 || /\s/.test(host)) {
    throw new Error('API_HOST должен быть непустой строкой без пробелов.');
  }
  const environment = parseChoice(env.NODE_ENV ?? 'development', 'NODE_ENV', [
    'development',
    'test',
    'production',
  ]);
  const logLevel = parseChoice(env.LOG_LEVEL ?? 'info', 'LOG_LEVEL', [
    'debug',
    'info',
    'warn',
    'error',
  ]);
  const releaseVersion = env.RELEASE_VERSION ?? '0.0.0-local';
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(releaseVersion)) {
    throw new Error('RELEASE_VERSION имеет неверный формат.');
  }
  const enableDebugReset = parseBoolean(env.ENABLE_DEBUG_RESET, 'ENABLE_DEBUG_RESET');
  // В production нельзя включать маршрут сброса учебных данных.
  if (environment === 'production' && enableDebugReset) {
    throw new Error('ENABLE_DEBUG_RESET запрещён в production.');
  }
  return {
    host,
    environment,
    logLevel,
    releaseVersion,
    port: parsePort(env.API_PORT ?? '5505'),
    connectionString,
    enableDebugReset,
  };
}
