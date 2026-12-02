// ApiError — класс для формирования ошибок API с HTTP-статусом и деталями.
import { ApiError } from './errors.js';

// Проверяет тело POST или PATCH. partial включает режим частичного обновления.
export function validateTaskInput(value, { partial = false, categoryIds } = {}) {
  // Object.create(null) создаёт объект без унаследованных свойств для ошибок полей.
  const details = Object.create(null);
  // fail выбрасывает ошибку 400 со всеми найденными ошибками валидации.
  const fail = () => {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Данные не прошли проверку.', details);
  };
  // Array.isArray проверяет массив. Тело запроса должно быть обычным JSON-объектом.
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    details.body = 'Тело должно быть JSON-объектом.';
    fail();
  }
  // Массивы required и allowed задают обязательные и разрешённые поля POST/PATCH.
  const required = ['title', 'priority', 'categoryId'];
  const allowed = partial ? [...required, 'completed'] : required;
  // Object.keys возвращает имена собственных полей объекта.
  const keys = Object.keys(value);
  // Пустой PATCH запрещён: нужно передать хотя бы одно поле.
  if (partial && keys.length === 0) details.body = 'Передайте хотя бы одно поле.';
  // includes проверяет, входит ли поле в список разрешённых.
  for (const key of keys) {
    if (!allowed.includes(key)) details[key] = 'Поле не разрешено.';
  }
  // Object.hasOwn проверяет наличие собственного поля; для POST все обязательные поля нужны.
  if (!partial) {
    for (const key of required) {
      if (!Object.hasOwn(value, key)) details[key] = 'Обязательное поле.';
    }
  }
  // Создаём новый объект, чтобы не изменять исходное тело запроса.
  const result = {};
  // trim удаляет пробелы по краям названия; проверяем длину от 1 до 100 символов.
  if (Object.hasOwn(value, 'title')) {
    if (typeof value.title !== 'string' || value.title.trim().length < 1 || value.title.trim().length > 100) {
      details.title = 'Название должно содержать от 1 до 100 символов после trim.';
    } else result.title = value.title.trim();
  }
  // includes проверяет, соответствует ли приоритет одному из допустимых значений.
  if (Object.hasOwn(value, 'priority')) {
    if (!['low', 'medium', 'high'].includes(value.priority)) {
      details.priority = 'Допустимы low, medium, high.';
    } else result.priority = value.priority;
  }
  // Number.isSafeInteger проверяет целое безопасное число, Set.has — наличие категории.
  if (Object.hasOwn(value, 'categoryId')) {
    if (!Number.isSafeInteger(value.categoryId) || value.categoryId <= 0 || !categoryIds?.has(value.categoryId)) {
      details.categoryId = 'Нужен числовой id существующей категории.';
    } else result.categoryId = value.categoryId;
  }
  // typeof проверяет логический тип completed; это поле разрешено только для PATCH.
  if (partial && Object.hasOwn(value, 'completed')) {
    if (typeof value.completed !== 'boolean') details.completed = 'Ожидается boolean.';
    else result.completed = value.completed;
  }
  // Если объект details не пуст, выбрасываем ошибку; иначе возвращаем проверенные данные.
  if (Object.keys(details).length) fail();
  return result;
}
