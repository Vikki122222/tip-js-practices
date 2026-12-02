# Практическая работа № 12

## Подключение API к базе данных

**Дисциплина:** Технологии индустриального программирования  
**Автор:** Виктория Сутормина  
**Группа:** ЭФБО-06-25  
**Вариант:** № 3  
**Предыдущие работы:** [ПР10](../practice-10/README.md), [ПР11](../practice-11/README.md)  
**Клиент:** [ПР8](../practice-08/README.md)

## 1. Цель и результат

Подключить Express API к постоянному реляционному хранилищу PostgreSQL, сохранить HTTP-контракт ПР10 и освоить параметризованные асинхронные запросы и транзакции. Реализованы `src/query-builders.js` и `src/store.js`. HTTP-контракт сохранён. Все 26 автоматических тестов прошли без ошибок и пропусков. Подтверждены запись в PostgreSQL, сохранение задачи и её изменений после перезапуска API, работа фильтров, транзакция reset и интеграция с React в dev и preview.

## 2. Окружение и конфигурация

Работа выполнялась в Windows, WebStorm и PowerShell. Целевое окружение по методичке и `package.json` — **Node.js 24.x** (`>=24 <25`). Фактическое окружение при зафиксированных запусках приведено отдельно.

| Инструмент | Версия |
|---|---|
| Node.js (требование задания) | 24.x |
| Node.js (фактическая версия в журнале `npm ci`) | 26.13.0; предупреждение EBADENGINE, установка и тесты успешны |
| npm | 11.20.0 |
| PostgreSQL / psql | 18.7 (зафиксировано в ПР11; используется существующая база) |
| Express | 5.1.0 |
| pg | 8.23.0 |
| Vite (клиент ПР8) | 7.3.6 |

Отдельный прогон под Node.js 24.x не зафиксирован. Перед сдачей при необходимости переключить Node.js на 24.x и повторить команды проверки. `npm ci` установила 82 пакета; npm сообщила о двух уязвимостях зависимостей (moderate и high). Версии зависимостей из заготовки сохранены.

| Параметр | Значение |
|---|---|
| API | http://127.0.0.1:5505/api |
| PostgreSQL | 127.0.0.1:5432 |
| База приложения | tip_tasks |
| Отдельная тестовая база | tip_tasks_test |
| Роль | tip_app |

`.env.example` — шаблон без секрета, `.env` — локальные настройки, исключённые `.gitignore`. Пароль передаётся только локально; специальные символы кодируются для URI. Reset включается исключительно для учебной базы. Перед публикацией проверяются `git status --short` и `git check-ignore -v practice-12/.env` из корня репозитория.

```dotenv
API_PORT=5505
DATABASE_URL=postgresql://tip_app:CHANGE_ME@127.0.0.1:5432/tip_tasks
ENABLE_DEBUG_RESET=true
```

## 3. Архитектура

```mermaid
flowchart TD
  A[React ПР8] --> B[Express routes]
  B --> C[Предметная валидация]
  B --> D[PostgreSQL store]
  D --> E[Query builders]
  D --> F[pg Pool]
  F --> G[(PostgreSQL)]
```

Маршруты отвечают за HTTP, валидация нормализует значения, builders формируют SQL и массив параметров, store выполняет запросы и возвращает предметные объекты. SQL отсутствует в HTTP-обработчиках. `db.js` создаёт один Pool с максимумом 5 подключений и таймаутом подключения 3000 мс. `server.js` выполняет ping перед прослушиванием порта; при остановке закрывает HTTP-сервер и пул. `createApp` получает store как зависимость, поэтому HTTP-тесты могут использовать fake store.

## 4. Реализация запросов

Обозначим общий список `C = id, title, completed, priority, category_id AS "categoryId"`. В таблице ниже `C` — сокращение для объяснения, в реальном SQL подставлен фиксированный список колонок.

| Операция | SQL | Пример values |
|---|---|---|
| ping | `SELECT 1 AS ok` | `[]` |
| Категории | `SELECT id, name FROM public.categories ORDER BY id` | `[]` |
| Все задачи | `SELECT C FROM public.tasks ORDER BY id` | `[]` |
| Четыре фильтра | `SELECT C FROM public.tasks WHERE completed = $1 AND priority = $2 AND category_id = $3 AND title ILIKE $4 ESCAPE '\' ORDER BY id` | `[false, 'high', 2, '%модель%']` |
| Чтение по id | `SELECT C FROM public.tasks WHERE id = $1` | `[4]` |
| Создание | `INSERT INTO public.tasks (title, priority, category_id) VALUES ($1, $2, $3) RETURNING C` | `['Проверить PostgreSQL', 'high', 2]` |
| Частичное изменение | `UPDATE public.tasks SET priority = $1 WHERE id = $2 RETURNING C` | `['low', 35]` |
| Удаление | `DELETE FROM public.tasks WHERE id = $1` | `[35]` |

