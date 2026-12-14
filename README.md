# Кадровая программа: анкета сотрудника

Веб-приложение для регистрации, поиска, просмотра и изменения анкет сотрудников.
Тестовое задание.

> Проект в разработке. README будет дополнен архитектурой, описанием API,
> таблицей соответствия требованиям и инструкциями по тестам.

## Стек

| Слой           | Технологии                                                      |
| -------------- | --------------------------------------------------------------- |
| API            | NestJS 12 (Express), TypeScript                                 |
| База данных    | PostgreSQL 18                                                   |
| Кэш            | Redis 8                                                         |
| Интерфейс      | React 19, Vite                                                  |
| Общий контракт | пакет `@employee-registry/shared` (Zod-схемы, правила контроля) |
| Инфраструктура | Docker Compose, nginx, GitHub Actions                           |

## Быстрый запуск

Нужен только Docker.

```bash
cp .env.example .env
docker compose up --build
```

Приложение: <http://localhost:8080>

Наружу открыт только nginx. PostgreSQL, Redis и API работают во внутренней сети Docker
без выхода в интернет.

## Разработка

Нужны Node.js 22 и pnpm 11.

```bash
pnpm install
pnpm infra:up        # PostgreSQL и Redis на localhost
pnpm dev             # API на :3000, интерфейс на :5173
```

Проверки (то же, что в CI):

```bash
pnpm check           # форматирование, линтер, типы, тесты, сборка
pnpm --filter @employee-registry/api test:e2e
```

## Структура

```
apps/
  api/        REST API (NestJS)
  web/        интерфейс (React) + конфигурация nginx
packages/
  shared/     общий контракт API и интерфейса
```
