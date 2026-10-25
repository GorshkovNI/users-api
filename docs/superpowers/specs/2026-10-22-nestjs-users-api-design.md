# Users API — дизайн

**Дата:** 2026-10-22
**Статус:** утверждён

## 1. Цель

Учебный REST API на NestJS с PostgreSQL: регистрация, аутентификация по JWT с ротацией
refresh-токенов, профиль, список пользователей с пагинацией и поиском, обновление и
мягкое удаление. Покрытие Swagger-документацией и тестами.

Инфраструктура (PostgreSQL, Redis) поднимается через `docker compose up`. Само
приложение запускается локально через `npm run start:dev` — в образ не упаковывается.

## 2. Стек

| Слой | Технология |
|---|---|
| Фреймворк | NestJS 11 + Fastify adapter (`@nestjs/platform-fastify`) |
| БД | PostgreSQL 17 |
| Доступ к БД | Kysely + `pg` |
| Миграции | Kysely `Migrator` + `FileMigrationProvider` |
| Кэш | Redis 7, клиент `ioredis` (отзыв access-токенов) |
| JWT | `@nestjs/jwt`, `@nestjs/passport`, `passport-jwt` |
| Валидация env | zod |
| Валидация DTO | `class-validator` + `class-transformer` |
| Хэш паролей | `argon2` |
| Документация | `@nestjs/swagger` + CLI-плагин |
| Тесты | Jest + supertest |
| Язык | TypeScript, `strict: true`, `any` запрещён правилом линтера |
| Линтер и формат | oxlint с `--type-aware` (tsgolint) + oxfmt |

### Замечания по Fastify

- В exception filter ответ отправляется через `reply.status(code).send(body)`, не `.json()`.
- В e2e-тестах перед запросами нужен `await app.getHttpAdapter().getInstance().ready()`.
- Токены возвращаются в теле ответа, не в cookie — плагины `@fastify/cookie` не нужны.

## 3. Схема базы данных

Схема создаётся **только миграциями**. Автосинхронизация не используется.

### 3.1 Миграция `001_create_users`

```
id            uuid          pk default gen_random_uuid()
login         varchar(50)   not null
email         varchar(255)  not null
password_hash text          not null
age           smallint      not null  check (age between 14 and 120)
about         varchar(1000) not null default ''
role          text          not null default 'user' check (role in ('user','admin'))
created_at    timestamptz   not null default now()
updated_at    timestamptz   not null default now()
deleted_at    timestamptz   null
```

Индексы:

```sql
CREATE UNIQUE INDEX users_login_unique ON users (login) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX users_email_unique ON users (email) WHERE deleted_at IS NULL;
```

Частичные уникальные индексы, а не обычные constraint'ы: мягко удалённый пользователь
освобождает свой логин и email. При этом индекс остаётся полноценной гарантией уровня
БД — он атомарно ловит гонку двух одновременных регистраций с одним логином и бросает
PostgreSQL-код `23505`, который глобальный фильтр превращает в 409.

Проверка занятости логина в коде остаётся: она даёт внятное сообщение в обычном случае.
Индекс — последний рубеж для гонки.

`role` сделан текстовой колонкой с `check`, а не PG-enum: `ALTER TYPE ... ADD VALUE`
не работает внутри транзакции, из-за чего миграции enum'ов хрупкие. Надёжность здесь
та же.

### 3.2 Миграция `002_create_refresh_tokens`

```
id         uuid        pk default gen_random_uuid()
user_id    uuid        not null references users(id) on delete cascade
session_id uuid        not null
jti        uuid        not null unique
token_hash char(64)    not null          -- sha256(token), hex
expires_at timestamptz not null
revoked_at timestamptz null
created_at timestamptz not null default now()
```

Индексы:

```sql
CREATE INDEX refresh_tokens_active ON refresh_tokens (user_id) WHERE revoked_at IS NULL;
CREATE INDEX refresh_tokens_session ON refresh_tokens (session_id);
```