ID 35 соответствует задаче индивидуального варианта; для прямых запросов до reset фактический ID был 39. Фактический ID возвращает identity. POST не передаёт `completed`, используется DEFAULT false. SELECT/UPDATE возвращают `rows[0] ?? null`, DELETE проверяет `rowCount === 1`. Динамические имена выбираются только из фиксированного списка; пользовательские значения не включаются в текст SQL. `Object.hasOwn` сохраняет значение false. Порядок фильтров: completed, priority, categoryId, q; порядок PATCH: title, completed, priority, categoryId, затем id.

В LIKE и ILIKE `%` означает произвольную последовательность, `_` — один символ, `\` — экранирование. `escapeLikePattern` добавляет обратную косую черту перед всеми тремя символами. Для строки `50%_готово` параметр содержит `%50\%\_готово%`, а SQL — `title ILIKE $1 ESCAPE '\'`. Алиас `AS "categoryId"` сохраняет регистр JSON-поля и совместимость с React.

## 5. Reset и обработка ошибок

`reset` получает один клиент через `pool.connect()`, начинает `BEGIN`, удаляет задачи, затем категории, вставляет 3 категории и 12 задач из набора ПР11 параметризованными INSERT. `setval(pg_get_serial_sequence(...), max(id), true)` синхронизирует обе последовательности. `COMMIT` завершает успешное восстановление. В `catch` выполняется `ROLLBACK`, ошибка пробрасывается выше; `finally` возвращает клиент через `release()`. ROLLBACK отменяет изменения таблиц, но не гарантирует откат изменения sequence. Reset не предназначен для публичного сервиса.

| SQLSTATE | HTTP и код |
|---|---|
| 23503 | 400 VALIDATION_ERROR, категория |
| 23502, 23514, 22001 | 400 VALIDATION_ERROR |
| класс 08, 57P01 | 503 DATABASE_UNAVAILABLE |
| Неожиданная ошибка | 500 INTERNAL_ERROR |

Готовый `errors.js` централизованно обрабатывает ошибки. Секреты, SQL, stack trace, constraint и текст драйвера не попадают в HTTP-ответ. Валидация приложения не заменяет ограничения базы.

## 6. Команды запуска

Проверить существующие базы ПР11, не перезаписывая данные:

```powershell
psql -X -h 127.0.0.1 -p 5432 -U tip_app -d tip_tasks -c "SELECT current_database(), current_user, (SELECT count(*) FROM public.categories) AS categories, (SELECT count(*) FROM public.tasks) AS tasks;"
npm ci
npm start
```

Ожидается исходное состояние 3 категории, 12 задач. При необходимости схема и seed применяются только к новой пустой учебной базе. В клиенте ПР8 задать `VITE_API_URL=http://127.0.0.1:5505/api`, выполнить `npm run dev`. Для production — `npm run build`, `npm run preview`. Серверы ПР10 и ПР8 API остановить.

## 7. Автоматические проверки

Тесты преподавателя сохранены без изменений. Для интеграционных тестов использована отдельная база `tip_tasks_test` из ПР11. В PowerShell временная переменная соединения берётся из локального `.env` с заменой имени базы, без вывода секрета:

```powershell
npm run check:queries
npm run check:api
$line = Get-Content .env | Where-Object { $_ -like 'DATABASE_URL=*' }
$env:DATABASE_URL = ($line -replace '^DATABASE_URL=', '') -replace '/tip_tasks$', '/tip_tasks_test'
if ($env:DATABASE_URL -like '*/tip_tasks_test') {
    npm run check:db
    npm test
}
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
```

| Набор | Ожидается | Фактический результат |
|---|---:|---|
| `npm run check:queries` | 14 | 14/14 |
| `npm run check:api` | 11 | 11/11 |
| `npm run check:db` | 1 | 1/1, CRUD на реальной PostgreSQL |
| `npm test` с DATABASE_URL | 26 | 26/26, fail 0, skipped 0 |

