# Эксплуатационная памятка

## Запуск

Требуются Node.js 24.x, npm, Docker Engine и Compose v2. В каталоге `practice-14` выполнить `npm ci --include=dev`, создать `.env` из `.env.example` и указать локальные значения. Для контейнеров задать отдельный `POSTGRES_PASSWORD` (буквы и цифры, чтобы его можно было включить в URI). Не публиковать `.env`.

Локально: `npm run db:prepare` на пустой учебной базе (существующая схема не пересоздаётся), затем `npm start`. Контейнерный запуск: `docker compose up --build -d`. Порт по умолчанию 5505; если он занят, выбрать свободный порт через `API_PORT` и соответствующий `SMOKE_BASE_URL`. Контейнер API слушает 5505 внутри сети.

## Проверка состояния

- `docker compose ps` — состояние сервисов.
- `curl.exe -i http://127.0.0.1:5505/health/live` — 200, процесс жив.
- `curl.exe -i http://127.0.0.1:5505/health/ready` — 200 с версией либо 503 при отказе БД.
- `npm run smoke` — состояние и чтение задач.
- `docker compose logs --tail=20 api` — JSON-события, request id.
- `npm run release:check` — на отдельной учебной базе с суффиксом `_test`.

## Остановка

`docker compose down` останавливает сервисы, оставляя named volume. Локально — Ctrl+C. При SIGINT/SIGTERM сервер закрывает HTTP и pool; предел 10 секунд. `docker compose down -v` **удаляет данные**, не используется при обычной остановке.

## Резервирование и восстановление

Пример для контейнерной учебной базы с именем `tip_tasks`, ролью `tip_app`. Команды выполняются в каталоге проекта. Если локальные имена изменены, заменить их в командах.

```powershell
docker compose exec -T db pg_dump -U tip_app -d tip_tasks -Fc -f /tmp/tip_tasks.dump
docker compose cp db:/tmp/tip_tasks.dump ./tip_tasks.dump
docker compose exec -T db rm /tmp/tip_tasks.dump
```

Хранить дамп локально, не добавлять в Git. Восстанавливать в отдельную новую пустую БД, предварительно проверив имена и отсутствие такой базы:

```powershell
docker compose exec -T db createdb -U tip_app tip_tasks_restore
docker compose cp ./tip_tasks.dump db:/tmp/tip_tasks.dump
docker compose exec -T db pg_restore --exit-on-error -U tip_app -d tip_tasks_restore /tmp/tip_tasks.dump
docker compose exec -T db psql -U tip_app -d tip_tasks_restore -c 'SELECT count(*) FROM public.tasks;'
docker compose exec -T db rm /tmp/tip_tasks.dump
```

Не использовать `--clean` для рабочей базы. Убедиться в успешном завершении каждой команды. Дамп может содержать пользовательские данные.

## Диагностика

| Симптом                          | Проверка                                                                             | Безопасное действие                                                |
| -------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| API не запускается               | `docker compose ps`, `docker compose logs --tail=20 api`                             | Проверить порт, конфигурацию и режим, не показывать секреты.       |
| Readiness 503, liveness 200      | `docker compose ps`, `docker compose exec db pg_isready -U tip_app -d tip_tasks`     | Запустить БД, проверить локальные настройки и дождаться readiness. |
| Нет request id или логов         | `curl.exe -i http://127.0.0.1:5505/health/live`, `docker compose logs --tail=20 api` | Проверить версию контейнера и LOG_LEVEL=info.                      |
| Quality gate красный             | `npm run quality`                                                                    | Исправить исходную причину, не отключать тесты и пороги.           |
| DB-тест отказывается запускаться | Проверить имя тестовой базы без печати URL                                           | Указать отдельную базу с суффиксом `_test`.                        |
| После restart нет задачи         | `docker compose ps`, проверить имя проекта и named volume                            | Восстановить правильное подключение; не удалять volume.            |

## Известные ограничения

Учебный API не имеет авторизации, TLS и внешнего мониторинга; не выставлять его в публичную сеть. Readiness прекращает ожидание ping за 1 секунду, но не отменяет уже отправленный SQL-запрос. Docker Compose — односерверная модель, без высокой доступности. Резервирование и восстановление описаны, отдельное выполнение не подтверждено.