Сам refresh-токен в открытом виде не хранится — только `sha256` от него. Утечка дампа
БД не даёт возможности обновлять токены.

## 4. Токены и сессии

### 4.1 Модель сессии

Один вход = одна **сессия** с собственным `session_id` (uuid). Сессия живёт через всю
цепочку ротаций: при каждом refresh старая строка `refresh_tokens` отзывается, новая
вставляется с **тем же** `session_id`. Оба токена, access и refresh, несут `sid` в
payload.

Это даёт то, чего иначе не хватает: по access-токену видно, к какой сессии он
относится, значит `POST /auth/logout`, авторизованный только access-токеном, может
отозвать именно её refresh-цепочку, не трогая другие устройства.

### 4.2 Параметры

| Токен | Секрет | TTL (dev) | TTL (prod, в комментарии `.env.example`) | Payload |
|---|---|---|---|---|
| access | `JWT_ACCESS_SECRET` | `1m` | `15m` | `{ sub, login, role, sid, jti, iat, exp }` |
| refresh | `JWT_REFRESH_SECRET` | `3m` | `30d` | `{ sub, sid, jti, iat, exp }` |

Секреты **разные** — refresh нельзя подсунуть вместо access и наоборот: подпись не сойдётся.
Короткие TTL выбраны намеренно, чтобы истечение access было видно на ревью сразу.
Сроки задаются в конфиге через переменные окружения.

### 4.3 Что такое `jti`

`jti` (JWT ID, RFC 7519 §4.1.7) — uuid конкретного выпущенного экземпляра токена.
Используется в двух местах:

- **refresh**: по `jti` за один индексный поиск находится строка в `refresh_tokens`;
- **отзыв access**: `jti` кладётся в Redis denylist (см. 4.7).

### 4.4 Транспорт токенов

| Эндпоинт | Где токен |
|---|---|
| `/auth/refresh` | `Authorization: Bearer <refresh_token>` |
| `/auth/logout` и все защищённые ручки | `Authorization: Bearer <access_token>` |

Refresh-токен передаётся в заголовке, а не в теле: тогда `jwt-refresh.strategy.ts` —
обычная passport-стратегия с `ExtractJwt.fromAuthHeaderAsBearerToken()`, отличающаяся
от access-стратегии только секретом. Тела у `/auth/refresh` нет.

### 4.5 Ротация refresh-токена

`POST /auth/refresh`:

1. Проверить подпись refresh-секретом. Невалидна или истекла → 401.
2. Найти строку по `jti`. Не найдена → 401.
3. Сверить `sha256(token)` с `token_hash`. Не сошлось → 401.
4. **В одной транзакции**: проставить `revoked_at = now()` старой строке, вставить новую
   с тем же `session_id`.
5. Вернуть новую пару токенов.

Старый refresh-токен после этого не работает — это и есть ротация.

### 4.6 Обнаружение переиспользования

Если на шаге 2 строка найдена, но у неё уже `revoked_at IS NOT NULL` — предъявлен
токен, который уже был обменян. Это признак кражи: легитимный клиент такой токен
выбросил. Реакция: отозвать все активные refresh-токены **этой сессии** и вернуть 401.
Злоумышленник и жертва оба теряют сессию, цепочка обрывается. Другие устройства
пользователя не затрагиваются.

### 4.7 Отзыв access-токена

Access-токен не хранится на сервере — это основа stateless-подхода JWT: guard проверяет
подпись и срок, не ходя в БД. Цена этого — отозвать выпущенный токен нельзя, он валиден
до своего `exp`. Поэтому TTL короткий.

Для мгновенного отзыва используются два механизма в Redis, и `JwtAccessGuard` проверяет оба:

**(а) Точечный — когда сервер видит сам токен.** Это logout и самоудаление: `jti`
токена из текущего запроса кладётся в denylist.

```
SET denylist:<jti> 1 EX <секунд до exp>
```