Общий набор включает предыдущие три группы, поэтому результат — 26 различных проверок, а не 52. Длительность общего прогона 497,9106 мс. Отдельная DB-проверка завершилась за 291,5314 мс. Тесты подтверждают порядок параметров, сохранение `false`, обработку гонки удаления, формат HTTP-ответов, безопасные ошибки и откат при сбое reset.

Протоколы: [все тесты](results/all-tests.txt), [отдельный DB-тест](results/db-test.txt), [предварительные модульные тесты](results/preliminary-unit-tests.txt).

![Результат 26 тестов](screenshots/04-all-tests.png)

## 8. Ручной протокол (раздел 12.3 методички)

| № | Сценарий | Фактический результат | Подтверждение |
|---:|---|---|---|
| 1 | Запуск с верным .env | API запущен, health 200, connected | [health](screenshots/02-health.png) |
| 2 | Запуск без DATABASE_URL | «Не задан DATABASE_URL»; новый процесс не запущен | [ошибка](screenshots/09-missing-config.png) |
| 3 | Категории и задачи | 3 категории, 12 задач, `categoryId` | [чтение](results/read-api.txt) |
| 4 | Четыре фильтра | 200, пустая выборка для false/high/2/API; порядок `$1…$4` подтверждён тестом | [чтение](results/read-api.txt) |
| 5 | Поиск %, _, \ | Найдена только запись ID 40 с буквальными символами | [CRUD и поиск](results/crud-search.txt) |
| 6 | POST | 201, Location `/api/tasks/39`, id 39 > 34 | [POST](results/create-task.txt) |
| 7 | Перезапуск и GET | 200, запись №39 сохранилась | [GET](results/after-restart.txt) |
| 8 | PATCH одного поля | completed=true, остальные поля сохранены; после перезапуска тот же JSON | [PATCH](results/patch-validation.txt), [GET](results/after-restart.txt) |
| 9 | DELETE и новый POST | 204, GET 404, новый id 40 > 39 | [CRUD](results/crud-search.txt) |
| 10 | categoryId 999 | 400 VALIDATION_ERROR, List unchanged: True; неверный PATCH также отклонён | [CRUD](results/crud-search.txt), [PATCH](results/variant-validation.txt) |
| 11 | Недоступность БД | Альтернативный сценарий: отказ запуска с портом 1 (`ECONNREFUSED`); основной API с правильной конфигурацией отвечает 200 connected | [ошибка/health](screenshots/15-db-startup-error.png) |
| 12 | Reset | 200, reset=true, 12 задач, 3 категории, исходные ID и значения восстановлены | [reset](results/reset.txt) |
| 13 | Сбой reset | В тесте с имитацией ошибки в середине транзакции подтверждены BEGIN, ROLLBACK, release; промежуточный COMMIT не выполнен | [тесты](results/all-tests.txt), [код теста](checks/store.test.js) |
| 14 | React и preview | Вариант №3, SELECT, успешный CRUD в dev и preview | [вариант](screenshots/11-variant-low.png), [SELECT](screenshots/12-direct-select.png), [preview](screenshots/14-preview-crud.png) |

Пункт 11 проверен альтернативным способом, описанным в методичке: недоступный порт задан только в окружении отдельного процесса, локальный `.env` сохранён. Остановка службы PostgreSQL и ответ health работающего API в момент остановки отдельно не выполнялись; преобразование SQLSTATE в 503 проверено HTTP-тестом. Пункт 13 подтверждён тестом с подменённым клиентом; реальный сбой в транзакции базы отдельно не вводился.

### 8.1. Чтение и фильтрация

При работающем API (PowerShell):

```powershell
$api = 'http://127.0.0.1:5505/api'
curl.exe -i "$api/health"
curl.exe -i "$api/categories"
curl.exe -i "$api/tasks"
curl.exe -i "$api/tasks?completed=false&priority=high&categoryId=2&q=API"
```

Категории: 1 — Учёба, 2 — Проект, 3 — Организация. Исходные ID задач: 1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34. Четыре условия объединены через AND; получено `{"data":[],"meta":{"total":0,"filters":{"completed":false,"priority":"high","categoryId":2,"q":"API"}}}`. В реальном SQL параметрам соответствуют `[false, 'high', 2, '%API%']`.

![Подключение API к базе](screenshots/02-health.png)

