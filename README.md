# VL Spell (vl-spell)

Плагин Obsidian: **офлайн‑проверка орфографии и грамматики русского языка**.
Орфография — движок **Hunspell** (словарь `ru_RU`), грамматика — на **морфологии**
(порт pymorphy2 на TypeScript). Без сети, без модели, без API‑ключей.

## Возможности

- **Hunspell** — русская морфология и составные слова (аффиксы `.aff/.dic`).
- **Live‑проверка** — орфография (`error`) и грамматика (`warning`) волнистой
  линией прямо в редакторе; исправления — в **контекстном меню** (ПКМ), в том
  числе грамматические замены под «Проверить грамматику».
- **Раскладка клавиатуры** — слова, набранные не в той раскладке
  (`ghbdtn` → «привет», `rf;ljt` → «каждое»), подчёркиваются и исправляются.
- **Частотное ранжирование подсказок** — частотное слово (`город`) обгоняет
  редкое (`грот`, `ворот`); встроенный список топ‑20 000 форм.
- **Подсказки в нужной форме** — исправления приводятся к грамматике исходного
  слова (`reshapeSuggestions` + `inflect`), валидация дополнена словарём OpenCorpora.
- **Грамматические проверки**:
  - согласование прилагательного с существительным (род/число/падеж);
  - согласование числительного с существительным (1 / 2–4 / 5+; цифрами и словами);
  - согласование сказуемого (прош. время) с подлежащим;
  - пропущенная запятая перед союзами и «который».
  Тумблеры отдельных правил и **словарь исключений** — в настройках.
- **Контекстное меню**, команда «Проверить грамматику» (пошаговое окно
  «Исправить/Пропустить/В исключения»), обработчики для тулбара `vl-tools`.
- **Словари** в `data/`: `ru_RU.aff`/`ru_RU.dic`, `user_dictionary.json`,
  `ignored_words.json`, `auto_replacements.json`.
- **Команды**: проверить заметку, проверить заметку и вложенные (автофиксы +
  отчёт), добавить слово в словарь.

## Требования

- Obsidian **1.13.0** или новее.

## Установка

```
release/vl-spell-v.<версия>/vl-spell/   # main.js, manifest.json, styles.css, data/
release/vl-spell-v.<версия>.zip          # то же содержимое (внутри — папка vl-spell)
```

Скопируйте содержимое `release/vl-spell-v.<версия>/vl-spell/` в
`<vault>/.obsidian/plugins/vl-spell/` и включите плагин в разделе
**Настройки → Сторонние плагины**. Скрипт `pnpm run deploy` делает это
автоматически (vault по умолчанию — `~/Документы/vline`; путь можно передать
через `OBSIDIAN_VAULT`).

## Данные

- **Словарь Hunspell** (`data/ru_RU.aff` + `data/ru_RU.dic`, ~3.5 МБ) —
  `pnpm run fetch:dictionary` (из открытого репозитория LibreOffice/dictionaries).
- **Морфология** (`data/morph`, ~8.6 МБ: DAWG‑словарь OpenCorpora + парадигмы) —
  `pnpm run morph:fetch` (из пакета `mawo-pymorphy3`). Данные в git не хранятся;
  в релиз плагина **не входят** (отдельный ассет). Проверка/эталон — `pnpm run morph:build`.
- **Частотный список** (`assets/ru_freq.txt.gz`, ~89 КиБ: топ‑20 000 кириллических
  форм) — `pnpm run freq:fetch` (`hermitdave/FrequencyWords`, **CC BY-SA 4.0**,
  субтитры OpenSubtitles). Версионируется в git, вшивается в `main.js`.

## Разработка

```bash
pnpm install                 # установить зависимости
pnpm run fetch:dictionary    # скачать словарь ru_RU (aff/dic)
pnpm run morph:fetch         # скачать морфологические данные (data/morph)
pnpm run dev                 # dev-сборка в release/vl-spell-v.<версия>/vl-spell/
pnpm run build               # релизная сборка (+ zip)
pnpm run typecheck           # проверка типов
pnpm test                    # модульные тесты ядра (без Obsidian)
pnpm run coverage            # покрытие тестами по модулям
pnpm run lint                # oxlint
pnpm run lint:obsidian       # правила каталога Obsidian (eslint-plugin-obsidianmd)
```

## Архитектура

- `src/core/` — чистое ядро (без Obsidian): `hunspell`, `spellchecker-core`,
  `tokenizer`, `latin-cyrillic`, `morphology/` (DAWG, тег, словарь, анализатор,
  склонение, грамматика).
- `src/storage/` — загрузка/сохранение словарей (Hunspell, JSON, морфология).
- `src/editor/` — линтер (CodeMirror), контекстное меню, сбор диагностик.
- `src/commands/`, `src/ui/` — команды и модальные окна.
- `src/i18n/` — локализация (`core` — чистая, `index` — с языком Obsidian).
- `src/vl-api.ts` — дескриптор обработчиков для тулбара VL Tools.

## Лицензия

MIT. Движок Hunspell — из `obsidian-hunspell-spellchecker` (MIT); словарь `ru_RU`
— LibreOffice/dictionaries; морфология — порт pymorphy2 (MIT), словари OpenCorpora
(CC BY-SA 3.0); частотный список — `hermitdave/FrequencyWords` (**CC BY-SA 4.0**,
субтитры OpenSubtitles).
