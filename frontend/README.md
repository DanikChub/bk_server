# Next.js frontend

## Запуск

Нужны Node.js 22.12+, PostgreSQL с исходной схемой и применёнными SQL-миграциями
`database/migrations/`, а также запущенный NestJS API из каталога `backend/`.

```powershell
Copy-Item .env.example .env.local
# Настроить DATABASE_URL и APP_URL в .env.local.
npm ci
npm run db:migrate
npm run dev
```

Для локальной разработки укажите `APP_URL=http://localhost:3001`, если запускаете
на порту 3001, или `APP_URL=http://localhost:3000` для стандартного порта Next.js.
При необходимости измените `PORT`.

## Вызовы NestJS

`NEST_API_BASE_URL` задаёт внутренний адрес NestJS, по умолчанию
`http://127.0.0.1:3002/api`. Браузер вызывает `/api/nest/...`; Next.js передаёт
сессию `consulting_session` в заголовке Bearer. Сырые токены не попадают в URL,
ответы прокси не кэшируются. Маршруты авторизации остаются на `/api/auth/*`.

Для совместной работы обоих приложений NestJS и Next.js должны подключаться к
одной PostgreSQL. Примените `database/migrations/004_next_runtime.sql`: NestJS
проверяет активную запись `NextSessions`, срок действия, `SecurityStamp`, статус
пользователя и tenant. При выходе Next.js удаляет эту запись, и прокси перестаёт
принимать сессию.

Профиль клиента пока сохраняет старые вызовы Next.js для карточки, формы,
пользователей и списка заявок. Вкладки договоров, статистики и событий, а также
пакеты в боковой панели уже используют NestJS API. Эти вызовы проходят через
серверный прокси; CORS браузера не открывает прямой доступ к API.

## Проверки

```powershell
npm run typecheck
npm test
npm run test:backend
```
