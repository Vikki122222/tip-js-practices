-- Вариант 3. WHERE оставляет задачи высокого приоритета.
-- DESC сортирует boolean от true к false, ASC сортирует id по возрастанию.
SELECT id, title, completed, priority, category_id
FROM public.tasks
WHERE priority = 'high'
ORDER BY completed DESC, id ASC;
