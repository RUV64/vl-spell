# Рекомендации: интеграция `vl-spell` с `vl-tools`

> План исправлений для интеграции с тулбаром **`vl-tools`**
> (`~/Документы/vl-tools`). Контракт — `vl-tools/docs/vl-contract.md`
> (`src/vl-api.ts`).

> **Статус: выполнено.** Все пункты плана реализованы в `src/vl-api.ts`,
> `src/main.ts` и `locales/*.json`.

## Текущее состояние

- `vl-spell` **2.0.0**: Hunspell + морфология (Слой A) + грамматика; i18n
  (`locales/{ru,en}.json`), декларативные настройки.
- Мост `src/vl-api.ts`: `publishToVlTools(app, provider)` /
  `unpublishFromVlTools(app, pluginId)`; константа `VL_API_VERSION = '1.0.0'`.
- Команды: `check-current-note`, `check-all-nested-notes`, `check-grammar`,
  `add-word-to-dictionary`.
- Дескриптор использует локализованные `title` (+ `titleKey` как задел).

## Выполнено

1. **Локализованный `title`.** В группах и обработчиках отдаётся готовая строка
   `title: t('...')`; `titleKey` оставлен заделом. i18n-ключи:
   `vl.group.check`, `vl.group.dictionary`.
2. **`version: '1.0.0'`** в провайдере — версия VL-контракта (semver, `VL_API_VERSION`).
3. **Публикация при обоих сценариях загрузки** — в `onload()` **и** по
   `app.workspace.onLayoutReady(...)`; при выгрузке — `onunload()` →
   `unpublishFromVlTools(app, manifest.id)`.
4. **Группы/обработчики:**
   - «Проверка» (`check`): `check-current-note`, `check-all-nested-notes`,
     `check-grammar`;
   - «Словарь» (`dictionary`): `add-word-to-dictionary`.
5. **Иконки** (Lucide): `spell-check` (группа «Проверка»), `file-check`
   (текущая заметка), `files` (вложенные), `languages` (грамматика),
   `book-plus` (словарь).
6. **`command`** — полный id команды Obsidian (`vl-spell:<id>`) в каждом
   обработчике (для подсказки и отката на уровень 0).

## Пример (реализованное)

```ts
publishToVlTools(app, {
    pluginId: 'vl-spell',
    pluginName: 'VL Spell',
    version: VL_API_VERSION, // '1.0.0'
    groups: [
        { id: 'check', title: t('vl.group.check'), icon: 'spell-check', order: 50 },
        { id: 'dictionary', title: t('vl.group.dictionary'), icon: 'book-plus', order: 51 },
    ],
    handlers: [
        { id: 'check-current-note', title: t('commands.checkCurrentNote'), group: 'check',
          icon: 'file-check', command: 'vl-spell:check-current-note',
          run: (ctx) => { /* … */ } },
        // …остальные
    ],
});
```

## Замечания

- Контракт в `vl-tools` выровнен под форму `vl-spell` (провайдер с `run`-колбэками,
  `plugin.api`), поэтому переписывать `src/vl-api.ts` не потребовалось — только
  локализованный `title`, `version` и `unregisterHandlers`.
- Морфология (`data/morph`) — отдельный ассет, к контракту отношения не имеет.
