# Морфологические данные (data/morph)

Сюда `pnpm run morph:fetch` кладёт словари морфологии из пакета
[`mawo-pymorphy3`](https://github.com/mawo-ru/mawo-pymorphy3) (PyPI wheel).
В git бинарные файлы **не хранятся** (см. `.gitignore`); рядом с исходниками —
только `manifest.json`, `sample.json`, `README.md` и `LICENSE`.

## Файлы

| Файл | Размер | Что |
|---|---:|---|
| `words.dawg` | ~7.4 МБ | RecordDAWG(`>HH`): слово → [(paradigm_id, word_idx)] |
| `paradigms.array` | ~0.9 МБ | `<H` count; на парадигму `<H` len + `3*len` × uint16 (`suffix_id[]`, `tag_id[]`, `prefix_id[]`) |
| `suffixes.json` | ~0.3 МБ | список суффиксов парадигм |
| `gramtab-opencorpora-int.json` | ~0.2 МБ | список строк тегов (id → тег) |
| `grammemes.json` | ~10 КБ | граммемы: `[граммема, родитель, кириллица, описание]` |
| `meta.json` | ~1 КБ | метаданные (список пар; в т.ч. `paradigm_prefixes`) |
| `manifest.json` | — | sha256 и размер каждого файла (генерируется) |
| `sample.json` | — | эталонные разборы для тестов (генерируется `morph:build`) |

Всего ~8.6 МБ; офлайн, загрузка ~0.05 с (в Python), ~391 845 лексем.

## Лицензии

- Код **mawo-pymorphy3** — MIT (форк `pymorphy3`/`pymorphy2`, тоже MIT).
- Словари **OpenCorpora 2025** — **CC BY-SA 3.0**: требуется атрибуция
  (см. `LICENSE`), производные словари распространяются под той же лицензией.
