# 🧱 MC Mods & Maps

Открытый каталог модов, карт и аддонов Minecraft. Выживание, креатив, оружие (мечи и огнестрельное), техника, магия, приключения, мини-игры и другое.

Сайт: **https://karishka-sr.github.io/minecraft-mods/**

## Возможности (версия 1)

- Каталог проектов: моды, карты, датапаки, текстур-паки, шейдеры.
- Фильтры по типу и теме, поиск по названию / автору / версии.
- Просмотр проекта в карточке (описание, версия Minecraft, автор).
- Публикация своих проектов через страницу **«Загрузить проект»**: заявка приходит на GitHub, GitHub Actions автоматически добавляет её в каталог, и проект появляется на сайте.

## Структура

```
index.html            — каталог (главная страница)
submit.html           — форма добавления проекта
css/style.css         — стили
js/app.js             — логика каталога (фильтры, поиск, карточки, модалка)
js/submit.js          — логика формы
projects.json         — данные каталога (база проектов)
.github/workflows/    — автообработка заявок (issues → projects.json)
```

## Локальный запуск

```bash
python3 -m http.server 8000
# открыть http://localhost:8000
```

## Как добавить проект вручную (без сайта)

Добавь запись в `projects.json` в формате:

```json
{
  "id": "my-project",
  "title": "Название",
  "author": "Ник",
  "type": "mod",
  "category": "survival",
  "mcVersion": "1.20.1",
  "version": "1.0",
  "downloadUrl": "https://.../file.zip",
  "description": "Описание проекта",
  "icon": "⚔️",
  "sample": false
}
```

Поля:

- `type`: `mod` | `map` | `datapack` | `texturepack` | `shader` | `other`
- `category`: `survival` | `creative` | `weapons` | `tech` | `magic` | `adventure` | `minigames` | `other`
- `downloadUrl`: прямая или облачная ссылка на файл (Google Drive, MediaFire, Dropbox, GitHub Release и т.п.)
- `sample: true` — демо-запись (помечается бейджем «пример»).

Затем `git add projects.json && git commit && git push` — сайт на GitHub Pages обновится автоматически.

## Формат заявки (issue)

Бот-автодобавление парсит из тела issue блок:

````
```json
{ ... }
```
````

Если поле `id` в блоке есть — оно будет использовано (при совпадении дубль отклоняется).

> Проект не аффилирован с Mojang / Microsoft. Minecraft — торговая марка Mojang AB.