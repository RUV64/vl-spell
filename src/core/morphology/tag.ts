/**
 * Модель тега OpenCorpora (порт `pymorphy2.tagset.OpencorporaTag`).
 *
 * Тег — строка вида `NOUN,anim,masc sing,nomn`. POS — первый элемент;
 * граммемы — остальные (пробелы и запятые равнозначны).
 */

import { NON_PRODUCTIVE_GRAMMEMES, RARE_CASES, UNKNOWN_POS } from './constants';

/** Разбирает строку тега на POS и множество граммем. */
function splitTag(raw: string): { pos: string; grammemes: Set<string> } {
    const parts = raw.replace(' ', ',').split(',');
    const grammemes = new Set(parts);
    return { pos: parts[0] ?? UNKNOWN_POS, grammemes };
}

/** Тег OpenCorpora. */
export class Tag {
    /** Исходная строка тега. */
    readonly raw: string;
    /** Часть речи (первая граммема). */
    readonly pos: string;
    /** Все граммемы (включая POS). */
    readonly grammemes: Set<string>;

    constructor(raw: string) {
        this.raw = raw;
        const { pos, grammemes } = splitTag(raw);
        this.pos = pos;
        this.grammemes = grammemes;
    }

    /** Тег «неизвестного» слова. */
    static readonly UNKNOWN = new Tag(UNKNOWN_POS);

    /** Продуктивен ли тег (пригоден для предсказания по суффиксу). */
    isProductive(): boolean {
        for (const g of this.grammemes) {
            if (NON_PRODUCTIVE_GRAMMEMES.has(g)) return false;
        }
        return true;
    }

    /** Есть ли в теге все граммемы из `required`. */
    hasAll(required: ReadonlySet<string>): boolean {
        for (const g of required) {
            if (!this.grammemes.has(g)) return false;
        }
        return true;
    }

    /** Заменяет редкие падежи на обычные. */
    static fixRareCases(grammemes: ReadonlySet<string>): Set<string> {
        const out = new Set<string>();
        for (const g of grammemes) out.add(RARE_CASES[g] ?? g);
        return out;
    }

    /** Объединяет граммемы тега с требуемыми (упрощённый `updated_grammemes`). */
    updatedGrammemes(required: ReadonlySet<string>): Set<string> {
        const out = new Set(this.grammemes);
        for (const g of required) out.add(g);
        return out;
    }

    toString(): string {
        return this.raw;
    }
}
