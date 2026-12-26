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
- **Версия:** `manifest.json` (**2.0.0**); minAppVersion **1.13.0**
- **Тесты:** 66 (ядро без Obsidian)

## 2. Команды

```bash
cd ~/Документы/vl-spell
pnpm install
pnpm run dev            # dev-сборка (watch) → release/vl-spell-v.<версия>/vl-spell/
pnpm run build          # tsc --noEmit + релизная сборка (+ zip)
pnpm run typecheck      # tsc --noEmit
pnpm test               # node --test (ядро)
pnpm run coverage       # покрытие по модулям
pnpm run lint           # oxlint
pnpm run lint:obsidian  # правила каталога Obsidian (eslint-plugin-obsidianmd)
pnpm run fetch:dictionary   # скачать ru_RU.aff/.dic → data/
pnpm run morph:fetch        # скачать морфологию → data/morph (mawo-pymorphy3)
pnpm run morph:build        # валидировать морфологию, собрать sample.json (dawg-python)
pnpm run release:notes 2.0.0  # тело релиза из CHANGELOG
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
| `core/constants.ts` | константы ядра |
| `core/morphology/dawg.ts` | читатель DAWG (darts) + RecordDawg/WordsDawg |
| `core/morphology/tag.ts` | тег OpenCorpora |
| `core/morphology/dictionary.ts` | парадигмы, тег/стем/нормальная форма |
| `core/morphology/analyzer.ts` | `parse/getLexeme/inflect`, предсказание |
| `core/morphology/suggest.ts` | `reshapeSuggestions` (подсказки в форме) |
| `core/morphology/grammar.ts` | `checkGrammar` (грамматические проверки) |

С Obsidian: `storage/*` (`loader`, `writer`, `parse`, `morph-loader`),
`editor/*` (`linter-controller`, `context-menu`, `lint-items`), `commands/*`,
`ui/*` (модалки, настройки), `i18n/*`, `vl-api.ts`, `main.ts`.

## 4. Что реализовано

- **Hunspell**: словарь `ru_RU`, подсказки (автозамены → латиница/кириллица →
  аффиксы/расстояние), IGNORE/REP/MAP/TRY/FLAG (UTF‑8/LONG/NUM), составные
  через дефис.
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
  для тулбара `vl-tools` (`src/vl-api.ts`, группа «Орфография»).
- **i18n** (ru/en), **декларативные настройки** (Obsidian ≥ 1.13).

## 5. Данные

- **`data/ru_RU.aff` + `data/ru_RU.dic`** (~3.5 МБ) — `pnpm run fetch:dictionary`
  (LibreOffice/dictionaries). Гит‑игнор; **входят** в релиз плагина.
- **`data/morph/`** (~8.6 МБ) — `pnpm run morph:fetch` (wheel `mawo-pymorphy3`:
  `words.dawg`, `paradigms.array`, JSON). `morph:build` проверяет данные и
  генерирует `data/morph/sample.json` (эталон для тестов). Бинарники в git не
  хранятся; **в релиз не входят** (отдельный ассет).
- Пользовательские файлы: `user_dictionary.json`, `ignored_words.json`,
  `auto_replacements.json`.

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

- **Совместимость не поддерживаем**: `minAppVersion` 1.13.0 (декларативные настройки).
- **Prediction‑DAWG `mawo-pymorphy3` не используется** — нестандартный 8‑байтовый
  формат; предсказание неизвестных слов — эвристика по словарю (перенос парадигмы
  по окончанию, приоритет продуктивных частей речи).
- **Морфология — отдельный ассет** (не в релизе плагина).
- **Сборка/eslint/CI** — по образцу `rutypograph-ob` (`esbuild.config.mjs` с
  production‑флагом, oxlint + eslint‑obsidianmd, GitHub Actions).
- **Слой B** (контекстный теггер slovnet через onnxruntime‑web) — **отложен**:
  оценка веса ~43 МБ ассетов, +100–200 МБ RAM, +2–5 с старта.

## 8. Что осталось

- **Слой B** (контекстный теггер) — отложен «по требованию».
- Расширение грамматики (согласование в сложных случаях, пунктуация оборотов),
  правила‑исключения по контексту.
- Публикация релиза: локально собран **2.0.0** (папка + zip); теги/remote — по мере
  необходимости.

## 9. История

| Дата | Что |
|---|---|
| 2026‑12‑26 | Восстановление плагина `ruSpellOB` из собранной копии (`main.js.map` → 17 модулей) в монорепо `obsidian-plugins`; каркас, i18n, декларативные настройки, дескриптор тулбара. |
| 2026‑12‑26 | Переход на движок **Hunspell** (`obsidian-hunspell-spellchecker`, MIT) + словарь `ru_RU`. |
| 2026‑12‑26 | **Морфология (Слой A)** — порт pymorphy2 на TS, данные OpenCorpora, подсказки в форме, валидация. |
| 2026‑12‑26 | **Грамматические проверки** (согласование, запятая), команда/окно, live‑linter с быстрым фиксом, тумблеры и словарь исключений; покрытие тестами поднято. |
| 2026‑12‑26 | **Переименование `ruSpellOB` → `vl-spell`**, перенос в отдельный репозиторий `~/Документы/vl-spell`; сборка/eslint/CI по образцу `rutypograph-ob`; релиз **2.0.0**. |

## 10. Лицензии

MIT. Движок Hunspell — из `obsidian-hunspell-spellchecker` (MIT). Словарь `ru_RU`
— LibreOffice/dictionaries. Морфология — порт pymorphy2 (MIT), словари OpenCorpora
(CC BY‑SA 3.0).