**(б) Массовый — когда нужно отозвать токены чужого пользователя.** Админ меняет роль
или удаляет пользователя; выпущенные тому access-токены сервер никогда не видел и их
`jti` не знает. Зато он знает его **сессии**: `session_id` активных строк в
`refresh_tokens` — и каждый access-токен несёт свой `sid`. Поэтому гасятся сессии:

```
SET revoked-session:<sid> 1 EX <TTL access-токена>
```

Guard отвергает токен, чей `sid` лежит в Redis. Записей столько, сколько у человека
живых сессий; TTL равен сроку жизни access-токена, дольше ключ не нужен — все токены
этой сессии к тому моменту истекут сами.

Проверка обоих ключей — один `MGET` на запрос.

**Почему не отметка времени по пользователю.** Напрашивается `revoked-before:<userId>`
с unix-временем и проверкой `iat < метка`. Так делать нельзя: у `iat` разрешение в одну
секунду. Если метка — «сейчас», токен, выпущенный в ту же секунду, переживёт отзыв;
если «сейчас + 1», то, наоборот, свежевыданный токен будет отвергнут. Обе ошибки
реальны и стабильно всплывают в быстрых тестах. Отзыв по `sid` от времени не зависит
вовсе: новый вход получает новый `sid` и не задевается.

Чтобы и подписант токенов, и `revocation.service` пользовались одним значением,
config-слой отдаёт срок жизни access-токена **в секундах** (`accessTtlSeconds`),
разбирая `JWT_ACCESS_EXPIRES_IN` один раз при старте.

### 4.8 Logout

`POST /auth/logout` (авторизован access-токеном):

1. Отозвать все активные строки `refresh_tokens` с `session_id = sid` из payload.
2. Положить `jti` access-токена в denylist.

После выхода ни обновить токены, ни ходить с текущим access-токеном нельзя.
Сессии на других устройствах продолжают работать.

Побочный эффект, о котором стоит знать: refresh-токен, предъявленный после logout,
попадает под правило §4.6 — строка найдена и уже отозвана, значит формально это
«переиспользование». Ответ в обоих случаях верный (401), но если позже появится
логирование подозрительной активности, обычный выход будет выглядеть как кража.
Тогда понадобится отличать `revoked_at` по причине: `logout` или `rotated`.

## 5. Структура проекта

```
src/
├── main.ts
├── app.module.ts
├── config/
│   ├── env.schema.ts          # zod-схема, единственное место чтения process.env
│   ├── app.config.ts          # registerAs('app', ...)
│   ├── database.config.ts     # registerAs('database', ...)
│   ├── jwt.config.ts          # registerAs('jwt', ...)
│   └── redis.config.ts        # registerAs('redis', ...)
├── common/
│   ├── filters/all-exceptions.filter.ts
│   ├── dto/pagination-query.dto.ts, paginated-response.dto.ts
│   └── decorators/current-user.decorator.ts, roles.decorator.ts
├── database/
│   ├── database.module.ts     # провайдер Kysely-инстанса
│   ├── database.types.ts      # интерфейс DB для Kysely
│   ├── migrations/
│   │   ├── 001_create_users.ts
│   │   └── 002_create_refresh_tokens.ts
│   ├── migrate.ts             # CLI-раннер Migrator (latest/down)
│   └── seed.ts                # создание админа из env
└── modules/
    ├── auth/
    │   ├── auth.module.ts
    │   ├── auth.controller.ts
    │   ├── auth.service.ts
    │   ├── token.service.ts           # выпуск/проверка JWT
    │   ├── guards/jwt-access.guard.ts, jwt-refresh.guard.ts, roles.guard.ts
    │   ├── strategies/jwt-access.strategy.ts, jwt-refresh.strategy.ts
    │   └── dto/
    ├── sessions/
    │   ├── sessions.module.ts
    │   ├── sessions.service.ts        # фасад: погасить сессию целиком
    │   ├── revocation.service.ts      # Redis: denylist по jti + отзыв сессий
    │   └── refresh-token.repository.ts
    └── users/
        ├── users.module.ts
        ├── users.controller.ts
        ├── profile.controller.ts
        ├── users.service.ts
        ├── users.repository.ts
        └── dto/
```

