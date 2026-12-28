# База знаний: плагин Obsidian «VL Spell» (`vl-spell`)

> Документ для преемственности между сессиями. Держать в актуальном состоянии.
> Родственные: рендерер **`vl-markdown`** (`~/Документы/vlm`); универсальный
> тулбар **`vl-tools`** (`~/Документы/vl-tools`); типографика **`rutypograph-ob`**
> (`~/Документы/rutyp`).

## 1. Что это

**Офлайн‑проверка орфографии и грамматики русского языка.**
Орфография — движок **Hunspell** (словарь `ru_RU`), грамматика — на **морфологии**
(порт pymorphy2 на TypeScript). Без сети, без модели, без API‑ключей.

- **Репозиторий:** `~/Документы/vl-spell` (перенесён из монорепо
  `obsidian-plugins/ruspellob`; см. §9).
- **id / имя:** `vl-spell` / «VL Spell»
- **Версия:** `manifest.json` (**2.4.0**); minAppVersion **1.13.0**
- **Тесты:** 91 (ядро без Obsidian)

## 2. Команды

```bash
cd ~/Документы/vl-spell
pnpm install
pnpm run dev            # dev-сборка (watch) → release/vl-spell-v.<версия>/vl-spell/
pnpm run build          # tsc --noEmit + релизная сборка (+ zip; data/morph внутри)
pnpm run typecheck      # tsc --noEmit
pnpm test               # node --test (ядро)
pnpm run coverage       # покрытие по модулям
pnpm run lint           # oxlint
pnpm run lint:obsidian  # правила каталога Obsidian (eslint-plugin-obsidianmd)
pnpm run fetch:dictionary   # скачать ru_RU.aff/.dic → data/ (для сборки)
pnpm run embed              # сжать словарь → assets/*.gz (вшивается в main.js)
pnpm run morph:fetch        # скачать морфологию → data/morph (mawo-pymorphy3)
pnpm run morph:build        # валидировать морфологию, собрать sample.json (dawg-python)
pnpm run morph:pack         # упаковать data/morph → release/morph.zip (ассет GitHub)
pnpm run release:notes 2.0.0  # тело релиза из CHANGELOG
pnpm run submission:check  # готовность к заявке в Community Plugins
pnpm run deploy         # скопировать в vault (~/Документы/vline)
```

**Релиз** — версионированно (как в `rutypograph-ob`):
`release/vl-spell-v.<версия>/vl-spell/{main.js,manifest.json,styles.css,LICENSE,data/}`
и рядом `release/vl-spell-v.<версия>.zip`. Данные морфологии (`data/morph`) — **отдельный
ассет**, в релиз не входят.

## 3. Архитектура

Чистое ядро (тестируется без Obsidian):

| Модуль | Что |
|---|---|
| `core/hunspell.ts` | движок Hunspell (аффиксы, составные, подсказки) |
| `core/spellchecker-core.ts` | проверка/подсказки/автофиксы, морфоподсказки, валидация |
| `core/tokenizer.ts` | нормализация, извлечение слов |
| `core/latin-cyrillic.ts` | исправление смешения алфавитов |
| `core/constants.ts` | константы ядра (регэкспы, лимиты, Hunspell) |
| `core/morphology/constants.ts` | константы морфологии (предсказание, теги, окончания, DAWG, грамматика) |
| `core/morphology/dawg.ts` | читатель DAWG (darts) + RecordDawg/WordsDawg |
| `core/morphology/tag.ts` | тег OpenCorpora |
| `core/morphology/dictionary.ts` | парадигмы, тег/стем/нормальная форма |
| `core/morphology/analyzer.ts` | `parse/getLexeme/inflect`, предсказание |
| `core/morphology/suggest.ts` | `reshapeSuggestions` (подсказки в форме) |
| `core/morphology/user-entry.ts` | форма слова для словаря (основа+характеристики) |
| `core/morphology/grammar.ts` | `checkGrammar` (грамматические проверки) |

