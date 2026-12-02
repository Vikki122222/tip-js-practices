// Импортируем исходные категории и задачи из data.js под новыми именами.
import { categories as seedCategories, tasks as seedTasks } from './data.js';
// selectTasks фильтрует задачи, findTask ищет задачу по ID.
import { selectTasks, findTask } from './task-service.js';
// Значения фильтров по умолчанию для вывода всех задач.
const noFilters = { completed: null, priority: null, categoryId: null, q: '' };

// createStore создаёт отдельное хранилище задач в памяти сервера.
export function createStore() {
  // tasks хранит задачи, nextId — идентификатор следующей новой задачи.
  let tasks;
  let nextId;
  // map и spread (...) создают копии объектов категорий.
  const categories = seedCategories.map(item => ({ ...item }));
  // reset восстанавливает исходный массив задач и счётчик ID.
  function reset() {
    // map копирует каждую исходную задачу, чтобы не менять исходные данные.
    tasks = seedTasks.map(item => ({ ...item }));
    // Math.max находит максимальный ID; следующий ID будет на единицу больше.
    nextId = Math.max(0, ...tasks.map(item => item.id)) + 1;
    return { reset: true, total: tasks.length };
  }
  // Вызываем reset при создании хранилища для заполнения исходными данными.
  reset();
  return {
    // selectTasks применяет фильтры, map возвращает копии найденных задач.
    listTasks: (filters = noFilters) => selectTasks(tasks, filters).map(item => ({ ...item })),
    // findTask ищет задачу по ID; возвращаем её копию или null.
    getTask: id => { const task = findTask(tasks, id); return task ? { ...task } : null; },
    // map возвращает копии категорий, защищая внутренние данные от изменения.
    listCategories: () => categories.map(item => ({ ...item })),
    reset,
    // createTask добавляет задачу из проверенных данных с новым ID и completed: false.
    createTask(value) {
      const task = {
        id: nextId,
        title: value.title,
        completed: false,
        priority: value.priority,
        categoryId: value.categoryId,
      };
      // push добавляет задачу в конец массива; nextId увеличивается для следующей записи.
      tasks.push(task);
      nextId += 1;
      // spread (...) возвращает копию созданной задачи.
      return { ...task };
    },
    // updateTask обновляет только переданные поля существующей задачи.
    updateTask(id, changes) {
      // findIndex возвращает индекс задачи по ID или -1, если её нет.
      const index = tasks.findIndex(task => task.id === id);
      // null означает, что обновлять нечего: задача не найдена.
      if (index === -1) return null;
      // spread объединяет старые и новые поля, сохраняя исходный ID.
      const updated = { ...tasks[index], ...changes, id: tasks[index].id };
      // Заменяем объект по найденному индексу и возвращаем его копию.
      tasks[index] = updated;
      return { ...updated };
    },
    // deleteTask удаляет одну задачу по ID и возвращает результат операции.
    deleteTask(id) {
      // findIndex возвращает индекс задачи по ID или -1, если её нет.
      const index = tasks.findIndex(task => task.id === id);
      // false означает, что задача для удаления не найдена.
      if (index === -1) return false;
      // splice удаляет один элемент массива по индексу, не меняя счётчик ID.
      tasks.splice(index, 1);
      return true;
    },
  };
}
