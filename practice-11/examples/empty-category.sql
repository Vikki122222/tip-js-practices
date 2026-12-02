-- Дополнительный сценарий обязательного ручного протокола №7.
-- BEGIN открывает транзакцию, ROLLBACK удаляет временные изменения.
BEGIN;
INSERT INTO public.categories(name) VALUES ('Временная пустая категория') RETURNING id, name;
-- \ir запускает файл относительно папки текущего скрипта.
-- Повторяем именно исходные Q1–Q7; в Q4/Q5 новая категория должна иметь нули.
\ir ../sql/03_queries.sql
ROLLBACK;
SELECT count(*) AS categories_count FROM public.categories;
SELECT count(*) AS tasks_count FROM public.tasks;
