# Система управления библиотечным фондом

Учебное REST API для каталога книг, регистрации читателей, выдачи и возврата книг. Приложение учитывает просрочки и штрафы, собирает статистику и импортирует каталог из CSV.

Стек проекта — Node.js, Express, PostgreSQL 16 и pg, Zod, node-cron, Busboy, csv-parse, Docker Compose и OpenAPI 3.

## Запуск

Выполните команду из корня проекта при работающем Docker.

```sh
docker compose up --build -d
```

Для отдельного исполняемого файла Compose эквивалентная команда — `docker-compose up --build -d`. Миграции применяются автоматически. При настройках по умолчанию API доступно на `http://localhost:3000`.

[Открыть интерфейс библиотеки](http://localhost:3000/). В нём доступны каталог с импортом CSV, читатели, журнал выдач и статистика. Кнопка в верхнем правом углу переключает светлую и тёмную темы.

## REST API

| Метод и путь | Назначение и параметры |
| --- | --- |
| `GET /api/health` | Проверка API и подключения к БД |
| `POST /api/books` | Добавить книгу |
| `GET /api/books` | Каталог с фильтрами `search`, `genre` и пагинацией `page`, `limit` |
| `GET /api/books/:id` | Карточка книги с числом доступных экземпляров |
| `PATCH /api/books/:id` | Изменить книгу |
| `DELETE /api/books/:id` | Удалить книгу без истории выдач |
| `POST /api/books/import` | Импорт CSV, multipart-поле `file` |
| `POST /api/readers` | Зарегистрировать читателя |
| `GET /api/readers` | Список читателей с фильтрами `search`, `status` и пагинацией `page`, `limit` |
| `GET /api/readers/:id` | Карточка читателя |
| `PATCH /api/readers/:id` | Изменить данные или статус читателя |
| `DELETE /api/readers/:id` | Удалить читателя без истории выдач |
| `POST /api/loans` | Выдать книгу |
| `GET /api/loans` | История с фильтрами `readerId`, `bookId`, `status` и пагинацией `page`, `limit` |
| `GET /api/loans/:id` | Карточка выдачи |
| `POST /api/loans/:id/return` | Вернуть книгу и начислить штраф за просрочку |
| `GET /api/statistics/top-books` | Топ-5 книг за период `from`–`to` |
| `GET /api/statistics/overdue-readers` | Читатели с текущими просрочками и пагинацией `page`, `limit` |

Для обоих маршрутов статистики также доступен префикс `/api/stats`.

## Переменные окружения

Compose работает с демонстрационными значениями. Для своих настроек используйте `.env.example` как образец для `.env`.

| Переменная | Значение по умолчанию в Compose | Назначение |
| --- | --- | --- |
| `PORT` | `3000` | Внешний порт API |
| `DATABASE_URL` | Формируется из `POSTGRES_*` | Строка подключения PostgreSQL, в Compose хост `db` |
| `POSTGRES_DB` | `web_maga` | Имя базы |
| `POSTGRES_USER` | `web_maga` | Пользователь PostgreSQL |
| `POSTGRES_PASSWORD` | `demo_password` | Демонстрационный пароль |
| `DEFAULT_LOAN_DAYS` | `14` | Срок выдачи в календарных днях UTC |
| `FINE_PER_DAY` | `10` | Ставка штрафа в рублях за день |
| `CRON_SCHEDULE` | `5 0 * * *` | Ежедневная проверка в 00:05 UTC |
| `TZ` | `UTC` | Часовой пояс контейнеров |

## Swagger

[Открыть Swagger UI на /docs](http://localhost:3000/docs).
