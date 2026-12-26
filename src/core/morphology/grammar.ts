/**
 * Грамматические проверки на основе морфологии (Слой A).
 *
 * Чистые функции: принимают текст и анализатор, возвращают список проблем с
 * диапазоном и вариантами исправления. Без Obsidian API.
 *
 * Реализовано:
 *   • согласование прилагательного с существительным (род/число/падеж);
 *   • согласование числительного с существительным (1 / 2–4 / 5+; цифры и слова);
 *   • согласование сказуемого (прошедшее время) с подлежащим (род/число);
 *   • пропущенная запятая перед союзами и относительными местоимениями.
 */

import type { MorphAnalyzer, Parse } from './analyzer';

/** Вид грамматической проблемы. */
export type GrammarKind =
    | 'agreement-adj-noun'
    | 'agreement-num-noun'
    | 'agreement-subject-predicate'
    | 'punctuation';

/** Найденная проблема. */
export interface GrammarIssue {
    from: number;
    to: number;
    kind: GrammarKind;
    /** i18n‑ключ сообщения. */
    messageKey: string;
    /** Параметры для сообщения. */
    params: Record<string, string>;
    /** Фрагмент текста, к которому относится проблема. */
    word: string;
    /** Варианты исправления (замена диапазона from..to). */
    replacements: string[];
}

interface Token {
    text: string;
    from: number;
    to: number;
    isWord: boolean;
    isSpace: boolean;
}

const TOKEN_RE = /[A-Za-zА-Яа-яЁё0-9\u00AD-]+|[ \t]+|\S/g;

/** Числительные словами → значение. */
const NUMERAL_WORDS: Readonly<Record<string, number>> = {
    ноль: 0, один: 1, одна: 1, одно: 1, одни: 1, два: 2, две: 2, три: 3, четыре: 4,
    пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10,
    одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15,
    шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19, двадцать: 20,
    тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70,
    восемьдесят: 80, девяносто: 90, сто: 100, двести: 200, триста: 300, четыреста: 400,
    пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900,
};

/** Сочинительные и подчинительные союзы, перед которыми ожидается запятая. */
const COMMA_CONJUNCTIONS = new Set([
    'а', 'но', 'однако', 'зато',
    'что', 'чтобы', 'если', 'хотя', 'когда', 'пока', 'поскольку', 'поэтому',
]);

/** Слова-«части» составных союзов: запятая ставится раньше, не перед ними. */
const MULTIWORD_CONJUNCTIONS = new Set(['потому', 'так', 'то', 'при', 'для', 'из', 'как', 'лишь', 'только']);

const CASES = ['nomn', 'gent', 'datv', 'accs', 'ablt', 'loct'] as const;
const GENDERS = ['masc', 'femn', 'neut'] as const;

/** Разбивает текст на слова, пробелы и одиночную пунктуацию. */
function tokenize(text: string): Token[] {
    const tokens: Token[] = [];
    for (const match of text.matchAll(TOKEN_RE)) {
        const t = match[0];
        const from = match.index ?? 0;
        tokens.push({
            text: t,
            from,
            to: from + t.length,
            isWord: /^[A-Za-zА-Яа-яЁё0-9\u00AD-]+$/.test(t),
            isSpace: /^[ \t]+$/.test(t),
        });
    }
    return tokens;
}

/** Все осмысленные разборы слова (или пусто). */
function parsesOf(morph: MorphAnalyzer, word: string): Parse[] {
    return morph.parse(word).filter((p) => p.tag.pos !== 'UNKN');
}

/** Есть ли разбор нужной части речи. */
function hasPos(parses: Parse[], pos: string): boolean {
    return parses.some((p) => p.tag.pos === pos);
}

/** Соседство двух слов: между ними только пробелы/табуляции. */
function adjacent(a: Token, b: Token, text: string): boolean {
    if (!a || !b) return false;
    const gap = text.slice(a.to, b.from);
    return gap.length > 0 && /^[ \t]+$/.test(gap);
}

