# Расписание MAX · мини-приложение

Расписание по группе, преподавателю или аудитории с избранным.

## Запуск

Нужны Node.js 22.12+, MySQL, свой токен бота MAX, совместимый сервис расписания (РУЗ) и HTTPS-адрес. Отдельно запускать чат-бота не нужно.

1. Скачайте проект:

   ```sh
   git clone https://github.com/flamegold/max-schedule.git
   cd max-schedule
   cp .env.example .env
   ```

2. Создайте пустую базу `timetable` с кодировкой `utf8mb4` и пользователя `timetable` с доступом только к ней. Один раз загрузите схему:

   ```sh
   mysql -u timetable -p timetable < sql/schema.sql
   ```

   В `.env` укажите пароль базы `DB_PASSWORD`, токен бота `BOT_TOKEN` и адрес своего РУЗ `RUZ_BASE_URL`. Готового источника расписания по умолчанию нет.

3. Соберите и запустите приложение:

   ```sh
   npm ci
   npm run webapp:build
   NODE_ENV=production npm run webapp
   ```

4. Направьте свой HTTPS-адрес через обратный прокси на `127.0.0.1:3000`. Укажите этот HTTPS-адрес в [настройках мини-приложения MAX](https://dev.max.ru/docs/webapps/introduction/) и откройте расписание из чата с ботом.

<details>
<summary>Дополнительно: база, РУЗ, проверка и разработка</summary>

- **База.** MySQL хранит избранное. Для локального MySQL укажите в `DB_SOCKET` путь из `SELECT @@socket;`. Для TCP оставьте `DB_SOCKET` пустым и укажите `DB_HOST` и `DB_PORT`. Если схему применяет администратор, приложению достаточно прав SELECT, INSERT, UPDATE и DELETE на свою базу.
- **РУЗ.** Поддерживаются методы `faculties`, `groups`, `lecturers`, `auditoriums`, `lessons`. Лицензия на код не распространяется на данные и внешние сервисы.
- **Ссылки «Поделиться».** Задайте `VITE_BOT_NAME` без `@` перед сборкой, если они нужны.
- **Проверка.** `curl http://127.0.0.1:3000/api/health` проверяет сервер, `/api/schedule/health` проверяет РУЗ, `npm test` запускает тесты.
- **Локальная разработка.** `npm run webapp:dev` → `http://localhost:5173/?devUserId=1`. Используйте отдельную тестовую базу и не публикуйте этот режим в интернете.

</details>

[Лицензия MIT](LICENSE)
