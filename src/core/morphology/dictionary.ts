/**
 * Словарь pymorphy2 (порт `pymorphy2.opencorpora_dict.wrapper.Dictionary`).
 *
 * Хранит парадигмы, суффиксы, грамтаблицу и префиксы; строит тег, основу и
 * нормальную форму словоформы.
 */

import { Tag } from './tag';

/** Информация о форме парадигмы. */
export interface ParadigmForm {
    prefix: string;
    tag: Tag;
    suffix: string;
}

/** Словарь: данные + методы построения форм. */
export class Dictionary {
    private readonly tagCache = new Map<number, Tag>();

    constructor(
        /** Парадигмы: каждая — `Uint16Array` длиной `3 * n`. */
        public readonly paradigms: Uint16Array[],
        /** Суффиксы (id → строка). */
        public readonly suffixes: string[],
        /** Строки тегов (id → строка). */
        public readonly gramtab: string[],
        /** Префиксы парадигм (напр. `['', 'по', 'наи']`). */
        public readonly paradigmPrefixes: string[],
        /** Метаданные словаря. */
        public readonly meta: Record<string, unknown>,
    ) {}

    /** Тег формы (paraId, idx). */
    buildTag(paraId: number, idx: number): Tag {
        const para = this.paradigms[paraId];
        const len = para.length / 3;
        const tagId = para[len + idx];
        let tag = this.tagCache.get(tagId);
        if (!tag) {
            tag = new Tag(this.gramtab[tagId]);
            this.tagCache.set(tagId, tag);
        }
        return tag;
    }

    /** Основа слова (стем) для формы (paraId, idx). */
    buildStem(para: Uint16Array, idx: number, word: string): string {
        const len = para.length / 3;
        const prefix = this.paradigmPrefixes[para[2 * len + idx]];
        const suffix = this.suffixes[para[idx]];
        const start = prefix.length;
        const end = suffix ? word.length - suffix.length : word.length;
        return word.slice(start, end);
    }

    /** Нормальная форма для формы (paraId, idx) слова `word`. */
    buildNormalForm(paraId: number, idx: number, word: string): string {
        if (idx === 0) return word;
        const para = this.paradigms[paraId];
        const len = para.length / 3;
        const stem = this.buildStem(para, idx, word);
        const normalPrefix = this.paradigmPrefixes[para[2 * len]];
        const normalSuffix = this.suffixes[para[0]];
        return normalPrefix + stem + normalSuffix;
    }

    /** Все формы парадигмы (лексема-шаблон). */
    buildParadigmInfo(paraId: number): ParadigmForm[] {
        const para = this.paradigms[paraId];
        const len = para.length / 3;
        const res: ParadigmForm[] = [];
        for (let idx = 0; idx < len; idx++) {
            res.push({
                prefix: this.paradigmPrefixes[para[2 * len + idx]],
                tag: this.buildTag(paraId, idx),
                suffix: this.suffixes[para[idx]],
            });
        }
        return res;
    }

    /** Лексема для формы слова `word` по (paraId, idx). */
    buildLexeme(paraId: number, idx: number, word: string): string[] {
        const stem = this.buildStem(this.paradigms[paraId], idx, word);
        return this.buildParadigmInfo(paraId).map((f) => f.prefix + stem + f.suffix);
    }
}