### 8.2. Прямые HTTP-запросы и сохранение данных

Для воспроизведения POST/PATCH в PowerShell используется временный JSON-файл без BOM (ID брать из ответа; в проведённой проверке — 39):

```powershell
$api = 'http://127.0.0.1:5505/api'
$file = Join-Path $env:TEMP 'pr12-task.json'
$utf8 = [System.Text.UTF8Encoding]::new($false)
[System.IO.File]::WriteAllText($file, '{"title":"Проверить PostgreSQL","priority":"high","categoryId":2}', $utf8)
curl.exe -i -X POST "$api/tasks" -H "Content-Type: application/json" --data-binary "@$file"
[System.IO.File]::WriteAllText($file, '{"completed":true}', $utf8)
curl.exe -i -X PATCH "$api/tasks/39" -H "Content-Type: application/json" --data-binary "@$file"
curl.exe -i "$api/tasks/39"
```

POST вернул HTTP 201 и Location: `/api/tasks/39`. Тело ответа:

```json
{"data":{"id":39,"title":"Проверить PostgreSQL","completed":false,"priority":"high","categoryId":2}}
```

![Создание задачи](screenshots/05-create-task.png)

PATCH с телом `{"completed":true}` вернул 200. Некорректный PATCH с телом `{"title":"Wrong title","categoryId":999}` вернул 400. JSON успешного PATCH и последующего GET в протоколе совпадают. После остановки API (`Ctrl+C`) и повторного `npm start` выполнен GET:

```powershell
curl.exe -i "http://127.0.0.1:5505/api/tasks/39"
```

```json
{"data":{"id":39,"title":"Проверить PostgreSQL","completed":true,"priority":"high","categoryId":2}}
```

HTTP 200 после перезапуска подтверждает постоянство и сохранение всех полей. Кодировка вывода терминала на скриншоте искажена; текстовый протокол приведён в UTF-8 без изменения данных.

![GET после перезапуска](screenshots/07-after-restart.png)

### 8.3. Удаление, последовательность, поиск и отрицательный POST

```powershell
curl.exe -i -X DELETE "$api/tasks/39"
curl.exe -i "$api/tasks/39"
[System.IO.File]::WriteAllText($file, '{"title":"PR12 %_\\ test","priority":"high","categoryId":2}', $utf8)
curl.exe -i -X POST "$api/tasks" -H "Content-Type: application/json" --data-binary "@$file"
curl.exe -G "$api/tasks" --data-urlencode 'q=%_\'
[System.IO.File]::WriteAllText($file, '{"title":"Invalid task","priority":"high","categoryId":999}', $utf8)
curl.exe -i -X POST "$api/tasks" -H "Content-Type: application/json" --data-binary "@$file"
```

DELETE вернул 204 без тела, GET — 404 TASK_NOT_FOUND. Новый POST вернул 201 с id 40. Буквальный поиск вернул только эту задачу (`meta.total=1`). Некорректный POST вернул 400 с безопасным сообщением о категории; полные списки до и после совпали (`List unchanged: True`). Подробности — [текстовый протокол](results/crud-search.txt).

### 8.4. Восстановление исходного набора и ошибки конфигурации

```powershell
curl.exe -i -X POST "$api/debug/reset"
curl.exe -sS "$api/tasks"
curl.exe -sS "$api/categories"
```

Reset вернул `{"data":{"reset":true,"total":12}}`. После него получены исходные 12 задач и 3 категории, идентичные первому GET. Следующий созданный в React ID — 35 (последовательность намеренно синхронизируется с исходным набором при учебном reset).

![Восстановление набора](screenshots/08-reset.png)

Для проверки отсутствующей конфигурации отдельно выполнено `node src/server.js` без переменной DATABASE_URL; этот запуск не читает `.env` автоматически. Для недоступной БД в отдельном терминале временно переопределена переменная:

```powershell
$line = Get-Content .env | Where-Object { $_ -like 'DATABASE_URL=*' }
$env:DATABASE_URL = ($line -replace '^DATABASE_URL=', '') -replace ':5432/', ':1/'
node src/server.js
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
curl.exe -i "http://127.0.0.1:5505/api/health"
```

Получено `ECONNREFUSED 127.0.0.1:1`; основной API, использующий корректную конфигурацию, вернул 200 и connected. Секреты в отчёте не раскрываются.

![Отсутствие конфигурации](screenshots/09-missing-config.png)

