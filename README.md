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
  - `reviews:<projectId>` — отзывы к проекту;
  - `tg:chats`, `tg:msgs:<chatId>` — чаты MineGram и их сообщения;
  - `tg:comments:<chatId>:<msgId>` — комментарии к сообщению канала;
  - `vk:posts`, `vk:comments:<postId>` — посты ленты и комментарии к ним;
  - `users` — пользователи, вошедшие через Telegram (ник, @username, id);
  - `avatar:<tgId>` — аватар пользователя (data-URL), `session:<token>` — сессии сайта (30 дней).

## API воркера

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/api/projects` | список проектов |
| POST | `/api/projects` | создать проект (`title, author, type, category, mcVersion, version, description, icon, fileKey / downloadUrl, screenshots[]`) |
| POST | `/api/upload` | загрузить файл (multipart, поле `file`) → `{key, url, name, size}` |
| GET | `/api/file/:key` | скачать/показать файл |
| GET | `/api/reviews?project=<id>` | отзывы проекта |
| POST | `/api/reviews` | добавить отзыв (`project, author, rating 1..5, text`) |
| GET | `/api/tg/chats` | чаты/группы/каналы MineGram |
| GET | `/api/tg/messages?chat=<id>` | сообщения чата |
| POST | `/api/tg/messages` | отправить сообщение (`chat, author, text`) |
| GET | `/api/tg/comments?chat=<id>&msg=<id>` | комментарии к сообщению канала |
| POST | `/api/tg/comments` | добавить комментарий (`chat, msg, author, text`) |
| GET | `/api/vk/posts` | посты ленты |
| POST | `/api/vk/posts` | создать пост (`author, text, image`) |
| POST | `/api/vk/like` | лайк поста (`id`) |
| GET | `/api/vk/comments?post=<id>` | комментарии к посту ленты |
| GET | `/api/users` | пользователи, вошедшие через Telegram (`id, nick, username, hasAvatar`) |
| GET | `/api/avatar?id=<tgId>` | аватар пользователя (картинка из Telegram) |
| POST | `/api/vk/comments` | добавить комментарий (`post, author, text`) |

Ограничения: файл ≤ 25 МБ (лимит значения KV), скриншоты ≤ 6 шт.

## Страницы

- `index.html` — каталог: фильтры по типу/теме, поиск, карточки.
- `submit.html` — публикация проекта: выбор файла (`.jar`, `.zip`, `.mcworld`, `.mcpack`, `.mcaddon`, `.mrpack`, `.litematic`, `.schematic` и др.) + скриншоты.
- `messenger.html` — мессенджер: **MineGram** (чаты, группы, каналы, сообщения, комментарии к сообщениям каналов) со вкладкой **Лента** в ряду фильтров (посты, фотографии с подписями, лайки, комментарии). Вёрстка подстроена под экран: на телефоне приложение занимает ровно остаток высоты, элементы не вылезают за экран. Глубокие ссылки: `messenger.html?chat=survival`, `messenger.html?vk=feed` (или `?vk=photos`).
- **Вход через Telegram** (кнопка «👤 Войти» в шапке): номер телефона → код из Telegram → пароль 2FA (если включён) → профиль на сайте: ник, @username, аватар. Ник и ава подставляются в MineGram (сообщения, комментарии, посты) и в форму публикации проекта.
- Окно проекта: **сверху скриншоты → описание → тема → «Скачать» → отзывы**.
- **Меню** (кнопка «☰ Меню» в шапке): все вкладки — разделы, типы проектов и темы. Шапка с меню плавно скрывается при скролле вниз и возвращается при скролле вверх.

## Вход через Telegram (сервер `mc-auth`)

Вход устроен как в клиенте Telegram: сайт просит номер, Telegram присылает код (в чат «Telegram» или SMS),
при включённой 2FA — облачный пароль. Всё это делает отдельный Node-сервис **`mc-auth`** (MTProto через GramJS),
он живёт рядом с проектом (`../mc-auth/server.js`) и доступен по HTTPS через хост `work-1-…` (порт 12000).

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/login/start` | `{phone}` → отправить код → `{sid, step:"code"}` |
| POST | `/login/code` | `{sid, code}` → `{step:"done", token, user}` или `{step:"password"}` |
| POST | `/login/password` | `{sid, password}` → `{step:"done", token, user}` |
| GET | `/me?token=` | профиль по токену (`id, nick, username, avatar`) |
| POST | `/logout` | `{token}` — выйти |

- После входа сессия Telegram **сразу закрывается** (`auth.logOut`): сервис не хранит доступ к аккаунту,
  только профиль (ник, @username, аватар) в Cloudflare KV.
- Пароль 2FA нигде не сохраняется — используется один раз для проверки SRP.
- Запуск: `cd ../mc-auth && ./start.sh` (перезапускает при падении) или `npm start`.
- Настройки в `../mc-auth/config.json` (не в git): порт, `apiId`/`apiHash`, токен и неймспейс Cloudflare KV.
- Адрес сервиса на фронте: `js/auth.js` (можно переопределить через `localStorage.mc_auth_api`).

## Локальный запуск

```bash
python3 -m http.server 8000
# открыть http://localhost:8000
```

> Проект не аффилирован с Mojang / Microsoft. Minecraft — торговая марка Mojang AB.