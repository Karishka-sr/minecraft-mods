# 🧱 MC Mods & Maps

Открытый каталог модов, карт и аддонов Minecraft. Выживание, креатив, оружие (мечи и огнестрельное), техника, магия, приключения, мини-игры и другое.

Сайт: **https://karishka-sr.github.io/minecraft-mods/**

## Архитектура

- **Сайт** — статика на GitHub Pages (этот репозиторий).
- **Бэкенд** — Cloudflare Worker `mcmods-api`: https://mcmods-api.cesstudio.workers.dev
  (код: [`worker/index.js`](worker/index.js)).
- **Хранилище** — Cloudflare KV namespace `mc_mods` (id `231cbed8f3b44f1ea4f379003a2d3938`):
  - `projects` — JSON-массив проектов каталога;
  - `file:<key>` + `meta:<key>` — загруженные файлы и их метаданные;
  - `reviews:<projectId>` — отзывы к проекту.

## API воркера

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/api/projects` | список проектов |
| POST | `/api/projects` | создать проект (`title, author, type, category, mcVersion, version, description, icon, fileKey / downloadUrl, screenshots[]`) |
| POST | `/api/upload` | загрузить файл (multipart, поле `file`) → `{key, url, name, size}` |
| GET | `/api/file/:key` | скачать/показать файл |
| GET | `/api/reviews?project=<id>` | отзывы проекта |
| POST | `/api/reviews` | добавить отзыв (`project, author, rating 1..5, text`) |

Ограничения: файл ≤ 25 МБ (лимит значения KV), скриншоты ≤ 6 шт.

## Страницы

- `index.html` — каталог: фильтры по типу/теме, поиск, карточки.
- `submit.html` — публикация проекта: выбор файла (`.jar`, `.zip`, `.mcworld`, `.mcpack`, `.mcaddon`, `.mrpack`, `.litematic`, `.schematic` и др.) + скриншоты.
- Окно проекта: **сверху скриншоты → описание → тема → «Скачать» → отзывы**.

## Реклама

Реклама настраивается в [`ads.json`](ads.json), слоты: `top` (над каталогом), `bottom` (под каталогом),
`modal` (в окне проекта, внизу), `submit` (на странице загрузки).

Поддерживаются провайдеры (`"provider"`):

- `"adsense"` — Google AdSense: укажи `adsenseClient` (`ca-pub-...`) и `adsenseSlot` для каждого слота.
  Не забудь раскомментировать строку в [`ads.txt`](ads.txt).
- `"yandex"` — Яндекс РСЯ: укажи `yandexBlockId` (например `R-A-1234567-1`) для каждого слота.
- `"custom"` — любой готовый код рекламной сети (Adsterra, A-ADS, Bitmedia и т.п.): вставь HTML/iframe в `customHtml` слота.

Пока провайдер `"none"` (или слоты пустые) — рекламные блоки не показываются.

## Локальный запуск

```bash
python3 -m http.server 8000
# открыть http://localhost:8000
```

> Проект не аффилирован с Mojang / Microsoft. Minecraft — торговая марка Mojang AB.