// ─── Прилагательное ↔ существительное ───────────────────────────────

/** Согласуются ли прилагательное и существительное. */
function agrees(adj: Parse, noun: Parse): boolean {
    const a = adj.tag.grammemes;
    const n = noun.tag.grammemes;
    if (a.has('plur') || n.has('plur')) {
        if (a.has('plur') !== n.has('plur')) return false;
    } else if (a.has('sing') && n.has('sing')) {
        const aG = GENDERS.find((g) => a.has(g));
        const nG = GENDERS.find((g) => n.has(g));
        if (aG && nG && aG !== nG) return false;
    }
    const aCase = CASES.find((c) => a.has(c));
    const nCase = CASES.find((c) => n.has(c));
    if (aCase && nCase && aCase !== nCase) return false;
    return true;
}

/** Граммемы для склонения прилагательного под существительное. */
function agreeGrammemes(noun: Parse): Set<string> {
    const g = noun.tag.grammemes;
    const required = new Set<string>();
    for (const key of ['sing', 'plur', ...GENDERS, ...CASES]) {
        if (g.has(key)) required.add(key);
    }
    return required;
}

/** Проверка согласования прилагательного и существительного в именной группе. */
function checkAdjNoun(morph: MorphAnalyzer, text: string, tokens: Token[]): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    const words = tokens.filter((t) => t.isWord);

    for (let i = 0; i < words.length; i++) {
        const adjParses = parsesOf(morph, words[i].text);
        if (!hasPos(adjParses, 'ADJF') && !hasPos(adjParses, 'PRTF')) continue;

        const adjectives: Token[] = [words[i]];
        let j = i + 1;
        while (j < words.length && adjacent(words[j - 1], words[j], text)) {
            const p = parsesOf(morph, words[j].text);
            if (hasPos(p, 'ADJF') || hasPos(p, 'PRTF')) {
                adjectives.push(words[j]);
                j++;
                continue;
            }
            break;
        }
        if (j >= words.length || !adjacent(words[j - 1], words[j], text)) continue;

        const nounToken = words[j];
        const nounParses = parsesOf(morph, nounToken.text).filter((p) => p.tag.pos === 'NOUN');
        if (!nounParses.length) continue;

        for (const adjToken of adjectives) {
            const adjP = parsesOf(morph, adjToken.text).filter((p) => p.tag.pos === 'ADJF' || p.tag.pos === 'PRTF');
            const ok = adjP.some((a) => nounParses.some((n) => agrees(a, n)));
            if (ok) continue;

            const noun = nounParses[0];
            const required = agreeGrammemes(noun);
            const replacement = adjP
                .map((a) => morph.inflect(a, required)?.word)
                .find((w): w is string => Boolean(w) && w !== adjToken.text);

            issues.push({
                from: adjToken.from,
                to: adjToken.to,
                kind: 'agreement-adj-noun',
                messageKey: 'grammar.adjNoun',
                params: { adj: adjToken.text, noun: nounToken.text, expected: replacement ?? '—' },
                word: adjToken.text,
                replacements: replacement ? [replacement] : [],
            });
        }
    }
    return issues;
}

// ─── Числительное ↔ существительное ─────────────────────────────────

/** Значение числительного (цифрами или словом); null — не числительное/не тот контекст. */
function numeralValue(token: Token, morph: MorphAnalyzer): number | null {
    if (/^\d+$/.test(token.text)) return parseInt(token.text, 10);

    const value = NUMERAL_WORDS[token.text.toLowerCase()];
    if (value === undefined) return null;

    // Числительное словом: применяем только в немаркированном (им.) контексте.
    const parses = parsesOf(morph, token.text);
    const ok = parses.some((p) => p.tag.grammemes.has('nomn') || !CASES.some((c) => p.tag.grammemes.has(c)));
    return ok ? value : null;
}

