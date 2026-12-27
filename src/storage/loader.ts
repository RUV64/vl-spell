/**
 * Загрузка основного словаря Hunspell.
 *
 * .. module:: storage.loader
 *    :synopsis: Построение движка Hunspell из вшитого словаря.
 *
 * Словарь `ru_RU.aff` + `ru_RU.dic` вшит в `main.js` в сжатом виде
 * (см. :mod:`storage.embedded`). Пользовательские коллекции
 * (словарь/исключения/автозамены) хранятся в `data.json` и применяются в `main`.
 */
import { SpellcheckerCore } from '../core/spellchecker-core';
import { HunspellDictionary } from '../core/hunspell';
import { embeddedDictionary, embeddedFrequency } from './embedded';

/** Результат загрузки основного словаря. */
export interface LoadDataResult {
    /** Загружен ли основной словарь. */
    dictionaryReady: boolean;
    /** Использованный формат основного словаря. */
    dictionaryFormat: 'hunspell' | 'none';
    /** Количество корневых слов в основном словаре. */
    dictionarySize: number;
}

/**
 * Строит основной словарь Hunspell из вшитых данных и подключает его к ядру.
 *
 * :returns: Результат загрузки (готовность, формат, размер).
 */
export async function loadDictionary(core: SpellcheckerCore): Promise<LoadDataResult> {
    core.dictionaryLoaded = false;
    try {
        const files = embeddedDictionary();
        const dict = await HunspellDictionary.fromFiles(files, undefined, embeddedFrequency());
        core.dictionary = dict;
        core.dictionaryLoaded = true;
        return { dictionaryReady: true, dictionaryFormat: 'hunspell', dictionarySize: dict.size };
    } catch (e) {
        console.error('[Spellchecker] Не удалось загрузить вшитый словарь Hunspell', e);
        core.dictionary = null;
        return { dictionaryReady: false, dictionaryFormat: 'none', dictionarySize: 0 };
    }
}