С Obsidian: `storage/*` (`loader`, `writer`, `parse`, `morph-loader`),
`editor/*` (`linter-controller`, `context-menu`, `lint-items`), `commands/*`,
`ui/*` (модалки, настройки), `i18n/*`, `vl-api.ts`, `main.ts`.

## 4. Что реализовано

- **Hunspell**: словарь `ru_RU`, подсказки (автозамены → латиница/кириллица →
  аффиксы/расстояние), IGNORE/REP/MAP/TRY/FLAG (UTF‑8/LONG/NUM), составные
  через дефис. Слова с **двумя** опечатками‑гласными/`ь` находятся вторым
  «дешёвым» проходом; подсказки ранжируются взвешенным расстоянием (путаница
  гласных/знаков дешевле согласных) — `weightedEditDistance` + **частотный
  список** (`embeddedFrequency`, топ‑20k, CC BY‑SA). **Раскладка клавиатуры**
  (лат↔кир) — `keyboard-layout` (тумблер `checkKeyboardLayout`).
- **Морфология (Слой A)**: порт pymorphy2 — DAWG, тег, словарь, `parse`
  (словарь + предсказание по окончанию), `getLexeme`, `inflect`. Данные
  OpenCorpora (`data/morph`).
- **Подсказки в грамматической форме** исходного слова; **валидация** дополнена
  словарём OpenCorpora.
- **Грамматика**: согласование прил.↔сущ., числ.↔сущ. (цифрами и словами),
  сказуемое↔подлежащее (прош. время), запятая перед союзами и «который».
  Тумблеры правил (`grammarRules`) и словарь исключений (`grammarIgnored`).
- **Live‑линтер**: орфография (`error`) + грамматика (`warning`) с быстрым
  фиксом (lint‑action «Исправить»). Настройка `liveGrammar`.
- **Интеграции**: команда «Проверить грамматику», контекстное меню, обработчики
  для тулбара `vl-tools` (`src/vl-api.ts`, группы «Проверка»/«Словарь»,
  локализованные `title`, `version` контракта).
- **Пользовательский словарь «основа+характеристики»**: при добавлении
  неизвестного слова морфология определяет **лемму** и **тег**; в
  `user_dictionary.json` пишется объект `{word, lemma, tag}`, а все формы слова
  восстанавливаются из леммы (`src/core/morphology/user-entry.ts`).
  Неоднозначный разбор → окно выбора формы (`src/ui/dictionary-entry-modal.ts`);
  неопределимое слово → «как есть» (строка). Легаси-записи (строки) при загрузке
  мигрируют до `{word, lemma, tag}` — только при **однозначном** окончании
  (`-ое/-ый/-ого…`, `-ешь…`); короткие (`-ы/-а/-и…`) остаются «как есть».
- **i18n** (ru/en), **декларативные настройки** (Obsidian ≥ 1.13).

## 5. Данные

- **Словарь Hunspell** (`data/ru_RU.aff` + `data/ru_RU.dic`, ~3.5 МБ) —
  `pnpm run fetch:dictionary` (LibreOffice/dictionaries). Исходные файлы —
  гит‑игнор; **вшит в `main.js` в сжатом виде** (`pnpm run embed` → `assets/*.gz`,
  gzip). Сжатые `assets/*.gz` **версионируются**. В релизе отдельных файлов
  данных нет.
- **`data/morph/`** (~8.6 МБ) — `pnpm run morph:fetch` (wheel `mawo-pymorphy3`:
  `words.dawg`, `paradigms.array`, JSON). `morph:build` проверяет данные и
  генерирует `data/morph/sample.json` (эталон для тестов). Бинарники в git не
  хранятся. В **локальной** релизной папке —
  `release/vl-spell-v.<version>/vl-spell/data/morph/`; для **GitHub** —
  отдельный ассет `morph.zip` (~4.6 МБ, `pnpm run morph:pack`).
  Устанавливается из релиза кнопкой в настройках («Скачать и установить»,
  `requestUrl` + `fflate`) либо локально через `pnpm run deploy`.
