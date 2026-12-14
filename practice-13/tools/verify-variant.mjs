import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const file = new URL('../src/query-builders.js', import.meta.url);
const original = readFileSync(file, 'utf8');
const correct = '${escapeLikePattern(filters.q)}';
const mutated = '${filters.q}';

function run(label) {
  const result = spawnSync(
    process.execPath,
    ['--test', '--test-name-pattern=Вариант 3', 'tests/unit/query-builders.test.js'],
    { cwd: root, encoding: 'utf8' },
  );
  if (result.error) {
    throw result.error;
  }
  console.log(`\n${label}: exit code ${result.status}`);
  console.log(result.stdout.trim());
  if (result.stderr) {
    console.error(result.stderr.trim());
  }
  return result;
}

if (original.split(correct).length !== 2) {
  throw new Error('Ожидаемая строка не найдена ровно один раз; файл не изменён.');
}

let red;
try {
  writeFileSync(file, original.replace(correct, mutated));
  red = run('RED — без escapeLikePattern');
} finally {
  writeFileSync(file, original);
  console.log('\nИсходный код восстановлен.');
}
const green = run('GREEN — с escapeLikePattern');
if (red.status !== 1 || !red.stdout.includes('ERR_ASSERTION') || green.status !== 0) {
  process.exitCode = 1;
} else {
  console.log('\nКонтрольная мутация подтверждена: RED → GREEN.');
}
