/**
 * Морфологический анализатор русского языка (порт pymorphy2).
 *
 * Реализованы:
 *   • точный разбор по словарю (с заменами е→ё);
 *   • предсказание неизвестных слов по «известному окончанию» (эвристика:
 *     берём парадигму известного слова с тем же окончанием);
 *   • фолбэк `UNKN`.
 *
 * Также: `getLexeme` (лексема) и `inflect` (склонение в заданные граммемы).
 */

import { Dictionary, ParadigmForm } from './dictionary';
import { Tag } from './tag';
import { ReplaceMap, WordsDawg } from './dawg';
import { endingAffinity } from './endings';
import { PredictionTable } from './prediction';
import {
    MIN_WORD_LENGTH,
    POS_PRIORITY,
    PREDICTION_LENGTHS,
    PREDICTION_MAX_SUFFIX,
    PREDICTION_SCORE,
    PREDICTION_SUFFIX_SCORE,
    PROBE_STEMS,
    UNKNOWN_SCORE,
} from './constants';

/** Один разбор слова. */
export interface Parse {
    /** Словоформа (с восстановленной ё, если применимо). */
    word: string;
    /** Тег (POS + граммемы). */
    tag: Tag;
    /** Нормальная форма. */
    normalForm: string;
    /** Оценка уверенности (0..1). */
    score: number;
    /** id парадигмы (-1 для неизвестных). */
    paraId: number;
    /** Индекс формы в парадигме (-1 для неизвестных). */
    idx: number;
}

/** Морфологический анализатор. */
export class MorphAnalyzer {
    /**
     * Таблица предсказаний (необязательно). Если задана — используется
     * алгоритм pymorphy2 `KnownSuffixAnalyzer`; иначе — эвристика.
     */
    public predictionTable: PredictionTable | null = null;

    constructor(
        private readonly dict: Dictionary,
        private readonly words: WordsDawg,
        private readonly substitutes: ReplaceMap,
    ) {}

    /** Разбирает слово: словарь → предсказание → неизвестное. */
    parse(word: string): Parse[] {
        const lower = word.toLowerCase();
        const byDict = this.parseByDictionary(lower);
        if (byDict.length) return byDict;
        const predicted = this.predict(lower);
        if (predicted.length) return predicted;
        return [{
            word: lower,
            tag: Tag.UNKNOWN,
            normalForm: lower,
            score: UNKNOWN_SCORE,
            paraId: -1,
            idx: -1,
        }];
    }

    /** Есть ли слово в словаре (с учётом замен е→ё). */
    isKnown(word: string): boolean {
        return this.words.similarKeys(word.toLowerCase(), this.substitutes).length > 0;
    }

    /** Точный разбор по словарю. */
    private parseByDictionary(wordLower: string): Parse[] {
        const res: Parse[] = [];
        for (const { word: fixedWord, parses } of this.words.parsesFor(wordLower, this.substitutes)) {
            for (const [paraId, idx] of parses) {
                res.push({
                    word: fixedWord,
                    tag: this.dict.buildTag(paraId, idx),
                    normalForm: this.dict.buildNormalForm(paraId, idx, fixedWord),
                    score: 1,
                    paraId,
                    idx,
                });
            }
        }
        return res;
    }

    /**
     * Предсказание неизвестного слова: ищем известное слово с тем же окончанием
     * и переносим его парадигму (продуктивные теги).
     */
    private predict(word: string): Parse[] {
        if (word.length < MIN_WORD_LENGTH) return [];

        // Данные предсказаний (pymorphy2 KnownSuffixAnalyzer), если доступны.
        if (this.predictionTable) {
            const predicted = this.predictBySuffix(word);
            if (predicted.length) return predicted;
        }

        let best: { paraId: number; idx: number; tag: Tag; score: number } | null = null;

        for (const len of PREDICTION_LENGTHS) {
            if (word.length <= len) continue;
            const end = word.slice(word.length - len);

            for (const probe of PROBE_STEMS) {
                const candidate = probe + end;
                for (const item of this.words.parsesFor(candidate, this.substitutes)) {
                    for (const [paraId, idx] of item.parses) {
                        const tag = this.dict.buildTag(paraId, idx);
                        if (!tag.isProductive()) continue;

                        const suffix = this.dict.suffixes[this.dict.paradigms[paraId][idx]];
                        const endingBonus = suffix && end.endsWith(suffix)
                            ? (suffix === end ? 100 : 40)
                            : 0;
                        const score = endingBonus
                            + endingAffinity(tag.pos, suffix)
                            + (POS_PRIORITY[tag.pos] ?? 5)
                            + len;
                        if (!best || score > best.score) best = { paraId, idx, tag, score };
                    }
                }
            }
        }

        return best ? [this.buildPredicted(word, best.paraId, best.idx, best.tag)] : [];
    }

    /**
     * Предсказание по таблице окончаний (pymorphy2 `KnownSuffixAnalyzer`):
     * берём **самое длинное** известное окончание, для него строим разборы
     * (только продуктивные), частотой нормируем score.
     */
    private predictBySuffix(word: string): Parse[] {
        const table = this.predictionTable;
        if (!table) return [];
        const lower = word.toLowerCase();
        const maxLen = Math.min(PREDICTION_MAX_SUFFIX, lower.length);

        for (let i = maxLen; i >= 1; i--) {
            const records = table.lookup(lower.slice(lower.length - i));
            if (!records.length) continue;

            const candidates: Array<{ cnt: number; para: number; idx: number; tag: Tag }> = [];
            let total = 1;
            for (const [cnt, para, idx] of records) {
                const tag = this.dict.buildTag(para, idx);
                if (!tag.isProductive()) continue;
                total += cnt;
                candidates.push({ cnt, para, idx, tag });
            }
            if (!candidates.length) continue;

            return candidates.map(({ cnt, para, idx, tag }) => {
                const parse = this.buildPredicted(lower, para, idx, tag);
                parse.score = (cnt / total) * PREDICTION_SUFFIX_SCORE;
                return parse;
            });
        }
        return [];
    }

