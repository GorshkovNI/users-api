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
| Кэш | Redis 7 (denylist отозванных access-токенов) |
| Валидация env | zod |
| Валидация DTO | `class-validator` + `class-transformer` |
| Хэш паролей | `argon2` |
| Документация | `@nestjs/swagger` + CLI-плагин |
| Тесты | Jest + supertest |
| Язык | TypeScript, `strict: true`, `any` запрещён правилом линтера |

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
jti        uuid        not null unique
token_hash char(64)    not null          -- sha256(token), hex
expires_at timestamptz not null
revoked_at timestamptz null
created_at timestamptz not null default now()
```

Индекс: `CREATE INDEX refresh_tokens_active ON refresh_tokens (user_id) WHERE revoked_at IS NULL;`

Сам refresh-токен в открытом виде не хранится — только `sha256` от него. Утечка дампа
БД не даёт возможности обновлять токены.

## 4. Токены

### 4.1 Параметры

| Токен | Секрет | TTL (dev) | TTL (prod, в комментарии `.env.example`) | Payload |
|---|---|---|---|---|
| access | `JWT_ACCESS_SECRET` | `1m` | `15m` | `{ sub, login, role, jti }` |
| refresh | `JWT_REFRESH_SECRET` | `3m` | `30d` | `{ sub, jti }` |

Секреты **разные** — refresh нельзя подсунуть вместо access и наоборот: подпись не сойдётся.
Короткие TTL выбраны намеренно, чтобы истечение access было видно на ревью сразу.
Сроки задаются в конфиге через переменные окружения.

### 4.2 Что такое `jti`

`jti` (JWT ID, RFC 7519 §4.1.7) — uuid конкретного выпущенного экземпляра токена.
Используется в двух местах:

- **refresh**: по `jti` за один индексный поиск находится строка в `refresh_tokens`;
- **отзыв access**: `jti` кладётся в Redis denylist (см. 4.5).

### 4.3 Ротация refresh-токена

`POST /auth/refresh`:

1. Проверить подпись refresh-секретом. Невалидна или истекла → 401.
2. Найти строку по `jti`. Не найдена → 401.
3. Сверить `sha256(token)` с `token_hash`. Не сошлось → 401.
4. **В одной транзакции**: проставить `revoked_at = now()` старой строке, вставить новую.
5. Вернуть новую пару токенов.

Старый refresh-токен после этого не работает — это и есть ротация.

### 4.4 Обнаружение переиспользования

Если на шаге 2 строка найдена, но у неё уже `revoked_at IS NOT NULL` — предъявлен
токен, который уже был обменян. Это признак кражи: легитимный клиент такой токен
выбросил. Реакция: отозвать **все** активные refresh-токены пользователя и вернуть 401.
Злоумышленник и жертва оба разлогиниваются, цепочка обрывается.

### 4.5 Отзыв access-токена и denylist

Access-токен не хранится на сервере — это основа stateless-подхода JWT: guard проверяет
подпись и срок, не ходя в БД. Цена этого — отозвать выпущенный токен нельзя, он валиден
до своего `exp`. Поэтому TTL короткий.

Для мгновенного отзыва (logout, бан, понижение роли) `jti` кладётся в Redis:

```
SET denylist:<jti> 1 EX <секунд до exp>
```

`JwtAccessGuard` на каждом запросе проверяет `EXISTS denylist:<jti>` и отдаёт 401, если
ключ есть. Записи живут не дольше оставшегося срока токена, так что denylist не растёт.

### 4.6 Logout

`POST /auth/logout`: отозвать refresh-токен текущей сессии (`revoked_at = now()`) и
положить `jti` access-токена в denylist. После выхода обновить токены нельзя.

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
│   ├── migrate.ts             # CLI-раннер Migrator (up/down/latest)
│   └── seed.ts                # создание админа из env
└── modules/
    ├── auth/
    │   ├── auth.module.ts
    │   ├── auth.controller.ts
    │   ├── auth.service.ts
    │   ├── token.service.ts           # выпуск/проверка JWT
    │   ├── denylist.service.ts        # Redis
    │   ├── refresh-token.repository.ts
    │   ├── guards/jwt-access.guard.ts, jwt-refresh.guard.ts, roles.guard.ts
    │   ├── strategies/jwt-access.strategy.ts, jwt-refresh.strategy.ts
    │   └── dto/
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
- **Конфиг** — единственное место, где читается `process.env`. Сервисы получают
  конфиг через DI (`ConfigType<typeof jwtConfig>`).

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
REDIS_HOST, REDIS_PORT
ADMIN_LOGIN, ADMIN_EMAIL, ADMIN_PASSWORD
```

