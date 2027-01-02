/**
 * Вшитые словари Hunspell (русский и английский).
 *
 * `data/*.aff` и `data/*.dic` сжаты gzip на этапе сборки
 * (`scripts/embed-dictionaries.mjs`) и подключены в `main.js` бинарным
 * загрузчиком esbuild. Здесь они распаковываются один раз (с кэшем).
 */
import { gunzipSync, strFromU8 } from 'fflate';
import affGzip from '../../assets/ru_RU.aff.gz';
import dicGzip from '../../assets/ru_RU.dic.gz';
import enAffGzip from '../../assets/en_US.aff.gz';
import enDicGzip from '../../assets/en_US.dic.gz';
import freqGzip from '../../assets/ru_freq.txt.gz';
import surnamesGzip from '../../assets/surnames.txt.gz';
import extraGzip from '../../assets/extra.txt.gz';
import predictionGzip from '../../assets/prediction.bin.gz';
import type { DictionaryFiles } from '../core/hunspell';
import { WordIndex } from '../core/word-index';
import { PredictionTable } from '../core/morphology/prediction';

let cached: DictionaryFiles | null = null;
let cachedEnglish: DictionaryFiles | null = null;
let cachedFrequency: Map<string, number> | null = null;
let cachedSurnames: WordIndex | null = null;
let cachedExtra: WordIndex | null = null;

/**
 * Вшитый индекс фамилий (не принимаемых словарём/морфологией форм).
 *
 * Источник — `danakt/russian-words` (**MIT**, © Danakt Frost), собран
 * `scripts/build-surnames.mjs` (front‑coding + gzip‑9).
 */
export function embeddedSurnames(): WordIndex {
    if (!cachedSurnames) {
        cachedSurnames = WordIndex.fromFrontCoded(strFromU8(gunzipSync(surnamesGzip)));
    }
    return cachedSurnames;
}

/**
 * Вшитый индекс дополнительных слов (неологизмы, аббревиатуры, имена).
 *
 * Собран `scripts/build-extra.mjs` (front‑coding + gzip‑9) из
 * `scripts/extra-words.txt`.
 */
export function embeddedExtraWords(): WordIndex {
    if (!cachedExtra) {
        cachedExtra = WordIndex.fromFrontCoded(strFromU8(gunzipSync(extraGzip)));
    }
    return cachedExtra;
}

let cachedPrediction: PredictionTable | null = null;

/**
 * Вшитая таблица предсказаний для неизвестных слов (алгоритм pymorphy2),
 * собрана `scripts/build-prediction.mjs` из `data/morph/words.dawg`.
 */
export function embeddedPrediction(): PredictionTable {
    if (!cachedPrediction) {
        cachedPrediction = PredictionTable.fromBytes(gunzipSync(predictionGzip));
    }
    return cachedPrediction;
}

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

/** Возвращает английский словарь Hunspell (аффиксы + словарь) в виде текста. */
export function embeddedEnglishDictionary(): DictionaryFiles {
    if (!cachedEnglish) {
        cachedEnglish = {
            aff: strFromU8(gunzipSync(enAffGzip)),
            dic: strFromU8(gunzipSync(enDicGzip)),
        };
    }
    return cachedEnglish;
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