![Недоступное подключение и успешный health](screenshots/15-db-startup-error.png)

## 9. Индивидуальный вариант №3

После reset в React включён фильтр «Высокий». Создана задача «Проверка варианта 3 ПР12» с категорией «Проект». Через форму редактирования приоритет изменён на низкий. После перезапуска API задача отсутствует в high, присутствует в low; прямой SELECT подтверждает запись в PostgreSQL.

| Метод и путь | Тело / параметры | Результат |
|---|---|---|
| POST `/api/tasks` | `{"title":"Проверка варианта 3 ПР12","priority":"high","categoryId":2}` | 201, id 35 |
| GET `/api/tasks?priority=high` | high | 200; после изменения зафиксировано 5 задач |
| PATCH `/api/tasks/35` | Изменение priority на low через форму | 200 |
| GET `/api/tasks?priority=high` | high | 200, 5 задач, №35 отсутствует |
| Перезапуск API; GET `/api/tasks?priority=low` | low | 200, 4 задачи, №35 присутствует |
| PATCH `/api/tasks/35` | `{"title":"Invalid change","categoryId":999}` | 400 VALIDATION_ERROR; Task unchanged: True |
| GET `/api/tasks/35` | id 35 | Запись сохранена, priority low |

![Высокий приоритет после редактирования](screenshots/10-variant-high.png)

![Низкий приоритет после перезапуска API](screenshots/11-variant-low.png)

Прямая проверка:

```powershell
psql -X -h 127.0.0.1 -p 5432 -U tip_app -d tip_tasks -c "SELECT id, title, completed, priority, category_id FROM public.tasks WHERE id = 35;"
```

| id | title | completed | priority | category_id |
|---:|---|---|---|---:|
| 35 | Проверка варианта 3 ПР12 | f | low | 2 |

![Прямой SELECT](screenshots/12-direct-select.png)

Отрицательный PATCH вернул `VALIDATION_ERROR` и `details.categoryId = "Категория не найдена."`; сравнение до и после — True. [Протокол](results/variant-validation.txt).

### 9.1. Production preview

Клиент ПР8 использует `VITE_API_URL=http://127.0.0.1:5505/api`. В папке `practice-08` выполнены `npm run build` и `npm run preview`. Vite 7.3.6 собрал 38 модулей за 948 мс; preview запущен по адресу `http://127.0.0.1:4173/`.

![Сборка и preview](screenshots/13-build-preview.png)

В preview создана задача №36 с высоким приоритетом (201), изменён приоритет на низкий (200), затем задача удалена (204). Повторные запросы списка вернули 200; в списке низкого приоритета осталась задача №35 из индивидуального варианта. Старая информационная надпись клиента ПР8 о потере изменений при перезапуске относится к ПР10; фактическое поведение ПР12 подтверждено повторным GET и SELECT. Код клиента не изменялся в рамках ПР12.

![CRUD в preview](screenshots/14-preview-crud.png)

## 10. Исправленная ошибка

В стартовой заготовке методы builders и store содержали TODO и возвращали ошибку NOT_IMPLEMENTED. Реализация устранила этот дефект: запросы формируются с параметрами, CRUD выполняется в PostgreSQL, тесты проходят. Для `completed=false` используется проверка наличия значения вместо truthy-проверки; модульный тест подтверждает сохранение false.

При запуске тестов обнаружилась отдельная ошибка окружения: две команды PowerShell при вставке склеились, поэтому DATABASE_URL для тестовой базы не установилась. После отдельного задания переменной запущен `npm test`, получено 26/26 и skipped 0. При перезапуске API также возникали временные ошибки соединения; после запуска и повторного GET получен HTTP 200 и сохранённая запись. Это ошибки выполнения команд, а не дефекты SQL-кода.

## 11. Контрольные вопросы

