/**
 * Загрузка словарей и правил автозамены.
 *
 * .. module:: storage.loader
 *    :synopsis: Загрузка данных спеллчекера из файлов через Obsidian Adapter.
 *
 * Форматы файлов:
 *
 * * ``ru_RU.aff`` / ``ru_RU.dic`` — основной словарь Hunspell (UTF-8);
 * * ``user_dictionary.json`` — массив строк (пользовательский словарь);
 * * ``ignored_words.json`` — массив строк (постоянно игнорируемые слова);
 * * ``auto_replacements.json`` — массив объектов
 *   ``[{"pattern": "ошибка", "replacement": "исправление"}, ...]``.
 *
 * Разбор JSON — чистые функции в :mod:`storage.parse`.
 */
import { App } from 'obsidian';
import { SpellcheckerCore } from '../core/spellchecker-core';
import { HunspellDictionary } from '../core/hunspell';
import { AutoReplacement } from '../types';
import { parseAutoReplacements, parseWordList } from './parse';

/** Основной словарь — словарь Hunspell русского языка. */
const AFF_FILE = 'ru_RU.aff';
const DIC_FILE = 'ru_RU.dic';

/** Результат загрузки словарей. */
export interface LoadDataResult {
    /** Загружен ли основной словарь. */
    dictionaryReady: boolean;
    /** Использованный формат основного словаря. */
    dictionaryFormat: 'hunspell' | 'none';
    /** Количество корневых слов в основном словаре. */
    dictionarySize: number;
}

/** Загружает все словари и правила автозамены в переданное ядро. */
export async function loadDataDir(
    app: App,
    dataDirPath: string,
    core: SpellcheckerCore,
): Promise<LoadDataResult> {
    core.dictionaryLoaded = false;
    const [dictResult] = await Promise.all([
        loadMainDictionary(app, dataDirPath, core),
        loadJsonWordListIntoSet(app, `${dataDirPath}/user_dictionary.json`, core.userDictionary),
        loadJsonWordListIntoSet(app, `${dataDirPath}/ignored_words.json`, core.ignoredWords),
    ]);
    core.autoReplacements = await loadAutoReplacements(app, `${dataDirPath}/auto_replacements.json`);
    core.dictionaryLoaded = dictResult.dictionaryReady;
    return dictResult;
}

/** Загружает основной словарь Hunspell (``ru_RU.aff`` + ``ru_RU.dic``). */
async function loadMainDictionary(
    app: App,
    dataDirPath: string,
    core: SpellcheckerCore,
): Promise<LoadDataResult> {
    const affPath = `${dataDirPath}/${AFF_FILE}`;
    const dicPath = `${dataDirPath}/${DIC_FILE}`;
    try {
        if (!(await adapterExists(app, affPath)) || !(await adapterExists(app, dicPath))) {
            core.dictionary = null;
            console.warn(`[Spellchecker] Словарь Hunspell не найден: ${affPath}, ${dicPath}`);
            return { dictionaryReady: false, dictionaryFormat: 'none', dictionarySize: 0 };
        }
        const aff = await app.vault.adapter.read(affPath);
        const dic = await app.vault.adapter.read(dicPath);
        const dict = await HunspellDictionary.fromFiles({ aff, dic });
        core.dictionary = dict;
        return { dictionaryReady: true, dictionaryFormat: 'hunspell', dictionarySize: dict.size };
    } catch (e) {
        console.error('[Spellchecker] Не удалось загрузить словарь Hunspell', e);
        core.dictionary = null;
        return { dictionaryReady: false, dictionaryFormat: 'none', dictionarySize: 0 };
    }
}

/** Проверяет существование файла через adapter. */
async function adapterExists(app: App, filePath: string): Promise<boolean> {
    return await app.vault.adapter.exists(filePath);
}

/** Читает JSON‑файл со списком слов и наполняет целевое множество. */
async function loadJsonWordListIntoSet(
    app: App,
    filePath: string,
    targetSet: Set<string>,
): Promise<void> {
    try {
        if (!(await adapterExists(app, filePath))) {
            console.warn(`[Spellchecker] Файл не найден: ${filePath}`);
            return;
        }
        const words = parseWordList(await app.vault.adapter.read(filePath));
        for (const w of words) targetSet.add(w);
    } catch (e) {
        console.error(`[Spellchecker] Не удалось загрузить ${filePath}`, e);
    }
}

/** Читает JSON‑файл правил автозамены. */
async function loadAutoReplacements(app: App, filePath: string): Promise<AutoReplacement[]> {
    try {
        if (!(await adapterExists(app, filePath))) return [];
        return parseAutoReplacements(await app.vault.adapter.read(filePath));
    } catch (e) {
        console.error('[Spellchecker] Не удалось загрузить автозамены', e);
        return [];
    }
}
