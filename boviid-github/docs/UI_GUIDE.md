# Для того, кто делает интерфейс

Вся логика уже работает. Менять можно всё внутри `src/app/**/page.tsx` и `src/components/`. Папки `src/lib/` и `src/db/` не трогать.

| Экран | Файл | Откуда данные |
|---|---|---|
| Вход + демо-кнопки | `src/app/login/page.tsx` | — |
| Главная: стадо, потери, задачи | `src/app/page.tsx` | `herdSummary()`, `insights()`, `tasks()` |
| Список стада | `src/app/herd/page.tsx` | `listAnimals()` |
| Паспорт коровы | `src/app/animal/[id]/page.tsx` | `passport()` — всё в одном объекте |
| Печать с QR | `src/app/animal/[id]/print/page.tsx` | `verifyPassport()` |
| Публичная проверка по QR | `src/app/verify/[inzh]/page.tsx` | `verifyPassport()` |
| Задачи | `src/app/tasks/page.tsx` | `tasks()` |
| Качество данных | `src/app/issues/page.tsx` | `listIssues()` |
| Импорт | `src/app/import/` | `POST /api/import` |

Цвета и общие стили — `src/app/globals.css` (переменная `--brand`). Кнопки `.btn`, карточки `.card`, таблицы `.tbl`.

Идеи, что улучшить в первую очередь:
1. Паспорт: история очень длинная — сделать фильтр по типам (отёлы / лечение / вакцинации / перемещения) и сворачивание.
2. Главная: блок «Что ферма теряла» — сделать главным героем, крупнее.
3. Мобильная версия паспорта и формы (оператор в коровнике с телефона).
4. Логотип и фон входа — промпты для Gemini в чате.

Проверить, что ничего не сломалось: `npm run build`.