- Пользовательские данные — единый **`data.json`** в папке плагина (настройки +
  `userDictionary` «основа+характеристики»/«как есть», `ignoredWords`,
  `autoReplacements`). **Новая установка** (нет `data.json`) → словари пустые;
  **обновление** → сохраняются; при обновлении со старой версии файлы
  `data/{user_dictionary,ignored_words,auto_replacements}.json` переносятся в
  `data.json`.

Подробности морфологии — `docs/morphology.md` (в т.ч. §12 — оценка Слоя B).

## 6. Покрытие тестами (`pnpm run coverage`)

Ядро (исполняется тестами): `hunspell` 96%, `tokenizer` 98%, `analyzer` 98%,
`grammar` 95%, `dawg` 95%, `dictionary` 91%, `tag` 97%, `suggest` 92%,
`spellchecker-core` 89%, `constants` 98%, `latin-cyrillic` 98%, `lint-items` 98%,
`storage/parse` 98%, `i18n/core` 97%.

Obsidian‑слой (`commands/*`, `editor/context-menu|linter-controller`, `storage/*`,
`ui/*`, `main`, `i18n/index`, `types`, `vl-api`) — 0% (DOM/API‑зависимы).

Скрипт: `scripts/coverage.mjs` (создаёт/удаляет `covout/`; исключает esbuild‑обвязку
`0 && (module.exports…)`).

## 7. Решения

- **Словарь Hunspell вшит в `main.js`** в сжатом виде (gzip; `pnpm run embed`,
  сжатые `assets/*.gz` **версионируются**): каталог Obsidian принимает только
  `main.js`/`manifest.json`/`styles.css`, поэтому отдельные файлы данных
  (`ru_RU.aff/.dic`) не публикуются.
- **Единый `data.json`** (рядом с `main.js`) — настройки и пользовательские
  коллекции (словарь, исключения, автозамены) в одном файле плагина; создаётся
  при первом запуске.
- **Совместимость не поддерживаем**: `minAppVersion` 1.13.0 (декларативные настройки).
- **Prediction‑DAWG `mawo-pymorphy3` не используется** — нестандартный 8‑байтовый
  формат; предсказание неизвестных слов — эвристика по словарю (перенос парадигмы
  по окончанию, приоритет продуктивных частей речи и **сродство окончания и части
  речи** — `endingAffinity` в `analyzer.ts`).
- **Морфология — отдельный ассет** (не в релизе плагина).
- **Сборка/eslint/CI** — по образцу `rutypograph-ob` (`esbuild.config.mjs` с
  production‑флагом, oxlint + eslint‑obsidianmd, GitHub Actions).
- **Слой B** (контекстный теггер slovnet через onnxruntime‑web) — **отложен**:
  оценка веса ~43 МБ ассетов, +100–200 МБ RAM, +2–5 с старта.

## 8. Что осталось

- **Слой B** (контекстный теггер) — отложен «по требованию».
- Расширение грамматики (согласование в сложных случаях, пунктуация оборотов),
  правила‑исключения по контексту.
- Публикация в каталоге Obsidian: всё готово для заявки через developer dashboard
  (`community.obsidian.md`), см. `docs/community-plugins-submission.md`; релиз **2.4.0**
  опубликован на GitHub (`RUV64/vl-spell`).

## 9. История