/** Ожидаемые граммемы существительного при числительном `n`. */
function numeralNounGrammemes(n: number): Set<string> {
    if (n % 100 >= 11 && n % 100 <= 14) return new Set(['gent', 'plur']);
    const m = n % 10;
    if (m === 1) return new Set(['sing', 'nomn']);
    if (m >= 2 && m <= 4) return new Set(['sing', 'gent']);
    return new Set(['gent', 'plur']);
}

/** Проверка согласования числительного (цифрами или словом) и существительного. */
function checkNumeralNoun(morph: MorphAnalyzer, text: string, tokens: Token[]): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    const words = tokens.filter((t) => t.isWord);

    for (let i = 0; i + 1 < words.length; i++) {
        const numWord = words[i];
        const value = numeralValue(numWord, morph);
        if (value === null || value === 0) continue;

        const nounToken = words[i + 1];
        if (!adjacent(numWord, nounToken, text)) continue;

        const nounParses = parsesOf(morph, nounToken.text).filter((p) => p.tag.pos === 'NOUN');
        if (!nounParses.length) continue;

        // Только немаркированные (им./род.) контексты — меньше ложных срабатываний.
        const inScope = nounParses.some((p) => p.tag.grammemes.has('nomn') || p.tag.grammemes.has('gent'));
        if (!inScope) continue;

        const required = numeralNounGrammemes(value);
        const ok = nounParses.some((p) => [...required].every((g) => p.tag.grammemes.has(g)));
        if (ok) continue;

        const replacement = nounParses
            .map((p) => morph.inflect(p, required)?.word)
            .find((w): w is string => Boolean(w) && w !== nounToken.text);

        issues.push({
            from: numWord.from,
            to: nounToken.to,
            kind: 'agreement-num-noun',
            messageKey: 'grammar.numNoun',
            params: { num: numWord.text, noun: nounToken.text, expected: replacement ?? '—' },
            word: `${numWord.text} ${nounToken.text}`,
            replacements: replacement ? [`${numWord.text} ${replacement}`] : [],
        });
    }
    return issues;
}

// ─── Сказуемое ↔ подлежащее ─────────────────────────────────────────

/** Согласуется ли сказуемое (прош. время) с подлежащим. */
function predicateAgrees(subject: Parse, verb: Parse): boolean {
    const s = subject.tag.grammemes;
    const v = verb.tag.grammemes;
    if (s.has('plur')) return v.has('plur');
    if (s.has('sing')) {
        if (!v.has('sing')) return false;
        const sG = GENDERS.find((g) => s.has(g));
        const vG = GENDERS.find((g) => v.has(g));
        return !sG || !vG || sG === vG;
    }
    return true;
}

/** Проверка согласования сказуемого в прошедшем времени с подлежащим. */
function checkSubjectPredicate(morph: MorphAnalyzer, tokens: Token[]): GrammarIssue[] {
    const issues: GrammarIssue[] = [];

    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (!token.isWord) continue;

        const past = parsesOf(morph, token.text)
            .filter((p) => p.tag.pos === 'VERB' && p.tag.grammemes.has('past'));
        if (!past.length) continue;

        // Ищем ближайшее подлежащее (сущ./местоим. в им. падеже) в том же предложении.
        let subject: Parse[] | null = null;
        for (let k = i - 1; k >= 0; k--) {
            const tk = tokens[k];
            if (tk.isSpace) continue;
            if (/\n/.test(tk.text)) break;
            if (!tk.isWord) {
                if (/[.!?…;:]/.test(tk.text)) break;
                if (tk.text === ',') break; // запятая — вероятна однородность/обособление
                continue;
            }
            const p = parsesOf(morph, tk.text);
            if (p.some((x) => x.tag.pos === 'CONJ')) break;
            const nom = p.filter((x) => x.tag.pos === 'NPRO' && x.tag.grammemes.has('nomn'))
                .concat(p.filter((x) => x.tag.pos === 'NOUN' && x.tag.grammemes.has('nomn')));
            if (nom.length) {
                subject = nom;
                break;
            }
        }
        if (!subject) continue;

        if (subject.some((s) => past.some((v) => predicateAgrees(s, v)))) continue;

        const s = subject[0];
        const required = new Set<string>(['past']);
        if (s.tag.grammemes.has('plur')) required.add('plur');
        else {
            required.add('sing');
            const g = GENDERS.find((x) => s.tag.grammemes.has(x));
            if (g) required.add(g);
        }

        const replacement = past
            .map((v) => morph.inflect(v, required)?.word)
            .find((w): w is string => Boolean(w) && w !== token.text);
        if (!replacement) continue;

        issues.push({
            from: token.from,
            to: token.to,
            kind: 'agreement-subject-predicate',
            messageKey: 'grammar.subjectPredicate',
            params: { verb: token.text, expected: replacement },
            word: token.text,
            replacements: [replacement],
        });
    }
    return issues;
}