1. **Почему Pool?** Пул переиспользует физические подключения, ограничивает их число и снижает накладные расходы.
2. **pool.query и client.query?** Первый автоматически берёт и возвращает подключение для одного запроса; второй работает на закреплённом клиенте.
3. **Зачем один клиент в транзакции?** BEGIN/COMMIT/ROLLBACK действуют в рамках одной сессии, а не всего пула.
4. **Без release?** Клиент останется занятым, пул может исчерпаться, новые запросы начнут ожидать.
5. **Почему параметры не для колонок?** Они передают значения, не меняя структуру SQL; идентификаторы выбираются из доверенного списка.
6. **Зачем фиксированный порядок?** Предсказуемая нумерация параметров, проверяемость и одинаковый SQL для одинакового набора полей.
7. **Почему экранировать %, _, \\?** В ILIKE они имеют специальный смысл; буквальный поиск должен трактовать их как символы строки.
8. **Зачем AS "categoryId"?** PostgreSQL приводит некавыченные идентификаторы к нижнему регистру; кавычки сохраняют camelCase.
9. **Почему не вычислять id в POST?** max+1 и count+1 подвержены гонкам; identity/sequence выдаёт ID в базе.
10. **Отсутствие строки и ошибка?** Успешный SELECT с пустым rows означает отсутствие ресурса; отклонённый Promise — сбой выполнения запроса.
11. **RETURNING?** Возвращает фактическую созданную или изменённую строку без отдельного SELECT.
12. **Почему UPDATE может вернуть ноль?** Между GET и UPDATE другая операция могла удалить строку.
13. **Почему нужен FOREIGN KEY?** Категория может исчезнуть между проверкой JavaScript и записью; ограничение проверяет целостность в базе.
14. **Зачем SQLSTATE?** Стабильный машиночитаемый код не зависит от языка текста ошибки.
15. **Что нельзя отправлять клиенту?** Пароль, строку соединения, SQL, stack trace, constraint, detail и внутренние сообщения драйвера.
16. **F5 и перезапуск API?** F5 перезапускает клиент; перезапуск API очищает память процесса. PostgreSQL хранит строки независимо от процесса API.
17. **Почему reset не публичный?** Он уничтожает пользовательские данные; доступен только в локальном учебном режиме.
18. **Что гарантирует ROLLBACK?** Отменяет транзакционные изменения таблиц, но не гарантирует возврат выданных sequence-значений.
19. **Почему npm test без URL недостаточно?** Реальный DB-тест пропускается, остаются проверки с подменённым хранилищем/пулом.
20. **Что изменить для пользователей?** Добавить таблицу пользователей и связь с задачами, аутентификацию, авторизацию, ограничение запросов по владельцу, безопасную конфигурацию и дополнительные тесты.

## 12. Вывод

В отличие от массива ПР10, реализованное хранилище обращается к PostgreSQL, использует параметры SQL, пул подключений и транзакцию reset. На учебной базе успешно выполнены все 26 автоматических тестов без пропусков, отдельный DB-тест, прямые HTTP-запросы, индивидуальный вариант №3, прямой SELECT и CRUD в production preview. Подтверждено сохранение данных после перезапуска API. Параметризация, ограничения базы и безопасная обработка ошибок сохраняют HTTP-контракт предыдущей работы. Работа предназначена для локального учебного использования.

## 13. Материалы и публикация

- Реализованные файлы: [query-builders.js](src/query-builders.js), [store.js](src/store.js).
- Исходные проверки: [checks](checks/); схема и данные: [sql](sql/); пример: [persistence.js](examples/persistence.js).
- [Все текстовые протоколы](results/), [скриншоты](screenshots/).
- [React-клиент ПР8](../practice-08/README.md).
- [ПР12 в текущем репозитории](./README.md).

Коммит и публикация выполняются после переноса итогового отчёта. Хеш коммита ещё не зафиксирован. Перед отправкой необходимо исключить `.env`, `node_modules` и лишний локальный `results.zip`. В корне репозитория проверить `git status --short`, `git check-ignore -v practice-12/.env`, затем `git add practice-12`, `git commit -m "Add pr12"`, `git push`.

### Дополнительные скриншоты

Оригинальные изображения сохранены, кроме закрытого участка команды подключения на скриншоте 03 (защита секрета). Скриншоты промежуточных ошибок приложены как история выполнения, а не как доказательство неуспеха итогового решения.

| Файл | Содержание |
|---|---|
| [01](screenshots/01-environment.png) | Установка зависимостей, начальное состояние БД, старт API |
| [03](screenshots/03-unit-api-tests-setup-error.png) | 14 и 11 тестов, ошибка настройки окружения |
| [06](screenshots/06-url-variable-error.png) | Ошибка переменной адреса при переключении терминала |
| [06b](screenshots/06b-connection-refused.png) | Запрос в момент остановки API |
| [11 (промежуточный)](screenshots/11-variant-restart-error.png) | Сетевой сбой при перезапуске, устранённый повторным запуском |