| Дата | Что |
|---|---|
| 2026‑12‑26 | Восстановление плагина `ruSpellOB` из собранной копии (`main.js.map` → 17 модулей) в монорепо `obsidian-plugins`; каркас, i18n, декларативные настройки, дескриптор тулбара. |
| 2026‑12‑26 | Переход на движок **Hunspell** (`obsidian-hunspell-spellchecker`, MIT) + словарь `ru_RU`. |
| 2026‑12‑26 | **Морфология (Слой A)** — порт pymorphy2 на TS, данные OpenCorpora, подсказки в форме, валидация. |
| 2026‑12‑26 | **Грамматические проверки** (согласование, запятая), команда/окно, live‑linter с быстрым фиксом, тумблеры и словарь исключений; покрытие тестами поднято. |
| 2026‑12‑26 | **Переименование `ruSpellOB` → `vl-spell`**, перенос в отдельный репозиторий `~/Документы/vl-spell`; сборка/eslint/CI по образцу `rutypograph-ob`; релиз **2.0.0**. |
| 2026‑12‑27 | **Релиз 2.0.1.** Интеграция с `vl-tools`: локализованные `title`, `version` контракта, публикация в `onload`/`onLayoutReady`, `unregisterHandlers` при выгрузке, группы «Проверка»/«Словарь», иконки. **Пользовательский словарь «основа+характеристики»** (`{word, lemma, tag}`, окно выбора формы, «как есть» для неопределимых). **Фикс предсказания**: окончание сопоставляется с частью речи (`endingAffinity`) — «валидное» → ADJF «валидный», формы распознаются. |
| 2026‑12‑27 | **Релиз 2.0.2.** Миграция легаси-записей словаря (строки → `{word, lemma, tag}`) при загрузке — только при однозначном окончании; уточнено уведомление («со словоформами добавлено»). |
| 2026‑12‑27 | **Релиз 2.1.0.** Словарь Hunspell **вшит в `main.js`** (gzip, `pnpm run embed`); пользовательские данные объединены в единый **`data.json`** (создаётся при первом запуске, легаси-файлы мигрируют). Релиз в каталог + GitHub (тег `2.1.0`). |
| 2026‑12‑27 | **Релиз 2.1.1.** Снятие подчёркивания сразу после добавления слова (перезапуск live-проверки в `addUserWord`); `pnpm run deploy` ставит `data/morph`. Проверка на ≥1000 слов: лексема воспроизводится полностью в 99.2 % (среднее покрытие 99.4 %). |
| 2026‑12‑27 | **Релиз 2.2.0.** Установка морфологии из релиза по запросу (настройки → `morph.zip` через `requestUrl` + `fflate`); `pnpm run morph:pack` собирает ассет; релизный workflow прикладывает `morph.zip`; локальный `deploy` ставит морфологию сразу. |
| 2026‑12‑27 | **Релиз 2.2.1.** Локальная сборка кладёт морфологию в `release/.../vl-spell/data/morph/` (morph.zip — только для GitHub); `deploy` обновляет `data/morph` из релиза. Константы вынесены в `constants.ts`; детерминированный gzip словаря. |
| 2026‑12‑27 | **Релиз 2.3.0.** Подсказки для слов с двумя опечатками (второй «дешёвый» проход по гласным/`ь`); взвешенное ранжирование (`weightedEditDistance`); фикс регистра для кириллицы. |
| 2026‑12‑27 | **Релиз 2.3.1.** Грамматические замены — в контекстном меню (ниже «Проверить грамматику») с разделителем; инлайновые подсказки линтера отключены; кэш грамматики по тексту. |
| 2026‑12‑27 | **Релиз 2.3.2.** Грамматические замены сохраняют регистр слова (`matchCase` вынесен в `core/morphology/case.ts`). |
| 2026‑12‑27 | **Релиз 2.3.3.** Не подчёркиваем грамматику без замены; фикс ложного срабатывания при омонимии рода/падежа; авто-включение live-грамматики на первом запуске при наличии морфологии. |
| 2026‑12‑27 | **Релиз 2.4.0.** Частотное ранжирование подсказок (топ‑20k, CC BY-SA); проверка раскладки клавиатуры (лат↔кир); фикс ложного «это» в грамматике. |
| 2026‑12‑28 | **Подготовка заявки в Community Plugins** по образцу `rutypograph-ob`: `scripts/validate-submission.mjs` (`pnpm run submission:check`), чек-лист в `docs/community-plugins-submission.md`, проверки в CI/release, уточнение `manifest.json`/`README.md`. |

## 10. Лицензии

MIT. Движок Hunspell — из `obsidian-hunspell-spellchecker` (MIT). Словарь `ru_RU`
— LibreOffice/dictionaries. Морфология — порт pymorphy2 (MIT), словари OpenCorpora
(CC BY‑SA 3.0).
