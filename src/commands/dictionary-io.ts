/**
 * Экспорт и импорт пользовательских словарей.
 *
 * .. module:: commands.dictionary_io
 *    :synopsis: Перенос словаря/исключений/автозамен между хранилищами.
 *
 * Данные хранятся одним JSON‑файлом `vl-spell-dictionaries.json` в корне
 * хранилища. Импорт **объединяет** данные с текущими (не затирает).
 */

import { Notice } from "obsidian";
import type SpellcheckerPlugin from "../main";
import type { PersistedCollections } from "../types";
import {
    normalizeAutoReplacements,
    normalizeUserDictionary,
    normalizeWordList,
    mergeCollections,
} from "../storage/parse";
import { t } from "../i18n";

/** Имя файла обмена в корне хранилища. */
export const DICTIONARIES_FILE = "vl-spell-dictionaries.json";

/** Текущие пользовательские коллекции ядра. */
function currentCollections(plugin: SpellcheckerPlugin): PersistedCollections {
    return {
        userDictionary: [...plugin.spellchecker.getUserEntries()],
        ignoredWords: [...plugin.spellchecker.ignoredWords],
        autoReplacements: [...plugin.spellchecker.autoReplacements],
    };
}

/** Записывает пользовательские словари и настройки в файл обмена. */
export async function exportDictionaries(plugin: SpellcheckerPlugin): Promise<void> {
    try {
        const payload = { ...currentCollections(plugin), settings: plugin.settings };
        const json = JSON.stringify(payload, null, 2);
        await plugin.app.vault.adapter.write(DICTIONARIES_FILE, json);
        new Notice(t('notices.dictExported', { file: DICTIONARIES_FILE }));
    } catch (e) {
        console.error('[Spellchecker] Не удалось экспортировать словари', e);
        new Notice(t('notices.dictExportFailed'));
    }
}

/** Читает файл обмена и объединяет словари с текущими. */
export async function importDictionaries(plugin: SpellcheckerPlugin): Promise<void> {
    const adapter = plugin.app.vault.adapter;
    try {
        if (!(await adapter.exists(DICTIONARIES_FILE))) {
            new Notice(t('notices.dictImportMissing', { file: DICTIONARIES_FILE }));
            return;
        }
        const raw = JSON.parse(await adapter.read(DICTIONARIES_FILE)) as Record<string, unknown>;
        const merged = mergeCollections(currentCollections(plugin), {
            userDictionary: normalizeUserDictionary(raw.userDictionary),
            ignoredWords: normalizeWordList(raw.ignoredWords),
            autoReplacements: normalizeAutoReplacements(raw.autoReplacements),
        });
        plugin.applyImportedSettings(raw.settings);
        await plugin.replaceCollections(merged);
        plugin.refreshLocale();
        await plugin.reinitAndReload();
        new Notice(t('notices.dictImported'));
    } catch (e) {
        console.error('[Spellchecker] Не удалось импортировать словари', e);
        new Notice(t('notices.dictImportFailed'));
    }
}
