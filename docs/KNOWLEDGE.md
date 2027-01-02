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
- **Версия:** `manifest.json` (**2.16.0**); minAppVersion **1.13.0**
- **Тесты:** 183 (ядро без Obsidian)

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
| `core/mask.ts` | маскирование кода/ссылок/frontmatter (линтер) |
| `core/text-checks.ts` | проверки оформления (пробелы, пунктуация, регистр) |
| `core/yo.ts` | ё‑фикация: курируемый список слов с «ё» |
| `core/lexical.ts` | лексические проверки (плеоназмы, типовые ошибки) |
| `core/language.ts` | определение языка документа (русский/нет) |
| `core/ignore-zones.ts` | in-document директивы (disable/ignore/words) + regex-зоны |
| `core/dic-words.ts` | разбор `.dic`/`.txt` словарей-файлов |
| `core/word-index.ts` | индекс слов: фамилии и доп. слова (front-coding blob + бинарный поиск) |
| `core/constants.ts` | константы ядра (регэкспы, лимиты, Hunspell) |
| `core/morphology/constants.ts` | константы морфологии (предсказание, теги, окончания, DAWG, грамматика) |
| `core/morphology/dawg.ts` | читатель DAWG (darts) + RecordDawg/WordsDawg |
| `core/morphology/tag.ts` | тег OpenCorpora |
| `core/morphology/dictionary.ts` | парадигмы, тег/стем/нормальная форма |
| `core/morphology/analyzer.ts` | `parse/getLexeme/inflect`, предсказание |
| `core/morphology/prediction.ts` | таблица предсказаний по окончаниям (pymorphy2) |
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
  предлог→падеж сущ. (только однозначные предлоги), сказуемое↔подлежащее
  (прош. время), запятая перед союзами и «который», вокруг вводного слова
  (в начале и в середине), перед деепричастием, между однородными
  прилагательными, обособление причастного оборота после слова (в т.ч. перед
  сказуемым-краткой формой), обращение, тире «X — это Y», управление предлогом
  (`GOVERNMENT_RULES`) и «-ться» после модальных (`TSYA_TRIGGERS`). Деепричастный
  оборот — с двух сторон. Причастия исключены из правила «прил.+сущ.». Тумблеры правил
  (`grammarRules`) и словарь исключений (`grammarIgnored`).
- **Оформление** (`core/text-checks.ts`): двойной пробел, пробел перед знаком
  препинания, пропущенный пробел после «,;:», непарные скобки, строчная буква
  в начале предложения. Тумблеры `styleRules`. Считается по сырому тексту,
  непроверяемые области отсекаются `intersectsIgnored`.
- **Live‑линтер**: орфография (`error`) + грамматика (`warning`) с быстрым
  фиксом (lint‑action «Исправить»). Настройка `liveGrammar`. Текст перед
  проверкой маскируется (`core/mask.ts`): код, ссылки, frontmatter и HTML
  не проверяются (замена той же длины → позиции диагностик валидны). Для
  документов > 150 000 символов проверяются только **видимые участки** (+ запас
  1500), задержка линтера 500 мс.