    /** Строит предсказанный разбор `word` по парадигме (paraId, idx). */
    private buildPredicted(word: string, paraId: number, idx: number, tag: Tag): Parse {
        const para = this.dict.paradigms[paraId];
        const len = para.length / 3;
        const prefix = this.dict.paradigmPrefixes[para[2 * len + idx]];
        const suffix = this.dict.suffixes[para[idx]];
        const normalPrefix = this.dict.paradigmPrefixes[para[2 * len]];
        const normalSuffix = this.dict.suffixes[para[0]];

        let stem = word;
        if (prefix && stem.startsWith(prefix)) stem = stem.slice(prefix.length);
        if (suffix && stem.endsWith(suffix)) stem = stem.slice(0, stem.length - suffix.length);

        return {
            word,
            tag,
            normalForm: normalPrefix + stem + normalSuffix,
            score: PREDICTION_SCORE,
            paraId,
            idx,
        };
    }

    /** Лексема (все формы) для разбора. */
    getLexeme(parse: Parse): Parse[] {
        if (parse.paraId < 0) return [parse];
        const paradigm = this.dict.paradigms[parse.paraId];
        const stem = this.dict.buildStem(paradigm, parse.idx, this.formWordForStem(parse));
        return this.dict.buildParadigmInfo(parse.paraId).map((form: ParadigmForm, idx: number) => ({
            word: form.prefix + stem + form.suffix,
            tag: form.tag,
            normalForm: parse.normalForm,
            score: 1,
            paraId: parse.paraId,
            idx,
        }));
    }

    /** Слово для извлечения стема: для предсказанных — восстанавливаем форму. */
    private formWordForStem(parse: Parse): string {
        const para = this.dict.paradigms[parse.paraId];
        const suffix = this.dict.suffixes[para[parse.idx]];
        return suffix && !parse.word.endsWith(suffix) ? parse.word + suffix : parse.word;
    }

    /** Склоняет разбор в формы, содержащие все `required` граммемы. */
    inflect(parse: Parse, required: ReadonlySet<string>): Parse | null {
        const lexeme = this.getLexeme(parse);
        let possible = lexeme.filter((f) => f.tag.hasAll(required));

        if (!possible.length) {
            const fixed = Tag.fixRareCases(required);
            possible = lexeme.filter((f) => f.tag.hasAll(fixed));
        }
        if (!possible.length) return null;
        if (possible.length === 1) return possible[0];

        const grammemes = parse.tag.updatedGrammemes(required);
        let best = possible[0];
        let bestScore = -Infinity;
        for (const form of possible) {
            let inter = 0;
            for (const g of grammemes) if (form.tag.grammemes.has(g)) inter++;
            let sym = 0;
            for (const g of grammemes) if (!form.tag.grammemes.has(g)) sym++;
            for (const g of form.tag.grammemes) if (!grammemes.has(g)) sym++;
            const score = inter - 0.1 * sym;
            if (score > bestScore) {
                bestScore = score;
                best = form;
            }
        }
        return best;
    }
}

/** Сырые данные морфологии (как приходят из `data/morph`). */
export interface MorphologyData {
    words: Uint8Array;
    paradigms: Uint8Array;
    suffixes: string[];
    gramtab: string[];
    grammemes: unknown;
    /** Метаданные: объект или список пар (формат pymorphy2 `meta.json`). */
    meta: unknown;
}

/** Приводит мета‑данные к объекту (pymorphy2 хранит список пар). */
export function normalizeMeta(raw: unknown): Record<string, unknown> {
    if (Array.isArray(raw)) {
        const out: Record<string, unknown> = {};
        for (const entry of raw) {
            if (Array.isArray(entry) && entry.length >= 2) out[String(entry[0])] = entry[1];
        }
        return out;
    }
    return (raw ?? {}) as Record<string, unknown>;
}

/** Разбирает `paradigms.array` (LE uint16): count, затем (len, len × uint16). */
export function parseParadigms(bytes: Uint8Array): Uint16Array[] {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 0;
    const count = view.getUint16(offset, true);
    offset += 2;
    const paradigms: Uint16Array[] = [];
    for (let i = 0; i < count; i++) {
        const len = view.getUint16(offset, true);
        offset += 2;
        const para = new Uint16Array(len);
        for (let j = 0; j < len; j++) {
            para[j] = view.getUint16(offset, true);
            offset += 2;
        }
        paradigms.push(para);
    }
    return paradigms;
}

/** Замены символов: `е` иногда пишут вместо `ё` (односторонне). */
export function defaultSubstitutes(): ReplaceMap {
    return new Map([['е', 'ё']]);
}

/** Создаёт анализатор из сырых данных `data/morph`. */
export function createMorphAnalyzer(data: MorphologyData): MorphAnalyzer {
    const paradigms = parseParadigms(data.paradigms);
    const words = WordsDawg.load(data.words);
    const meta = normalizeMeta(data.meta);
    const compile = (meta['compile_options'] as Record<string, unknown> | undefined) ?? {};
    const prefixes = (compile['paradigm_prefixes'] as string[] | undefined) ?? [''];
    const dict = new Dictionary(paradigms, data.suffixes, data.gramtab, prefixes, meta);
    return new MorphAnalyzer(dict, words, defaultSubstitutes());
}
