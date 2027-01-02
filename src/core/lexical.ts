/**
 * Лексические проверки: устойчивые сочетания и типовые ошибки словоупотребления.
 *
 * Чистые функции: принимают текст, возвращают проблемы с диапазоном и заменой.
 * Сопоставление — по последовательностям слов (регистр не важен, между словами
 * только пробелы). Без Obsidian API.
 *
 * Реализовано:
 *   • плеоназмы/тавтология («более лучший» → «лучший», «памятный сувенир»);
 *   • типовые ошибки: «ложить» → «класть», «ихний» → «их», «сколько время» →
 *     «сколько времени».
 *
 * Не реализовано намеренно (высокий риск ложных без синтаксиса): «ться/тся»,
 * «не/ни», «в течение/в течении».
 */

import { iterateWords, normalizeForLookup } from './tokenizer';

/** Идентификаторы лексических проверок. */
export type LexicalIssueId = 'pleonasm' | 'word-choice';

/** Найденная лексическая проблема. */
export interface LexicalIssue {
    from: number;
    to: number;
    id: LexicalIssueId;
    /** i18n‑ключ сообщения. */
    messageKey: string;
    /** Параметры для сообщения. */
    params: Record<string, string>;
    /** Замена диапазона `from..to`. */
    replacement: string;
}

/** Одно правило: последовательность слов (в нижнем регистре) → замена. */
interface LexRule {
    words: readonly string[];
    replacement: string;
    id: LexicalIssueId;
}

/** Правила (ключевые слова — в нижнем регистре). */
const RULES: readonly LexRule[] = [
    // ── Плеоназмы ───────────────────────────────────────────────────
    ...multi([
        ['более', 'лучший', 'лучший'],
        ['более', 'лучшая', 'лучшая'],
        ['более', 'лучшее', 'лучшее'],
        ['более', 'лучшие', 'лучшие'],
        ['самый', 'лучший', 'лучший'],
        ['самая', 'лучшая', 'лучшая'],
        ['самое', 'лучшее', 'лучшее'],
        ['самые', 'лучшие', 'лучшие'],
        ['более', 'оптимальный', 'оптимальный'],
        ['более', 'оптимальная', 'оптимальная'],
        ['более', 'оптимальное', 'оптимальное'],
        ['более', 'оптимальные', 'оптимальные'],
        ['самый', 'оптимальный', 'оптимальный'],
        ['самая', 'оптимальная', 'оптимальная'],
        ['подняться', 'вверх', 'подняться'],
        ['подниматься', 'вверх', 'подниматься'],
        ['спуститься', 'вниз', 'спуститься'],
        ['спускаться', 'вниз', 'спускаться'],
        ['вернулся', 'обратно', 'вернулся'],
        ['вернулась', 'обратно', 'вернулась'],
        ['вернуться', 'обратно', 'вернуться'],
        ['упал', 'вниз', 'упал'],
        ['упала', 'вниз', 'упала'],
        ['памятный', 'сувенир', 'сувенир'],
        ['первая', 'премьера', 'премьера'],
        ['свободная', 'вакансия', 'вакансия'],
        ['свободные', 'вакансии', 'вакансии'],
        ['главный', 'приоритет', 'приоритет'],
        ['жестикулировал', 'руками', 'жестикулировал'],
        ['жестикулировать', 'руками', 'жестикулировать'],
        ['мемориальный', 'памятник', 'памятник'],
        ['хронометраж', 'времени', 'хронометраж'],
        ['наиболее', 'оптимальный', 'оптимальный'],
        ['самый', 'минимальный', 'минимальный'],
        ['самый', 'максимальный', 'максимальный'],
        ['более', 'предпочтительный', 'предпочтительный'],
        ['наиболее', 'предпочтительный', 'предпочтительный'],
        ['самый', 'главный', 'главный'],
        ['самая', 'главная', 'главная'],
        ['самый', 'наилучший', 'наилучший'],
        ['очень', 'прекрасно', 'прекрасно'],
        ['главная', 'суть', 'суть'],
        ['народный', 'фольклор', 'фольклор'],
        ['первый', 'дебют', 'дебют'],
        ['прейскурант', 'цен', 'прейскурант'],
        ['прогресс', 'вперёд', 'прогресс'],
        ['период', 'времени', 'период'],
        ['биография', 'жизни', 'биография'],
        ['моя', 'автобиография', 'автобиография'],
        ['возвращаться', 'обратно', 'возвращаться'],
        ['отступить', 'назад', 'отступить'],
        ['ошибочное', 'заблуждение', 'заблуждение'],
        ['взаимное', 'сотрудничество', 'сотрудничество'],
    ]),
    // ── Типовые ошибки словоупотребления ────────────────────────────
    ...words([
        ['ложить', 'класть'], ['ложу', 'кладу'], ['ложишь', 'кладёшь'],
        ['ложит', 'кладёт'], ['ложим', 'кладём'], ['ложите', 'кладёте'],
        ['ложат', 'кладут'], ['ложил', 'клал'], ['ложила', 'клала'],
        ['ложило', 'клало'], ['ложили', 'клали'], ['ложи', 'клади'],
        ['ихний', 'их'], ['ихняя', 'их'], ['ихнее', 'их'], ['ихние', 'их'],
        ['евонный', 'его'], ['ейный', 'её'], ['нету', 'нет'],
    ]),
    // Многословные, но это выбор слова, а не плеоназм.
    { words: ['сколько', 'время'], replacement: 'сколько времени', id: 'word-choice' },
    // Управление: лишний предлог «за» при «оплатить» (ср. «заплатить за»).
    { words: ['оплатить', 'за'], replacement: 'оплатить', id: 'word-choice' },
    { words: ['оплачивать', 'за'], replacement: 'оплачивать', id: 'word-choice' },
    // Коллокации: «играть значение» → «играть роль»; «представлять из себя» → «представлять собой».
    { words: ['играть', 'значение'], replacement: 'играть роль', id: 'word-choice' },
    { words: ['играет', 'значение'], replacement: 'играет роль', id: 'word-choice' },
    { words: ['играл', 'значение'], replacement: 'играл роль', id: 'word-choice' },
    { words: ['играют', 'значение'], replacement: 'играют роль', id: 'word-choice' },
    { words: ['представлять', 'из', 'себя'], replacement: 'представлять собой', id: 'word-choice' },
    { words: ['представляет', 'из', 'себя'], replacement: 'представляет собой', id: 'word-choice' },
    // «иметь роль» → «играть роль» (управление/коллокация).
    { words: ['иметь', 'роль'], replacement: 'играть роль', id: 'word-choice' },
    { words: ['имеет', 'роль'], replacement: 'играет роль', id: 'word-choice' },
    { words: ['имел', 'роль'], replacement: 'играл роль', id: 'word-choice' },
    { words: ['имеют', 'роль'], replacement: 'играют роль', id: 'word-choice' },
    { words: ['делать', 'роль'], replacement: 'играть роль', id: 'word-choice' },
    { words: ['делает', 'роль'], replacement: 'играет роль', id: 'word-choice' },
];

