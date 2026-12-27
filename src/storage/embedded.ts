/**
 * Вшитый основной словарь Hunspell.
 *
 * `data/ru_RU.aff` и `data/ru_RU.dic` сжаты gzip на этапе сборки
 * (`scripts/embed-dictionaries.mjs`) и подключены в `main.js` бинарным
 * загрузчиком esbuild. Здесь они распаковываются один раз (с кэшем).
 */
import { gunzipSync, strFromU8 } from 'fflate';
import affGzip from '../../assets/ru_RU.aff.gz';
import dicGzip from '../../assets/ru_RU.dic.gz';
import freqGzip from '../../assets/ru_freq.txt.gz';
import type { DictionaryFiles } from '../core/hunspell';

let cached: DictionaryFiles | null = null;
let cachedFrequency: Map<string, number> | null = null;

/** Возвращает основной словарь Hunspell (аффиксы + словарь) в виде текста. */
export function embeddedDictionary(): DictionaryFiles {
    if (!cached) {
        cached = {
            aff: strFromU8(gunzipSync(affGzip)),
            dic: strFromU8(gunzipSync(dicGzip)),
        };
    }
    return cached;
}

/**
 * Вшитый частотный список русского языка: слово → ранг (0 — самое частое).
 *
 * Источник — `hermitdave/FrequencyWords` (CC BY-SA 4.0). Используется для
 * ранжирования подсказок (частотное слово обгоняет редкое при близком
 * расстоянии редактирования).
 */
export function embeddedFrequency(): ReadonlyMap<string, number> {
    if (!cachedFrequency) {
        const words = strFromU8(gunzipSync(freqGzip)).split('\n');
        cachedFrequency = new Map();
        for (let rank = 0; rank < words.length; rank++) {
            if (words[rank]) cachedFrequency.set(words[rank], rank);
        }
    }
    return cachedFrequency;
}