### Границы слоёв

- **Контроллер** — принимает запрос, валидирует DTO, вызывает сервис, возвращает ответ.
  Никакой логики и никакого доступа к БД.
- **Сервис** — бизнес-правила, оркестрация, маппинг доменных ошибок в HTTP-исключения.
- **Репозиторий** — единственное место, где используется Kysely. Возвращает строки БД.
  Операции из нескольких запросов, которые обязаны быть атомарными (ротация refresh —
  отзыв старой строки и вставка новой), тоже живут в репозитории одним методом внутри
  `db.transaction()`. Сервис не должен знать о транзакциях — иначе Kysely протечёт в
  слой выше.
- **Конфиг** — единственное место, где читается `process.env`. Сервисы получают
  конфиг через DI (`ConfigType<typeof jwtConfig>`).

Работа с сессиями вынесена из `auth/` в отдельный модуль не по вкусовым причинам:
`AuthModule` нуждается в `UsersRepository`, а `UsersModule` — в отзыве сессий при
смене пароля и роли. Держи и то и другое в `AuthModule` — получишь цикл модулей.
`SessionsModule` не зависит ни от одного из них, поэтому цикла нет.

## 6. Конфигурация

`env.schema.ts` описывает zod-схему всех переменных. `ConfigModule.forRoot` вызывает её
в `validate`. Если переменной нет или она невалидна — приложение не стартует и печатает
список проблем с именами переменных.

Переменные:

```
NODE_ENV, PORT
DATABASE_HOST, DATABASE_PORT, DATABASE_USER, DATABASE_PASSWORD, DATABASE_NAME
JWT_ACCESS_SECRET, JWT_ACCESS_EXPIRES_IN
JWT_REFRESH_SECRET, JWT_REFRESH_EXPIRES_IN
REDIS_HOST, REDIS_PORT, REDIS_DB
ADMIN_LOGIN, ADMIN_EMAIL, ADMIN_PASSWORD
```

`ConfigModule.forRoot({ envFilePath: process.env.NODE_ENV === 'test' ? '.env.test' : '.env' })`.
В репозитории лежат `.env.example` и `.env.test` — последний не содержит секретов
(значения заведомо тестовые) и коммитится, чтобы прогон тестов не требовал ручной
настройки. `.env` в `.gitignore`.

`.env.test` отличается только `DATABASE_PORT=5433`, `DATABASE_NAME=users_api_test`
и `REDIS_DB=1` — так тесты не задевают ни рабочую БД, ни рабочий Redis.

## 7. Эндпоинты

| Метод | Путь | Доступ | Успех |
|---|---|---|---|
| POST | `/auth/register` | public | 201 |
| POST | `/auth/login` | public | 200 |
| POST | `/auth/refresh` | refresh-токен | 200 |
| POST | `/auth/logout` | access-токен | 204 |
| GET | `/profile/my` | авторизованный | 200 |
| PATCH | `/profile/my` | авторизованный | 200 |
| DELETE | `/profile/my` | авторизованный | 204 |
| GET | `/users` | авторизованный | 200 |
| PATCH | `/users/:id` | admin | 200 |
| DELETE | `/users/:id` | admin | 204 |

### 7.1 Соглашение об именах полей

Везде camelCase, **кроме** двух полей в ответах `/auth/*`: `access_token` и
`refresh_token`. Их имена зафиксированы формулировкой задания, поэтому оставлены
как есть; это единственное исключение, и оно отмечено в README.

### 7.2 `POST /auth/register`

Тело: `login` (3–50), `email`, `password` (мин. 8), `age` (14–120),
`about` (опционально, до 1000, по умолчанию пустая строка).
Ответ: `{ access_token, refresh_token }`.