/** Собирает правила-плеоназмы из троек «два слова + замена». */
function multi(triples: ReadonlyArray<readonly [string, string, string]>): LexRule[] {
    return triples.map(([a, b, replacement]) => ({ words: [a, b], replacement, id: 'pleonasm' as const }));
}

/** Собирает правила-замены одиночных слов из пар «слово + замена». */
function words(pairs: ReadonlyArray<readonly [string, string]>): LexRule[] {
    return pairs.map(([word, replacement]) => ({ words: [word], replacement, id: 'word-choice' as const }));
}

/**
 * Запускает лексические проверки и возвращает проблемы (слева направо).
 *
 * :param rules: Отключённые категории (`false`); отсутствующие — включены.
 */
export function checkLexical(
    text: string,
    rules?: Partial<Record<LexicalIssueId, boolean>>,
): LexicalIssue[] {
    if (!text) return [];
    const tokens: Array<{ raw: string; lower: string; from: number; to: number }> = [];
    iterateWords(text, (raw, from, to) => {
        tokens.push({ raw, lower: normalizeForLookup(raw).toLowerCase(), from, to });
    });

    const issues: LexicalIssue[] = [];
    let i = 0;
    while (i < tokens.length) {
        const match = matchRule(tokens, i, text, rules);
        if (match) {
            issues.push(match.issue);
            i += match.length;
        } else {
            i++;
        }
    }
    return issues;
}

/** Пробует применить любое правило, начиная со слова `i`. */
function matchRule(
    tokens: ReadonlyArray<{ raw: string; lower: string; from: number; to: number }>,
    i: number,
    text: string,
    rules: Partial<Record<LexicalIssueId, boolean>> | undefined,
): { issue: LexicalIssue; length: number } | null {
    for (const r of RULES) {
        if (rules?.[r.id] === false) continue;
        if (i + r.words.length > tokens.length) continue;
        if (!matchesAt(tokens, i, r.words, text)) continue;
        const first = tokens[i];
        const last = tokens[i + r.words.length - 1];
        return {
            length: r.words.length,
            issue: {
                from: first.from,
                to: last.to,
                id: r.id,
                messageKey: r.id === 'pleonasm' ? 'lexical.pleonasm' : 'lexical.wordChoice',
                params: { word: text.slice(first.from, last.to), expected: r.replacement },
                replacement: matchCase(first.raw, r.replacement),
            },
        };
    }
    return null;
}

/** Совпадает ли правило со словами начиная с `i` (между словами — пробелы). */
function matchesAt(
    tokens: ReadonlyArray<{ lower: string; from: number; to: number }>,
    i: number,
    expected: readonly string[],
    text: string,
): boolean {
    for (let k = 0; k < expected.length; k++) {
        if (tokens[i + k].lower !== expected[k]) return false;
        if (k > 0 && !/^[ \t]+$/.test(text.slice(tokens[i + k - 1].to, tokens[i + k].from))) {
            return false;
        }
    }
    return true;
}

/** Приводит регистр замены к регистру образца (первое слово). */
function matchCase(original: string, replacement: string): string {
    if (!replacement) return replacement;
    if (original === original.toUpperCase() && original !== original.toLowerCase()) {
        return replacement.toUpperCase();
    }
    const first = original.charAt(0);
    if (first === first.toUpperCase() && first !== first.toLowerCase()) {
        return replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }
    return replacement;
}
