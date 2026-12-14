import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../../src/errors.js';
import { validateTaskInput } from '../../src/task-validation.js';
import { parseFilters, parsePositiveId } from '../../src/validation.js';

const categories = new Set([1, 2, 3]);

test('parsePositiveId принимает диапазон integer PostgreSQL', () => {
  assert.equal(parsePositiveId('1'), 1);
  assert.equal(parsePositiveId('2147483647'), 2147483647);
});

test('parsePositiveId отклоняет неоднозначные и недопустимые значения', () => {
  for (const value of ['0', '-1', '+1', '01', '1.0', ' 1', '2147483648', 'abc']) {
    assert.equal(parsePositiveId(value), null, value);
  }
});

test('parseFilters разбирает полный набор фильтров', () => {
  const params = new URLSearchParams({
    completed: 'false',
    priority: 'high',
    categoryId: '2',
    q: '  ПРОВЕР  ',
  });
  assert.deepEqual(parseFilters(params), {
    completed: false,
    priority: 'high',
    categoryId: 2,
    q: 'ПРОВЕР',
  });
});

test('parseFilters возвращает нейтральные значения без query', () => {
  assert.deepEqual(parseFilters(new URLSearchParams()), {
    completed: null,
    priority: null,
    categoryId: null,
    q: '',
  });
});

test('parseFilters отклоняет неизвестный и повторённый параметр', () => {
  assert.throws(
    () => parseFilters(new URLSearchParams('page=1')),
    (error) => error instanceof ApiError && error.code === 'INVALID_QUERY',
  );
  assert.throws(
    () => parseFilters(new URLSearchParams('q=a&q=b')),
    (error) => error instanceof ApiError && error.code === 'INVALID_QUERY',
  );
});

test('validateTaskInput нормализует POST без изменения исходного объекта', () => {
  const source = { title: '  Новая задача  ', priority: 'medium', categoryId: 2 };
  const result = validateTaskInput(source, { categoryIds: categories });
  assert.deepEqual(result, { title: 'Новая задача', priority: 'medium', categoryId: 2 });
  assert.equal(source.title, '  Новая задача  ');
  assert.notEqual(result, source);
});

test('validateTaskInput сохраняет false при частичном обновлении', () => {
  assert.deepEqual(
    validateTaskInput({ completed: false }, { partial: true, categoryIds: categories }),
    { completed: false },
  );
});

test('validateTaskInput отклоняет не-объект, массив и null', () => {
  for (const value of [null, [], 'строка', 42, new Date()]) {
    assert.throws(
      () => validateTaskInput(value, { categoryIds: categories }),
      (error) =>
        error instanceof ApiError && error.status === 400 && error.code === 'VALIDATION_ERROR',
    );
  }
});
test('validateTaskInput сообщает обязательные и неизвестные поля POST', () => {
  assert.throws(
    () => validateTaskInput({ extra: 1, completed: false }, { categoryIds: categories }),
    (error) => {
      assert.equal(error.status, 400);
      assert.equal(error.code, 'VALIDATION_ERROR');
      assert.deepEqual(Object.keys(error.details).sort(), [
        'categoryId',
        'completed',
        'extra',
        'priority',
        'title',
      ]);
      return true;
    },
  );
});
test('validateTaskInput отклоняет пустой PATCH и несуществующую категорию', () => {
  for (const [value, field] of [
    [{}, 'body'],
    [{ categoryId: 99 }, 'categoryId'],
  ]) {
    assert.throws(
      () => validateTaskInput(value, { partial: true, categoryIds: categories }),
      (error) =>
        error.status === 400 &&
        error.code === 'VALIDATION_ERROR' &&
        Object.hasOwn(error.details, field),
    );
  }
});
test('validateTaskInput проверяет границы title, priority и тип completed', () => {
  const cases = [
    ['title', 42],
    ['title', '  '],
    ['title', 'a'.repeat(101)],
    ['priority', 'urgent'],
    ['priority', 2],
    ['completed', 'false'],
    ['categoryId', 0],
    ['categoryId', 1.5],
    ['categoryId', '2'],
    ['categoryId', 2147483648],
  ];
  for (const [field, value] of cases) {
    assert.throws(
      () => validateTaskInput({ [field]: value }, { partial: true, categoryIds: categories }),
      (error) =>
        error.status === 400 &&
        error.code === 'VALIDATION_ERROR' &&
        Object.hasOwn(error.details, field),
      field,
    );
  }
  for (const title of ['a', 'a'.repeat(100)]) {
    assert.deepEqual(validateTaskInput({ title }, { partial: true, categoryIds: categories }), {
      title,
    });
  }
  assert.throws(() => validateTaskInput({}, { categoryIds: [] }), TypeError);
});