// ─── Пунктуация: запятая перед союзом ───────────────────────────────

/** Является ли токен союзом/относительным местоимением, требующим запятой. */
function isCommaCandidate(token: Token, parses: Parse[]): string | null {
    const lower = token.text.toLowerCase();
    if (COMMA_CONJUNCTIONS.has(lower) && hasPos(parses, 'CONJ')) return lower;
    // Относительное местоимение «который …».
    for (const p of parses) {
        if (p.tag.grammemes.has('Apro') && p.normalForm.toLowerCase().startsWith('котор')) {
            return p.normalForm.toLowerCase();
        }
    }
    return null;
}

/** Проверка пропущенной запятой перед союзами/относительными местоимениями. */
function checkCommaBeforeConjunction(morph: MorphAnalyzer, tokens: Token[]): GrammarIssue[] {
    const issues: GrammarIssue[] = [];

    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (!token.isWord) continue;

        const parses = morph.parse(token.text);
        if (!isCommaCandidate(token, parses)) continue;

        let prev = i - 1;
        while (prev >= 0 && tokens[prev].isSpace) prev--;
        if (prev < 0) continue;

        const prevToken = tokens[prev];
        const gap = tokens.slice(prev + 1, i).map((t) => t.text).join('');

        // Уже есть пунктуация/начало предложения/перенос строки.
        if (/[.,;:!?…—–\-«„(“"']$/.test(prevToken.text)) continue;
        if (/\n/.test(gap)) continue;
        if (!prevToken.isWord) continue;

        const prevLower = prevToken.text.toLowerCase();
        if (MULTIWORD_CONJUNCTIONS.has(prevLower)) continue;

        const prevParses = morph.parse(prevToken.text);
        if (hasPos(prevParses, 'CONJ')) continue;

        issues.push({
            from: prevToken.to,
            to: token.from,
            kind: 'punctuation',
            messageKey: 'grammar.commaBefore',
            params: { conj: token.text },
            word: token.text,
            replacements: [', '],
        });
    }
    return issues;
}

/** Запускает все грамматические проверки и возвращает проблемы по порядку. */
export function checkGrammar(
    morph: MorphAnalyzer,
    text: string,
    ignored?: ReadonlySet<string>,
    rules?: Partial<Record<GrammarKind, boolean>>,
): GrammarIssue[] {
    const tokens = tokenize(text);
    const issues = [
        ...checkAdjNoun(morph, text, tokens),
        ...checkNumeralNoun(morph, text, tokens),
        ...checkSubjectPredicate(morph, tokens),
        ...checkCommaBeforeConjunction(morph, tokens),
    ];
    // Убираем наложения (одна и та же позиция — одно сообщение).
    const seen = new Set<string>();
    const result: GrammarIssue[] = [];
    for (const issue of issues.sort((a, b) => a.from - b.from || a.to - b.to)) {
        const key = `${issue.from}:${issue.to}:${issue.kind}`;
        if (seen.has(key)) continue;
        seen.add(key);
        // Отключённое правило.
        if (rules && rules[issue.kind] === false) continue;
        // Словарь исключений: пропускаем проблемы по «слову» (без учёта регистра).
        if (ignored?.has(issue.word.toLowerCase())) continue;
        result.push(issue);
    }
    return result;
}
