// Общий набор колонок для всех ответов API. AS сохраняет имя categoryId для React.
export const taskColumns = `
  id,
  title,
  completed,
  priority,
  category_id AS "categoryId"`;

// replace с регулярным выражением экранирует \, % и _ для буквального ILIKE.
export function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

// Формирует SQL и отдельный массив параметров для чтения списка задач.
export function buildListTasksQuery(filters = {}) {
  const conditions = [];
  const values = [];

  // push добавляет значение; длина массива определяет номер параметра $n.
  function addCondition(column, value) {
    values.push(value);
    conditions.push(`${column} = $${values.length}`);
  }

  // Проверка на null/undefined сохраняет допустимое boolean-значение false.
  if (filters.completed != null) addCondition('completed', filters.completed);
  if (filters.priority != null) addCondition('priority', filters.priority);
  if (filters.categoryId != null) addCondition('category_id', filters.categoryId);
  if (filters.q) {
    // Внешние % ищут подстроку, внутренние специальные символы экранируются.
    values.push(`%${escapeLikePattern(filters.q)}%`);
    conditions.push(`title ILIKE $${values.length} ESCAPE '\\'`);
  }

  // join соединяет условия через AND. Без условий WHERE не нужен.
  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
  return { text: `SELECT ${taskColumns} FROM public.tasks${where} ORDER BY id`, values };
}

// Фиксированный список разрешённых полей и соответствующих SQL-колонок.
const updateFields = [
  ['title', 'title'],
  ['completed', 'completed'],
  ['priority', 'priority'],
  ['categoryId', 'category_id'],
];

// Строит частичный UPDATE: отсутствующие поля в SET не попадают.
export function buildUpdateTaskQuery(id, changes) {
  const keys = Object.keys(changes);
  if (!keys.length) throw new Error('Нет полей для изменения.');
  // some проверяет ключи только по разрешённому списку.
  if (keys.some(key => !updateFields.some(([field]) => field === key))) {
    throw new Error('Неизвестное поле изменения.');
  }

  const assignments = [];
  const values = [];
  for (const [field, column] of updateFields) {
    // Object.hasOwn проверяет наличие собственного свойства, даже если оно false.
    if (Object.hasOwn(changes, field)) {
      values.push(changes[field]);
      assignments.push(`${column} = $${values.length}`);
    }
  }

  // ID передаётся последним параметром, RETURNING возвращает обновлённую строку.
  values.push(id);
  return {
    text: `UPDATE public.tasks SET ${assignments.join(', ')} WHERE id = $${values.length} RETURNING ${taskColumns}`,
    values,
  };
}
