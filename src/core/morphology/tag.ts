/**
 * Модель тега OpenCorpora (порт `pymorphy2.tagset.OpencorporaTag`).
 *
 * Тег — строка вида `NOUN,anim,masc sing,nomn`. POS — первый элемент;
 * граммемы — остальные (пробелы и запятые равнозначны).
 */

/** Части речи. */
export const PARTS_OF_SPEECH = new Set([
    'NOUN', 'ADJF', 'ADJS', 'COMP', 'VERB', 'INFN', 'PRTF', 'PRTS', 'GRND',
    'NUMR', 'ADVB', 'NPRO', 'PRED', 'PREP', 'CONJ', 'PRCL', 'INTJ',
]);

/** Граммемы, делающие тег «непродуктивным» (для предсказания). */
const NON_PRODUCTIVE_GRAMMEMES = new Set([
    'NUMR', 'NPRO', 'PRED', 'PREP', 'CONJ', 'PRCL', 'INTJ', 'Apro',
]);

/** Редкие падежи → обычные. */
const RARE_CASES: Readonly<Record<string, string>> = {
    gen1: 'gent', gen2: 'gent', acc1: 'accs', acc2: 'accs',
    loc1: 'loct', loc2: 'loct', voct: 'nomn',
};

/** Разбирает строку тега на POS и множество граммем. */
function splitTag(raw: string): { pos: string; grammemes: Set<string> } {
    const parts = raw.replace(' ', ',').split(',');
    const grammemes = new Set(parts);
    return { pos: parts[0] ?? 'UNKN', grammemes };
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
    static readonly UNKNOWN = new Tag('UNKN');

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