### 7.3 `POST /auth/login`

Тело: `login`, `password`. Ответ: `{ access_token, refresh_token }`.
Неверный логин и неверный пароль дают одинаковый 401 — чтобы нельзя было перебором
узнать, какие логины существуют.

### 7.4 `GET /profile/my`

Идентификатор берётся из токена, параметра `:id` в маршруте нет.
Возвращает `id`, `login`, `email`, `age`, `about`, `role`, `createdAt`, `updatedAt`.
`passwordHash` и `deletedAt` наружу не отдаются.

### 7.5 `GET /users`

Query: `page` (≥1, по умолчанию 1), `limit` (1–100, по умолчанию 20),
`login` (подстрока, поиск `ILIKE '%...%'`, регистронезависимый).
Мягко удалённые не возвращаются.

Ответ:

```json
{
  "items": [ { "id": "...", "login": "...", "email": "...", "age": 25, "about": "...", "role": "user", "createdAt": "..." } ],
  "meta": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 }
}
```

### 7.6 `PATCH /profile/my`

Изменяемые поля: `email`, `age`, `about`, `password` — все опциональные,
пустое тело → 400. `login` не изменяется: это идентификатор входа.

При смене пароля отзываются **все** refresh-токены пользователя и ставится
все его сессии в Redis — после смены пароля все старые сессии мертвы,
включая текущую.

### 7.7 `PATCH /users/:id` (admin)

Поля `/profile/my` плюс `role` (`'user' | 'admin'`). Несуществующий или мягко
удалённый `id` → 404.

Админ может сменить чужой пароль — это следует из набора полей и оставлено
намеренно: без восстановления пароля (см. §13) это единственный способ помочь
пользователю, потерявшему доступ.

Изменение `role` или `password` чужому пользователю отзывает все его
refresh-токены и гасит все его сессии: иначе старый access-токен нёс бы
прежнюю роль до конца своего срока (см. §8).

Админ не может понизить собственную роль до `user` → 409. Это та же защита от
самоблокировки, что и запрет самоудаления в §7.8: иначе единственный администратор
одним запросом лишил бы систему админских прав.

### 7.8 `DELETE /profile/my` и `DELETE /users/:id`

Мягкое удаление: `deleted_at = now()`. Одновременно отзываются все refresh-токены
пользователя и гасятся все его сессии, так что его access-токены
перестают работать немедленно. Повторное удаление уже удалённого → 404.

Админ не может удалить сам себя через `/users/:id` → 409, чтобы не остаться
без администратора по ошибке. Для своего удаления есть `/profile/my`.

## 8. Роли

`RolesGuard` читает `role` из payload access-токена и сверяет с `@Roles('admin')`.
Роль зашита в токен, поэтому расхождение с БД возможно — закрывается механизмом
отзыва сессий из §4.7: при смене роли все его сессии гасятся, и он вынужден
войти заново, получив токен с актуальной ролью.

Админ создаётся командой `npm run db:seed` из переменных `ADMIN_*`. Скрипт идемпотентен:
если пользователь с таким логином есть, он обновляется, а не дублируется.

## 9. Обработка ошибок

Глобальный `AllExceptionsFilter`. Единый формат ответа:

```json
{ "statusCode": 409, "error": "Conflict", "message": "Пользователь с таким email уже существует" }
```

Для ошибок валидации `message` — массив строк.

Правила маппинга:

| Ситуация | Код |
|---|---|
| Невалидное тело/query, пустое тело PATCH | 400 |
| Нет или невалиден токен, токен отозван, неверные учётные данные | 401 |
| Роли не хватает | 403 |
| Пользователь не найден или мягко удалён | 404 |
| PostgreSQL `23505`; админ удаляет или понижает сам себя через `/users/:id` | 409 |
| Всё остальное | 500 |

