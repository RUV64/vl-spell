# Заявка в Obsidian Community Plugins

Статус: **подготовлено к отправке через developer dashboard**.

## Что проверено

С мая 2026 Obsidian принимает плагины через портал [community.obsidian.md](https://community.obsidian.md),
а не через PR в `obsidianmd/obsidian-releases`. Каждая версия проходит автоматическую
проверку на соответствие [Developer policies](https://docs.obsidian.md/Developer+policies) и
[требованиям к плагинам](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins).

## Чек-лист перед отправкой

- [x] Публичный GitHub-репозиторий с исходниками: `RUV64/vl-spell`.
- [x] В корне репозитория (на `HEAD` ветки `main`): `README.md`, `LICENSE`, `manifest.json`, `versions.json`.
- [x] `id` — `vl-spell` (без `obsidian`, не заканчивается на `plugin`); `name` — `VL Spell`.
- [x] `description` — 79 символов, заканчивается точкой, без слова «Obsidian» и без эмодзи.
- [x] `version` в `manifest.json` совпадает с тегом и релизом GitHub (текущая —
      `2.13.0`); `versions.json` сопоставляет каждую версию с `minAppVersion` `1.13.0`.
      Каждая версия публикуется автоматически по тегу (`release.yml`).
- [x] В GitHub Release приложены `main.js`, `manifest.json`, `styles.css` (+ `morph.zip`).
- [x] `pnpm run lint`, `pnpm run lint:obsidian`, `pnpm test`, `pnpm run build`,
      `pnpm run submission:check` проходят; CI зелёный.
- [x] Словарь Hunspell (`assets/*.gz`) и локали (`locales/*.json`) вшиты в `main.js`;
      пользовательские данные хранятся в `data.json` рядом с плагином.
- [ ] Аккаунт Obsidian и подключённый GitHub-аккаунт на community.obsidian.md.
- [ ] Карточка плагина (категории, описание) заполнена и отправлена на проверку.

## Карточка плагина (готовый текст)

- **Название:** VL Spell
- **Описание:** из `manifest.json` —
  «Офлайн-проверка орфографии и грамматики русского языка (Hunspell + морфология).»
- **Категории:** Spelling (проверка орфографии) / «Writing» — выбрать ближайшие в dashboard.
- **Модель оплаты:** Free.
- **Репозиторий:** `RUV64/vl-spell`.
- **Платформы:** desktop и mobile (`isDesktopOnly: false`).
- **Ключевые слова для описания** (если понадобится краткое резюме):
  русский язык, орфография, грамматика, офлайн, без аккаунта, Hunspell, OpenCorpora.

## Порядок отправки

1. Войти на [community.obsidian.md](https://community.obsidian.md) под аккаунтом Obsidian.
2. В профиле подключить GitHub (OAuth) — это проверка владения репозиторием.
3. Developer dashboard → **Add plugin or theme** → выбрать репозиторий `RUV64/vl-spell`.
4. Заполнить карточку: название (`VL Spell`), описание, категории, модель оплаты (**Free**).
5. Нажать **Submit**. Автопроверка запускается сразу, результаты обычно приходят
   в течение нескольких минут; после одобрения плагин появляется в поиске и приложении
   в течение 24 часов.

## Если автопроверка нашла ошибки

1. Внести правки, поднять `version` в `manifest.json` и `versions.json`.
2. Опубликовать новый GitHub Release по числовому тегу `<version>` (без `v`)
   с `main.js`, `manifest.json`, `styles.css` и `morph.zip`.
3. Повторить проверку в dashboard. Версию без изменений повторно не отправляют.

## Что читает каталог

- `manifest.json` на `HEAD` ветки по умолчанию (`main`).
- `main.js`, `manifest.json`, `styles.css` из GitHub Release, тег которого совпадает
  с `version` в манифесте.

`morph.zip` — **функциональный ассет**: кнопка «Скачать и установить» в настройках
загружает морфологию из релиза по тегу версии. Каталог может отметить его отдельной
рекомендацией о лишних файлах, но без него грамматические проверки недоступны при
установке из каталога; базовая орфография (Hunspell) работает и без морфологии.

## Локальная проверка

```bash
pnpm run lint             # oxlint
pnpm run lint:obsidian    # правила сканера каталога
pnpm test                 # модульные тесты ядра
pnpm run build            # релизная сборка (+ zip)
pnpm run submission:check # готовность к заявке
```

`submission:check` (`scripts/validate-submission.mjs`) проверяет обязательные файлы,
поля манифеста, согласованность `versions.json`, вшиваемые ассеты и артефакты
текущей версии в `release/`. Он же запускается в CI и release-workflow.

## Полезные ссылки

- [Submit your plugin](https://docs.obsidian.md/Plugins/Releasing/Submit+your+plugin)
- [Set up and claim](https://docs.obsidian.md/community-directory/set-up-and-claim)
- [Submission requirements for plugins](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins)
- [Developer policies](https://docs.obsidian.md/Developer+policies)

После публикации новые версии выходят через GitHub Releases: каталог проверяет каждую
версию автоматически, повторно подавать заявку не нужно.
