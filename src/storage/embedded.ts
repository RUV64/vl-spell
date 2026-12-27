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
import type { DictionaryFiles } from '../core/hunspell';

let cached: DictionaryFiles | null = null;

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
