-- Q1. JOIN соединяет задачи с категориями по внешнему ключу.
-- AS задаёт имя колонки результата, ORDER BY сортирует по id.
SELECT t.id, t.title, t.completed, t.priority, t.category_id, c.name AS category_name
FROM public.tasks AS t
JOIN public.categories AS c ON c.id = t.category_id
ORDER BY t.id;

-- Q2. WHERE отбирает строки, AND требует выполнения всех условий.
SELECT id, title, completed, priority, category_id
FROM public.tasks
WHERE completed = false AND priority = 'high' AND category_id = 2
ORDER BY id;

-- Q3. ILIKE ищет без учёта регистра, % обозначает любую последовательность символов.
SELECT id, title, completed, priority, category_id
FROM public.tasks
WHERE title ILIKE '%ПРОВЕР%'
ORDER BY id;

-- Q4. LEFT JOIN сохраняет даже пустые категории, count(t.id) считает только задачи.
-- GROUP BY объединяет строки одной категории для подсчёта.
SELECT c.id, c.name AS category_name, count(t.id) AS task_count
FROM public.categories AS c
LEFT JOIN public.tasks AS t ON t.category_id = c.id
GROUP BY c.id, c.name
ORDER BY c.id;

-- Q5. FILTER ограничивает строки, учитываемые отдельной агрегатной функцией count.
SELECT c.id, c.name AS category_name,
       count(t.id) FILTER (WHERE t.completed = true) AS completed_count,
       count(t.id) FILTER (WHERE t.completed = false) AS active_count
FROM public.categories AS c
LEFT JOIN public.tasks AS t ON t.category_id = c.id
GROUP BY c.id, c.name
ORDER BY c.id;

-- Q6. HAVING фильтрует уже сформированные группы по числу задач.
SELECT c.id, c.name AS category_name, count(t.id) AS task_count
FROM public.categories AS c
LEFT JOIN public.tasks AS t ON t.category_id = c.id
GROUP BY c.id, c.name
HAVING count(t.id) >= 4
ORDER BY c.id;

-- Q7. Двойные кавычки сохраняют регистр имени поля API categoryId.
SELECT id, title, completed, priority, category_id AS "categoryId"
FROM public.tasks
WHERE id = 4
ORDER BY id;
