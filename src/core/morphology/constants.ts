/**
 * Константы морфологического движка (Слой A).
 *
 * Единое место для неизменяемых данных и параметров алгоритмов морфологии:
 * предсказание, теги OpenCorpora, окончания, формат DAWG и грамматические
 * правила. Модули морфологии импортируют их отсюда; модуль не зависит от
 * Obsidian API.
 *
 * .. module:: core.morphology.constants
 *    :synopsis: Константы морфологии (предсказание, теги, окончания, DAWG, грамматика).
 */

// ─── Тег OpenCorpora ────────────────────────────────────────────────

/** Часть речи «неизвестно» (тег без разбора). */
export const UNKNOWN_POS = 'UNKN';

/** Части речи (первая граммема тега). */
export const PARTS_OF_SPEECH: ReadonlySet<string> = new Set([
    'NOUN', 'ADJF', 'ADJS', 'COMP', 'VERB', 'INFN', 'PRTF', 'PRTS', 'GRND',
    'NUMR', 'ADVB', 'NPRO', 'PRED', 'PREP', 'CONJ', 'PRCL', 'INTJ',
]);

/** Граммемы, делающие тег «непродуктивным» (для предсказания). */
export const NON_PRODUCTIVE_GRAMMEMES: ReadonlySet<string> = new Set([
    'NUMR', 'NPRO', 'PRED', 'PREP', 'CONJ', 'PRCL', 'INTJ', 'Apro',
]);

/** Редкие падежи → обычные. */
export const RARE_CASES: Readonly<Record<string, string>> = {
    gen1: 'gent', gen2: 'gent', acc1: 'accs', acc2: 'accs',
    loc1: 'loct', loc2: 'loct', voct: 'nomn',
};

// ─── Предсказание неизвестных слов ──────────────────────────────────

/** Приоритет частей речи при предсказании (выше — предпочтительнее). */
export const POS_PRIORITY: Readonly<Record<string, number>> = {
    NOUN: 40, ADJF: 35, VERB: 30, INFN: 25, PRTF: 20, PRTS: 18,
    ADJS: 16, COMP: 15, GRND: 12, ADVB: 10, NUMR: 8,
};

/** Оценка уверенности предсказанного разбора. */
export const PREDICTION_SCORE = 0.5;

/** Оценка уверенности «неизвестного» разбора. */
export const UNKNOWN_SCORE = 0.3;

/** Минимальная длина слова для предсказания. */
export const MIN_WORD_LENGTH = 4;

/** Окончания для эвристики предсказания (длина, от длинных к коротким). */
export const PREDICTION_LENGTHS: readonly number[] = [4, 3, 2];

/** «Стволы»-пробы для поиска известного слова с тем же окончанием. */
export const PROBE_STEMS: readonly string[] = [
    'к', 'м', 'п', 'т', 'л', 'н', 'р', 'с', 'в', 'д', 'б', 'г', 'з', 'ж', 'х',
    'о', 'а', 'и', 'е', 'ы', 'у', 'я', 'ю', 'э', 'ё',
];

// ─── Окончания и части речи ─────────────────────────────────────────

/** Характерные окончания прилагательных. */
export const ADJECTIVE_ENDINGS: readonly string[] = [
    'ый', 'ий', 'ое', 'ее', 'ая', 'яя', 'ые', 'ие',
    'ого', 'его', 'ому', 'ему', 'ым', 'им', 'ых', 'их', 'ыми', 'ими',
];

/** Характерные окончания глаголов. */
export const VERB_ENDINGS: readonly string[] = [
    'ть', 'ться', 'ти', 'чь', 'ешь', 'ишь', 'ется', 'ится',
    'вший', 'ющий', 'емый', 'имый', 'нный', 'вши',
];

/** Множества сильных окончаний (для быстрых проверок). */
export const ADJECTIVE_ENDINGS_SET: ReadonlySet<string> = new Set(ADJECTIVE_ENDINGS);
export const VERB_ENDINGS_SET: ReadonlySet<string> = new Set(VERB_ENDINGS);

// ─── Формат DAWG (darts-clone) ──────────────────────────────────────

/** Маска младших 32 бит (эмуляция uint32). */
export const PRECISION_MASK = 0xffffffff;

/** Бит «значение — лист» (конец ключа). */
export const IS_LEAF_BIT = 0x80000000;

/** Бит «у unit есть лист». */
export const HAS_LEAF_BIT = 0x100;

/** Бит расширения смещения. */
export const EXTENSION_BIT = 0x200;

/** Разделитель «ключ → payload» в DAWG (record‑формат pymorphy2). */
export const PAYLOAD_SEPARATOR = 0x01;

/** Алфавит base64 (payload‑записи DAWG). */
export const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Таблица base64: код символа → значение (для декодирования payload). */
export const BASE64_LOOKUP: Int16Array = (() => {
    const lookup = new Int16Array(256).fill(-1);
    for (let i = 0; i < BASE64_ALPHABET.length; i++) lookup[BASE64_ALPHABET.charCodeAt(i)] = i;
    return lookup;
})();

/** Код символа base64-выравнивания (`=`). */
export const BASE64_PADDING = 0x3d;

// ─── Грамматические проверки ────────────────────────────────────────

/** Регулярное выражение токенизации предложения (слова, пробелы, пунктуация). */
export const GRAMMAR_TOKEN_RE = /[A-Za-zА-Яа-яЁё0-9\u00AD-]+|[ \t]+|\S/g;

/** Числительные словами → значение. */
export const NUMERAL_WORDS: Readonly<Record<string, number>> = {
    ноль: 0, один: 1, одна: 1, одно: 1, одни: 1, два: 2, две: 2, три: 3, четыре: 4,
    пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10,
    одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15,
    шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19, двадцать: 20,
    тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70,
    восемьдесят: 80, девяносто: 90, сто: 100, двести: 200, триста: 300, четыреста: 400,
    пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900,
};

/** Сочинительные и подчинительные союзы, перед которыми ожидается запятая. */
export const COMMA_CONJUNCTIONS: ReadonlySet<string> = new Set([
    'а', 'но', 'однако', 'зато',
    'что', 'чтобы', 'если', 'хотя', 'когда', 'пока', 'поскольку', 'поэтому',
]);

/** Слова-«части» составных союзов: запятая ставится раньше, не перед ними. */
export const MULTIWORD_CONJUNCTIONS: ReadonlySet<string> = new Set([
    'потому', 'так', 'то', 'при', 'для', 'из', 'как', 'лишь', 'только',
]);

/** Падежи в порядке проверки согласования. */
export const CASE_GRAMMEMES: readonly string[] = ['nomn', 'gent', 'datv', 'accs', 'ablt', 'loct'];

/** Роды. */
export const GENDER_GRAMMEMES: readonly string[] = ['masc', 'femn', 'neut'];