Ошибка `23505` разбирается по имени индекса (`users_login_unique` / `users_email_unique`),
чтобы сообщение указывало на конкретное поле. Детали непредвиденных ошибок пишутся в лог,
наружу уходит только обобщённое сообщение — чтобы не утекали внутренности.

## 10. Инфраструктура

`docker-compose.yml`:

| Сервис | Порт | Назначение |
|---|---|---|
| `postgres` | 5432 | рабочая БД |
| `postgres-test` | 5433 | БД для e2e, чтобы тесты не затирали рабочие данные |
| `redis` | 6379 | отзыв токенов; тесты используют `REDIS_DB=1` |

Приложение в compose не входит — запускается локально.
У postgres-сервисов `healthcheck` через `pg_isready`, том для данных только у рабочей БД.

npm-скрипты:

```
start:dev         запуск в watch-режиме
migrate:latest    применить все миграции к рабочей БД
migrate:down      откатить последнюю
migrate:create    создать файл миграции
migrate:test      применить все миграции к тестовой БД (NODE_ENV=test)
db:seed           создать админа
test              unit-тесты
test:e2e          e2e-тесты
lint, format, build
```

`migrate.ts` выбирает подключение через тот же config-слой, поэтому `migrate:test` —
это `NODE_ENV=test` + тот же скрипт, без дублирования кода.

## 11. Тестирование

**Unit** (репозитории и Redis замоканы):

- `AuthService`: регистрация, вход с верным и неверным паролем, ротация refresh,
  обнаружение переиспользования (отзыв сессии), logout.
- `TokenService`: разные секреты — refresh-токен не проходит проверку как access;
  `sid` сохраняется при ротации.
- `UsersService`: пагинация (расчёт `offset` и `totalPages`), фильтр по логину,
  soft-delete, запрет админу удалить себя через `/users/:id`.
- `RolesGuard`: обычный пользователь не проходит на `@Roles('admin')`.
- `AllExceptionsFilter`: `23505` → 409 с нужным полем, формат ответа.

**E2E** (supertest против `postgres-test`, `globalSetup` применяет миграции,
`afterEach` делает `TRUNCATE users, refresh_tokens CASCADE` и чистит тестовую БД Redis):

- полный цикл: регистрация → `/profile/my` → refresh → `/profile/my` с новым токеном →
  logout → refresh старым токеном даёт 401;
- повторная регистрация с тем же email → 409;
- `/profile/my` без токена → 401;
- `/profile/my` с протухшим токеном → 401. Протухший токен не ждём, а подписываем
  вручную тем же секретом с `expiresIn: '-1s'` — тест остаётся быстрым и
  детерминированным;
- refresh-токен, отправленный как access → 401 (разные секреты);
- после refresh старый refresh-токен → 401 (ротация);
- повторный старый refresh-токен → вся сессия отозвана (переиспользование);
- `/users` с пагинацией и фильтром по логину;
- `PATCH /users/:id` обычным пользователем → 403, админом → 200;
- `DELETE /users/:id` админом на самого себя → 409; `PATCH /users/:id` с
  `role: 'user'` админом на самого себя → 409;
- админ меняет роль пользователю → старый access-токен пользователя сразу даёт 401;
- после soft-delete пользователь пропадает из `/users` и его логин можно занять заново.

## 12. Swagger

Доступен на `/docs`. Настроен `addBearerAuth`, чтобы ручки можно было дёргать прямо
из UI. CLI-плагин `@nestjs/swagger` генерирует схемы из DTO; для ответов описываются
отдельные response-DTO. Для каждой ручки перечислены коды ошибок.

## 13. Сознательно не делается

- Подтверждение email, восстановление пароля.
- Отдельный флаг бана: его роль выполняет мягкое удаление.
- Rate limiting.
- Привязка refresh-токена к устройству или IP, список активных сессий.
- Восстановление мягко удалённого пользователя.
- Testcontainers — в задании помечено как необязательное; используется отдельная БД в compose.