- **Зоны/директивы** (`core/ignore-zones.ts`): `<!-- vl-spell:disable -->…
  `enable`, `disable-line`/`disable-next-line`; пользовательские regex-паттерны
  (`ignorePatterns`, аналог `cSpell:ignoreRegExp`). Диапазоны добавляются к
  маскированию (`maskWithRanges`/`mergeRanges`). Директивы `words`/`ignore` дают
  per-doc наборы (линтер скрывает эти слова).
- **Слова пользователя**: `core.userWords` (settings `words` + файлы `.dic`/`.txt`
  из папки `vl-spell-dicts` через `core/dic-words.ts`, команда «Перезагрузить»)
  и `core.flagWords` (settings `flagWords` — всегда ошибка, без подсказок).
- **Частотный список подсказок**: топ‑50 000 словоформ (~234 КиБ gzip,
  `hermitdave/FrequencyWords`, CC BY‑SA 4.0) — ранжирование подсказок.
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
- **Ё‑фикация** (тумблер `checkYo`, по умолчанию выкл.): слова из
  `core/yo.ts` (`YO_WORDS`) помечаются как требующие «ё», подсказка — форма с
  «ё». Омографы (все/всё) исключены.
- **Английский словарь** (`core.englishDictionary`, вшитый `en_US`): слова в
  латинице, встречающиеся в нём, не считаются ошибкой раскладки.
- **Словарь фамилий** (`core.surnames.ts`, `SpellcheckerCore.surnames`): реальные
  фамилии (791k форм, которых нет в словаре/морфологии) не подчёркиваются.
  Ассет front-coded + gzip‑9, декодируется в blob + смещения, поиск бинарный;
  грузится лениво в фоне (`loadWordListsInBackground`).
- **Дополнительные слова** (`assets/extra.txt.gz`, поле `SpellcheckerCore.extraWords`):
  неологизмы/заимствования, аббревиатуры, иностранные имена (курируемый
  `scripts/extra-words.txt`, сборка `pnpm run extra:build`). Тот же `WordIndex`.
- **Лексические проверки** (`core/lexical.ts`, тумблер `checkLexical`): плеоназмы
  и типовые ошибки («ложить»→«класть»). Идут в том же провайдере, что оформление.
- **Автоопределение языка** (`core/language.ts`, тумблер `autoLanguage`): нерусские
  заметки не проверяются словарём и грамматикой.
- **Прогресс-уведомление** проверки хранилища; команда «Не показывать проверки
  оформления до перезапуска» (`disableStyleForSession`).
- **Массовая проверка**: «Проверить всё хранилище» (`commands.check-all-nested`,
  `checkVaultNotes`).
- **Экспорт/импорт словарей** (`commands/dictionary-io.ts`, файл
  `vl-spell-dictionaries.json`; импорт объединяет через `mergeCollections`).
- **i18n** (ru/en), **декларативные настройки** (Obsidian ≥ 1.13).

## 5. Данные

- **Словари Hunspell**: русский (`data/ru_RU.aff` + `ru_RU.dic`, ~3.5 МБ) и
  английский (`en_US.aff` + `en_US.dic`, ~0.55 МБ) — `pnpm run fetch:dictionary`
  (LibreOffice/dictionaries). Исходные файлы — гит‑игнор; **вшиты в `main.js`
  в сжатом виде** (`pnpm run embed` → `assets/*.gz`, gzip). Сжатые `assets/*.gz`
  **версионируются**. В релизе отдельных файлов данных нет. Английский словарь
  подключается к ядру (`core.englishDictionary`) — слова в латинице не считаются
  ошибкой раскладки.
- **Частотный список подсказок** (`assets/ru_freq.txt.gz`, топ‑50 000 словоформ) —
  `pnpm run freq:fetch` (`hermitdave/FrequencyWords`, CC BY‑SA 4.0).
- **Словарь фамилий** (`assets/surnames.txt.gz`, ~729 КиБ, front-coding + gzip‑9;
  791 129 форм) — `pnpm run surnames:fetch` (`danakt/russian-words`, MIT) +
  `pnpm run surnames:build` (вычитает известное словарю/морфологии, кодирует).
  Версионируется, вшивается в `main.js`.
- **Таблица предсказаний** (`assets/prediction.bin.gz`, ~676 КиБ) — `pnpm run
  prediction:build` из `data/morph/words.dawg` (front-coding окончаний + записи
  `[count,para,idx]`). Вшита в `main.js`; подключается при загрузке морфологии.
- **Доп. слова** (`assets/extra.txt.gz`, ~1 КиБ; ~210 форм) — курируемый
  `scripts/extra-words.txt` + `pnpm run extra:build` (неологизмы/аббревиатуры/
  имена, которых нет в словаре/морфологии). Общий сборщик — `scripts/build-word-asset.mjs`.
  Маска зон/директивы — `core/ignore-zones.ts` (`directiveRanges`, `userPatternRanges`).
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
- **Предсказание неизвестных слов** — своя **таблица окончаний** (`core/morphology/
  prediction.ts`), собранная из `words.dawg` (`pnpm run prediction:build`) по
  алгоритму pymorphy2 `KnownSuffixAnalyzer`. Штатные Prediction‑DAWG‑и
  `mawo-pymorphy3` **не используются**: их запись 8‑байтовая `(prefix_id, count,
  para_id, idx)` и, судя по данным, опирается на **свою нумерацию парадигм**
  (парадигмы слов в ней не совпадают с `paradigms.array`); к тому же сама
  `mawo-pymorphy3` их не читает. Резерв — эвристика `endingAffinity` в `analyzer.ts`
  (когда таблицы нет).
- **Морфология — отдельный ассет** (не в релизе плагина).
- **Сборка/eslint/CI** — по образцу `rutypograph-ob` (`esbuild.config.mjs` с
  production‑флагом, oxlint + eslint‑obsidianmd, GitHub Actions).
- **Слой B** (контекстный теггер slovnet через onnxruntime‑web) — **отложен**:
  оценка веса ~43 МБ ассетов, +100–200 МБ RAM, +2–5 с старта.

## 8. Что осталось

- **Слой B** (контекстный теггер) — отложен «по требованию».
- Расширение грамматики: двоеточие перед перечислением, широкое управление
  глаголов (нужен словарь валентности), «ться/тся» и «в течение/в течении»
  (нужен синтаксический слой), правила‑исключения по контексту.
- **Ё‑фикация** реализована как opt‑in по **курируемому списку** (`core/yo.ts`);
  расширение списка — по мере необходимости (автоопределение невозможно: `ru_RU`
  содержит оба варианта е/ё).
- Публикация в каталоге Obsidian: всё готово для заявки через developer dashboard
  (`community.obsidian.md`), см. `docs/community-plugins-submission.md`; релиз **2.5.0**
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
| 2027‑01‑01 | **Маскирование** кода/ссылок/frontmatter (`core/mask.ts`) в линтере и командах; грамматика: предлог→падеж, запятые вокруг вводных, перед деепричастием, между однородными; **проверки оформления** (`core/text-checks.ts`); **английский словарь** `en_US`; **ё‑фикация** (`core/yo.ts`); команда «Проверить всё хранилище»; **экспорт/импорт** словарей; LRU‑кэш, единый `WORD_CHARS`, `wordAtOffset`. **Релиз 2.5.0**; тестов — 135. |
| 2027‑01‑02 | **Обособление причастного оборота** (`punctuation-participle`): постпозиция с зависимыми словами, отсечение конечных союзов. Причастия исключены из правила «прил.+сущ.» (исправлено ложное «читающую»). **Релиз 2.6.0**; тестов — 140. |
| 2027‑01‑02 | **Лексические проверки** (`core/lexical.ts`: плеоназмы, «ложить»→«класть»); однородные сущ./глаг.; **обращение** (`punctuation-address`); расширены вводные; **автоопределение языка** (`core/language.ts`); прогресс-уведомление; сессия-скип оформления. **Релиз 2.7.0**; тестов — 151. |
| 2027‑01‑02 | **Тире «X — это Y»** (`punctuation-dash`); **закрывающая** запятая деепричастия; причастие со сказуемым-краткой формой; предлог + местоимение; расширены плеоназмы/управление (`оплатить за`) и ё-список. **Релиз 2.8.0**; тестов — 156. |
| 2027‑01‑02 | **Словарь фамилий** (`core/surnames.ts`, `danakt/russian-words`, MIT): 791k форм во всех падежах; ассет front-coding + gzip‑9 (729 КиБ), blob + `Int32Array`, бинарный поиск, ленивая загрузка. **Релиз 2.9.0**; тестов — 161. |
| 2027‑01‑02 | **Доп. слова** (`assets/extra.txt.gz`, 154 формы): неологизмы/аббревиатуры/имена (`scripts/extra-words.txt`, `pnpm run extra:build`). Индекс обобщён в `core/word-index.ts` (`WordIndex`), общий сборщик `scripts/build-word-asset.mjs`. **Релиз 2.10.0**; тестов — 164. |
| 2027‑01‑02 | **Директивы и зоны** (`core/ignore-zones.ts`: `vl-spell:disable/enable/disable-line/disable-next-line`, regex-`ignorePatterns`, `maskWithRanges`/`mergeRanges`); грамматика: **управление** (`government`), **«-ться»** (`verb-tsya`), коллокации; доп. слова расширены (~210). **Релиз 2.11.0**; тестов — 172. |
| 2027‑01‑02 | **Директивы `words`/`ignore`**; настройки `words`/`flagWords` (`core.userWords`/`core.flagWords`); **словари-файлы `.dic`/`.txt`** из папки `vl-spell-dicts` (`core/dic-words.ts`, команда «Перезагрузить»). **Релиз 2.12.0**; тестов — 175. |
| 2027‑01‑02 | **Предсказание по окончаниям** (`core/morphology/prediction.ts`, `pnpm run prediction:build`, `assets/prediction.bin.gz` 676 КиБ): алгоритм pymorphy2 `KnownSuffixAnalyzer`; mawo Prediction‑DAWG‑и не используются (своя нумерация парадигм). Починен `pnpm run coverage`. **Релиз 2.13.0**; тестов — 179. |
| 2027‑01‑02 | **Экспорт/импорт** переносит и **настройки** (не только словари): `applyImportedSettings` в `main`. Подготовлена карточка для каталога (`docs/community-plugins-submission.md`). **Релиз 2.14.0**. |
| 2027‑01‑02 | **Двоеточие перед перечислением** (`punctuation-colon`, эксперим., выкл. по умолчанию, `COLON_TRIGGERS`); коллокации «иметь/делать роль» → «играть роль». **Релиз 2.15.0**; тестов — 183. |
| 2027‑01‑02 | **Live‑проверка больших файлов** (`editor/linter-controller.ts`): документы > 150k символов — только видимые участки (+1500), `lintSlice`, дедуп; задержка линтера 500 мс. **Релиз 2.16.0**. |

## 10. Лицензии

MIT. Движок Hunspell — из `obsidian-hunspell-spellchecker` (MIT). Словари `ru_RU`
и `en_US` — LibreOffice/dictionaries. Частотный список — `hermitdave/FrequencyWords`
(CC BY‑SA 4.0). Словарь фамилий — `danakt/russian-words` (MIT, © Danakt Frost).
Морфология — порт pymorphy2 (MIT), словари OpenCorpora (CC BY‑SA 3.0).
