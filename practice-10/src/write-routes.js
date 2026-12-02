// ApiError — класс для формирования ошибок API.
import { ApiError } from './errors.js';
// jsonBody — middleware для проверки и разбора JSON-тела запроса.
import { jsonBody } from './json-body.js';
// requireTask — middleware для проверки ID и поиска задачи в хранилище.
import { requireTask } from './task-resource.js';
// validateTaskInput проверяет и нормализует поля тела POST/PATCH.
import { validateTaskInput } from './task-validation.js';

// Регистрирует маршруты записи в Express Router, используя переданное хранилище.
export function registerWriteRoutes(router, store) {
  // map получает ID категорий, Set позволяет проверять их наличие через has.
  const categoryIds = () => new Set(store.listCategories().map(category => category.id));
  // Создаёт ошибку 404, если задача не найдена в хранилище.
  const notFound = id => new ApiError(404, 'TASK_NOT_FOUND', 'Задача не найдена.', { id });

  // router.post обрабатывает POST /api/tasks после middleware jsonBody.
  router.post('/tasks', ...jsonBody, (req, res) => {
    // Проверяем req.body до добавления задачи в хранилище.
    const value = validateTaskInput(req.body, { categoryIds: categoryIds() });
    // createTask сохраняет новую задачу и возвращает её копию.
    const task = store.createTask(value);
    // location задаёт адрес новой задачи, status(201) — статус создания, json — JSON-ответ.
    res.location(`/api/tasks/${task.id}`).status(201).json({ data: task });
  });
  // router.patch обрабатывает PATCH /api/tasks/:id; requireTask проверяет задачу перед разбором тела.
  router.patch('/tasks/:id', requireTask(store), ...jsonBody, (req, res) => {
    // partial: true разрешает передавать только изменяемые поля.
    const changes = validateTaskInput(req.body, { partial: true, categoryIds: categoryIds() });
    // updateTask применяет проверенные изменения к задаче по ID.
    const task = store.updateTask(req.task.id, changes);
    // Повторная проверка нужна, если задача исчезла после requireTask.
    if (task === null) throw notFound(req.task.id);
    // status(200).json возвращает успешный ответ с обновлённой задачей.
    res.status(200).json({ data: task });
  });
  // router.delete обрабатывает DELETE /api/tasks/:id после проверки задачи.
  router.delete('/tasks/:id', requireTask(store), (req, res) => {
    // deleteTask удаляет задачу; при false выбрасываем ошибку 404.
    if (!store.deleteTask(req.task.id)) throw notFound(req.task.id);
    // status(204).end завершает успешный ответ без тела.
    res.status(204).end();
  });
}