`.env.example` содержит все переменные без реальных секретов.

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

### 7.1 `POST /auth/register`

Тело: `login` (3–50), `email`, `password` (мин. 8), `age` (14–120), `about` (до 1000).
Ответ: `{ access_token, refresh_token }`.

### 7.2 `POST /auth/login`

Тело: `login`, `password`. Ответ: `{ access_token, refresh_token }`.
Неверный логин и неверный пароль дают одинаковый 401 — чтобы нельзя было перебором
узнать, какие логины существуют.

### 7.3 `GET /profile/my`

Возвращает все поля своего пользователя, кроме `password_hash`. Идентификатор берётся
из токена, параметра `:id` в маршруте нет.

### 7.4 `GET /users`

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

### 7.5 `PATCH /profile/my` и `PATCH /users/:id`

Изменяемые поля: `email`, `age`, `about`, `password`. Все опциональные, пустое тело → 400.
`login` не изменяется — это идентификатор входа.
При смене пароля все активные refresh-токены пользователя отзываются.
`PATCH /users/:id` доступен только админу; несуществующий или удалённый `id` → 404.

### 7.6 `DELETE /profile/my` и `DELETE /users/:id`

Мягкое удаление: `deleted_at = now()`. Одновременно отзываются все refresh-токены
пользователя, а `jti` текущего access-токена (для `/profile/my`) попадает в denylist.
Повторное удаление уже удалённого → 404.

## 8. Роли

`RolesGuard` читает `role` из payload access-токена и сверяет с `@Roles('admin')`.
Поскольку роль зашита в токен, после понижения админа его старый access-токен остаётся
админским до истечения — ровно тот же компромисс, что и с баном. Поэтому на админских
ручках сервис дополнительно сверяет актуальную роль из БД, а при изменении роли `jti`
попадает в denylist.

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
| Невалидное тело/query | 400 |
| Нет или невалиден токен, токен в denylist, неверные учётные данные | 401 |
| Роли не хватает | 403 |
| Пользователь не найден или мягко удалён | 404 |
| PostgreSQL `23505` (нарушение уникальности) | 409 |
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
| `redis` | 6379 | denylist |

Приложение в compose не входит — запускается локально.
У postgres-сервисов `healthcheck` через `pg_isready`, том для данных только у рабочей БД.

npm-скрипты:

```
start:dev       запуск в watch-режиме
migrate:latest  применить все миграции
migrate:down    откатить последнюю
migrate:create  создать файл миграции
db:seed         создать админа
test            unit-тесты
test:e2e        e2e-тесты
lint, format, build
```

## 11. Тестирование

**Unit** (сервисы, репозитории замоканы):

- `AuthService`: регистрация, вход с верным и неверным паролем, ротация refresh,
  обнаружение переиспользования, logout.
- `TokenService`: разные секреты — refresh-токен не проходит проверку как access.
- `UsersService`: пагинация, поиск, запрет редактировать чужого, soft-delete.
- `AllExceptionsFilter`: `23505` → 409, формат ответа.

**E2E** (supertest против `postgres-test`, миграции применяются перед прогоном,
таблицы чистятся между тестами):

- полный цикл: регистрация → `/profile/my` → refresh → `/profile/my` с новым токеном →
  logout → refresh старым токеном даёт 401;
- повторная регистрация с тем же email → 409;
- `/profile/my` без токена → 401, с протухшим → 401;
- после refresh старый refresh-токен → 401 (ротация);
- `/users` с пагинацией и фильтром по логину;
- `/users/:id` обычным пользователем → 403, админом → 200;
- после soft-delete пользователь пропадает из `/users` и его логин можно занять заново.

## 12. Swagger

Доступен на `/docs`. Настроен `addBearerAuth`, чтобы ручки можно было дёргать прямо
из UI. CLI-плагин `@nestjs/swagger` генерирует схемы из DTO; для ответов описываются
отдельные response-DTO. Для каждой ручки перечислены коды ошибок.

## 13. Сознательно не делается

- Подтверждение email, восстановление пароля.
- Rate limiting.
- Привязка refresh-токена к устройству или IP.
- Восстановление мягко удалённого пользователя.
- Testcontainers — в задании помечено как необязательное; используется отдельная БД в compose.
