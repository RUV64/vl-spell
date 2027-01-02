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
import {
    CASE_GRAMMEMES,
    COLON_TRIGGERS,
    COMMA_CONJUNCTIONS,
    GENDER_GRAMMEMES,
    GERUND_STOPWORDS,
    GOVERNMENT_RULES,
    GRAMMAR_TOKEN_RE,
    INTRODUCTORY_WORDS,
    INTRODUCTORY_WORDS_MID,
    MULTIWORD_CONJUNCTIONS,
    NUMERAL_WORDS,
    PREPOSITION_CASE,
    TSYA_TRIGGERS,
    UNKNOWN_POS,
    WORD_TOKEN_RE,
} from './constants';
import { matchCase } from './case';

/** Вид грамматической проблемы. */
export type GrammarKind =
    | 'agreement-adj-noun'
    | 'agreement-num-noun'
    | 'agreement-prep-noun'
    | 'agreement-subject-predicate'
    | 'punctuation'
    | 'punctuation-introductory'
    | 'punctuation-gerund'
    | 'punctuation-homogeneous'
    | 'punctuation-participle'
    | 'punctuation-address'
    | 'punctuation-dash'
    | 'punctuation-colon'
    | 'verb-tsya'
    | 'government';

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

/** Разбивает текст на слова, пробелы и одиночную пунктуацию. */
function tokenize(text: string): Token[] {
    const tokens: Token[] = [];
    for (const match of text.matchAll(GRAMMAR_TOKEN_RE)) {
        const t = match[0];
        const from = match.index ?? 0;
        tokens.push({
            text: t,
            from,
            to: from + t.length,
            isWord: WORD_TOKEN_RE.test(t),
            isSpace: /^[ \t]+$/.test(t),
        });
    }
    return tokens;
}

/** Все осмысленные разборы слова (или пусто). */
function parsesOf(morph: MorphAnalyzer, word: string): Parse[] {
    return morph.parse(word).filter((p) => p.tag.pos !== UNKNOWN_POS);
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
        const aG = GENDER_GRAMMEMES.find((g) => a.has(g));
        const nG = GENDER_GRAMMEMES.find((g) => n.has(g));
        if (aG && nG && aG !== nG) return false;
    }
    const aCase = CASE_GRAMMEMES.find((c) => a.has(c));
    const nCase = CASE_GRAMMEMES.find((c) => n.has(c));
    if (aCase && nCase && aCase !== nCase) return false;
    return true;
}

/** Граммемы для склонения прилагательного под существительное. */
function agreeGrammemes(noun: Parse): Set<string> {
    const g = noun.tag.grammemes;
    const required = new Set<string>();
    for (const key of ['sing', 'plur', ...GENDER_GRAMMEMES, ...CASE_GRAMMEMES]) {
        if (g.has(key)) required.add(key);
    }
    return required;
}

/** Проверка согласования прилагательного и существительного в именной группе. */
function checkAdjNoun(morph: MorphAnalyzer, text: string, tokens: Token[]): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    const words = tokens.filter((t) => t.isWord);

    for (let i = 0; i < words.length; i++) {
        // Учитываем только полные прилагательные: причастия обособляются
        // отдельным правилом (`punctuation-participle`), иначе «читающий книгу»
        // ошибочно согласовывалось бы с «книгу».
        const adjParses = parsesOf(morph, words[i].text);
        if (!hasPos(adjParses, 'ADJF')) continue;

        const adjectives: Token[] = [words[i]];
        let j = i + 1;
        while (j < words.length && adjacent(words[j - 1], words[j], text)) {
            const p = parsesOf(morph, words[j].text);
            if (hasPos(p, 'ADJF')) {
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
            const adjP = parsesOf(morph, adjToken.text).filter((p) => p.tag.pos === 'ADJF');
            const ok = adjP.some((a) => nounParses.some((n) => agrees(a, n)));
            if (ok) continue;

            // Указательное «это» — местоимение («это материал»), а не прилагательное.
            if (adjToken.text.toLowerCase() === 'это') continue;

            const noun = nounParses[0];
            const required = agreeGrammemes(noun);
            const forms = adjP.map((a) => morph.inflect(a, required)?.word);

            // Форма уже совпадает по написанию с ожидаемой (например, род. падеж
            // м./ср. рода у прилагательных омонимичен) — согласование есть.
            if (forms.includes(adjToken.text)) continue;

            const replacement = forms.find((w): w is string => Boolean(w) && w !== adjToken.text);
            const cased = replacement ? matchCase(adjToken.text, replacement) : undefined;

            issues.push({
                from: adjToken.from,
                to: adjToken.to,
                kind: 'agreement-adj-noun',
                messageKey: 'grammar.adjNoun',
                params: { adj: adjToken.text, noun: nounToken.text, expected: cased ?? '—' },
                word: adjToken.text,
                replacements: cased ? [cased] : [],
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
    const ok = parses.some((p) => p.tag.grammemes.has('nomn') || !CASE_GRAMMEMES.some((c) => p.tag.grammemes.has(c)));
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
        const cased = replacement ? matchCase(nounToken.text, replacement) : undefined;

        issues.push({
            from: numWord.from,
            to: nounToken.to,
            kind: 'agreement-num-noun',
            messageKey: 'grammar.numNoun',
            params: { num: numWord.text, noun: nounToken.text, expected: cased ?? '—' },
            word: `${numWord.text} ${nounToken.text}`,
            replacements: cased ? [`${numWord.text} ${cased}`] : [],
        });
    }
    return issues;
}

// ─── Предлог ↔ существительное (управление падежом) ─────────────────

/** Склоняет существительное в требуемый падеж, сохраняя число (и род). */
function inflectToCase(morph: MorphAnalyzer, noun: Parse, requiredCase: string): Parse | null {
    const required = new Set<string>([requiredCase]);
    const g = noun.tag.grammemes;
    if (g.has('plur')) required.add('plur');
    else if (g.has('sing')) {
        required.add('sing');
        const gender = GENDER_GRAMMEMES.find((x) => g.has(x));
        if (gender) required.add(gender);
    }
    return morph.inflect(noun, required);
}

/** Склеивает замены, сохраняя исходные промежутки между словами. */
function joinWithGaps(text: string, tokens: Token[], replacements: string[]): string {
    let out = replacements[0];
    for (let k = 1; k < tokens.length; k++) {
        out += text.slice(tokens[k - 1].to, tokens[k].from) + replacements[k];
    }
    return out;
}

/**
 * Падеж существительного (с прилагательными) после предлога.
 *
 * Ловит «без красивый дом» → «без красивого дома», «к новый дом» →
 * «к новому дому». Учитываются только однозначные предлоги
 * (:data:`constants.PREPOSITION_CASE`), а неизменяемые слова и местоимения
 * пропускаются — поэтому ложные срабатывания редки.
 */
function checkPrepositionCase(morph: MorphAnalyzer, text: string, tokens: Token[]): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    const words = tokens.filter((t) => t.isWord);

    for (let i = 0; i + 1 < words.length; i++) {
        const prepToken = words[i];
        const required = PREPOSITION_CASE[prepToken.text.toLowerCase()];
        if (required === undefined) continue;
        if (!hasPos(parsesOf(morph, prepToken.text), 'PREP')) continue;
        if (!adjacent(prepToken, words[i + 1], text)) continue;

        // Собираем «прилагательное* существительное», идущее сразу за предлогом.
        const modifiers: Token[] = [];
        let j = i + 1;
        while (j < words.length) {
            if (j > i + 1 && !adjacent(words[j - 1], words[j], text)) {
                j = words.length; // разрыв (запятая/перенос) — именной группы нет
                break;
            }
            const p = parsesOf(morph, words[j].text);
            if (hasPos(p, 'NOUN')) break;
            if (hasPos(p, 'ADJF') || hasPos(p, 'PRTF') || hasPos(p, 'NPRO')) {
                modifiers.push(words[j]);
                j++;
                continue;
            }
            j = words.length; // не именная группа — выходим
            break;
        }
        if (j >= words.length) continue;

        const nounToken = words[j];
        const nounParses = parsesOf(morph, nounToken.text).filter((p) => p.tag.pos === 'NOUN');
        // Склоняемые формы: у неизменяемых слов падежа в теге нет.
        const cased = nounParses.filter((p) => CASE_GRAMMEMES.some((c) => p.tag.grammemes.has(c)));
        if (!cased.length) continue;
        // Падеж уже подходит предлогу.
        if (cased.some((p) => p.tag.grammemes.has(required))) continue;

        const newNoun = inflectToCase(morph, cased[0], required);
        if (!newNoun || newNoun.word === nounToken.text) continue;

        const phrase = [...modifiers, nounToken];
        const requiredAdj = agreeGrammemes(newNoun);
        const replacements = phrase.map((token, idx) => {
            if (idx === phrase.length - 1) return matchCase(token.text, newNoun.word);
            const forms = parsesOf(morph, token.text)
                .filter((p) => p.tag.pos === 'ADJF' || p.tag.pos === 'PRTF' || p.tag.pos === 'NPRO')
                .map((a) => morph.inflect(a, requiredAdj)?.word)
                .filter((w): w is string => Boolean(w) && w !== token.text);
            return forms.length ? matchCase(token.text, forms[0]) : token.text;
        });
        const expected = joinWithGaps(text, phrase, replacements);
        const fragment = text.slice(phrase[0].from, nounToken.to);

        issues.push({
            from: phrase[0].from,
            to: nounToken.to,
            kind: 'agreement-prep-noun',
            messageKey: 'grammar.prepNoun',
            params: { prep: prepToken.text, word: fragment, expected },
            word: fragment,
            replacements: [expected],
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
        const sG = GENDER_GRAMMEMES.find((g) => s.has(g));
        const vG = GENDER_GRAMMEMES.find((g) => v.has(g));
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
            const g = GENDER_GRAMMEMES.find((x) => s.tag.grammemes.has(x));
            if (g) required.add(g);
        }

        const replacement = past
            .map((v) => morph.inflect(v, required)?.word)
            .find((w): w is string => Boolean(w) && w !== token.text);
        if (!replacement) continue;
        const cased = matchCase(token.text, replacement);

        issues.push({
            from: token.from,
            to: token.to,
            kind: 'agreement-subject-predicate',
            messageKey: 'grammar.subjectPredicate',
            params: { verb: token.text, expected: cased },
            word: token.text,
            replacements: [cased],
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

// ─── Пунктуация: запятая после вводного слова ───────────────────────

/** Индекс предыдущего не-пробельного токена (или -1). */
function prevMeaningfulIndex(tokens: Token[], i: number): number {
    for (let k = i - 1; k >= 0; k--) if (!tokens[k].isSpace) return k;
    return -1;
}

/** Индекс следующего не-пробельного токена (или -1). */
function nextMeaningfulIndex(tokens: Token[], i: number): number {
    for (let k = i + 1; k < tokens.length; k++) if (!tokens[k].isSpace) return k;
    return -1;
}

/** Индекс последнего не-пробельного токена (или -1). */
function lastMeaningfulIndex(tokens: Token[]): number {
    for (let k = tokens.length - 1; k >= 0; k--) if (!tokens[k].isSpace) return k;
    return -1;
}

/** Только пробелы/табуляции между токенами (без переноса строки). */
function spaceGap(text: string, a: Token, b: Token): boolean {
    return /^[ \t]+$/.test(text.slice(a.to, b.from));
}

/** Является ли токен началом предложения (нет предыдущего токена или ``.!?…``). */
function atSentenceStart(tokens: Token[], i: number): boolean {
    const p = prevMeaningfulIndex(tokens, i);
    if (p < 0) return true;
    return /[.!?…]/.test(tokens[p].text);
}

/** Проблема «вводное слово без запятой». */
function introIssue(from: number, to: number, word: string, replacement: string): GrammarIssue {
    return {
        from,
        to,
        kind: 'punctuation-introductory',
        messageKey: 'grammar.introductory',
        params: { word },
        word,
        replacements: [replacement],
    };
}

/**
 * Запятые вокруг вводного слова: в начале предложения — после слова
 * («Итак, …»), в середине — с двух сторон («Он, кстати, ушёл»).
 *
 * Учитываются только однозначно вводные слова — это исключает ложные
 * срабатывания на союзах и наречиях.
 */
function checkIntroductory(tokens: Token[], text: string): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (!token.isWord) continue;
        const lower = token.text.toLowerCase();

        if (atSentenceStart(tokens, i)) {
            if (!INTRODUCTORY_WORDS.has(lower)) continue;
            const next = nextMeaningfulIndex(tokens, i);
            if (next < 0 || !tokens[next].isWord) continue; // уже запятая/тире/конец
            if (!spaceGap(text, token, tokens[next])) continue;
            issues.push(introIssue(token.to, tokens[next].from, token.text, ', '));
            continue;
        }

        if (!INTRODUCTORY_WORDS_MID.has(lower)) continue;
        const mid = midIntroIssue(tokens, text, i);
        if (mid) issues.push(mid);
    }
    return issues;
}

/** Проблема для вводного слова в середине фразы (одна или две запятые). */
function midIntroIssue(tokens: Token[], text: string, i: number): GrammarIssue | null {
    const token = tokens[i];
    const p = prevMeaningfulIndex(tokens, i);
    const n = nextMeaningfulIndex(tokens, i);
    if (p < 0 || n < 0) return null;

    const prevIsComma = tokens[p].text === ',';
    const nextIsComma = tokens[n].text === ',';
    if (prevIsComma && nextIsComma) return null; // уже выделено

    const prevWord = prevIsComma ? prevMeaningfulIndex(tokens, p) : p;
    const nextWord = nextIsComma ? nextMeaningfulIndex(tokens, n) : n;
    if (prevWord < 0 || nextWord < 0) return null;
    if (!tokens[prevWord].isWord || !tokens[nextWord].isWord) return null;

    if (!prevIsComma && !spaceGap(text, tokens[prevWord], token)) return null;
    if (!nextIsComma && !spaceGap(text, token, tokens[nextWord])) return null;

    if (!prevIsComma && !nextIsComma) {
        return introIssue(
            tokens[prevWord].to,
            tokens[nextWord].from,
            token.text,
            `, ${token.text}, `,
        );
    }
    if (prevIsComma) {
        return introIssue(token.to, tokens[nextWord].from, token.text, ', ');
    }
    return introIssue(tokens[prevWord].to, token.from, token.text, ', ');
}

/** Части речи, между которыми распознаётся повторяющийся союз «и». */
const HOMOGENEOUS_POS: readonly string[] = ['ADJF', 'NOUN', 'VERB'];

/**
 * Запятая перед повторяющимся союзом «и» между однородными членами
 * («и красный и зелёный» → «и красный, и зелёный»).
 *
 * Однородность подтверждается одинаковой частью речи с двух сторон —
 * это исключает ложные срабатывания на союзе между частями предложения.
 */
function checkHomogeneous(morph: MorphAnalyzer, tokens: Token[], text: string): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (!token.isWord || token.text.toLowerCase() !== 'и') continue;
        if (!hasPos(parsesOf(morph, token.text), 'CONJ')) continue;

        const w1 = prevMeaningfulIndex(tokens, i);
        if (w1 < 0 || !tokens[w1].isWord || !spaceGap(text, tokens[w1], token)) continue;
        const w1Pos = HOMOGENEOUS_POS.find((p) => hasPos(parsesOf(morph, tokens[w1].text), p));
        if (!w1Pos) continue;

        const w2 = nextMeaningfulIndex(tokens, i);
        if (w2 < 0 || !tokens[w2].isWord || !spaceGap(text, token, tokens[w2])) continue;
        if (!hasPos(parsesOf(morph, tokens[w2].text), w1Pos)) continue;

        // Перед W1 — снова союз «и» (повтор), без запятой между.
        const first = prevMeaningfulIndex(tokens, w1);
        if (first < 0 || !tokens[first].isWord) continue;
        if (tokens[first].text.toLowerCase() !== 'и') continue;
        if (!hasPos(parsesOf(morph, tokens[first].text), 'CONJ')) continue;
        if (!spaceGap(text, tokens[first], tokens[w1])) continue;

        issues.push({
            from: tokens[w1].to,
            to: token.from,
            kind: 'punctuation-homogeneous',
            messageKey: 'grammar.homogeneous',
            params: { word: token.text },
            word: token.text,
            replacements: [', '],
        });
    }
    return issues;
}

// ─── Пунктуация: запятая после обращения ────────────────────────────

/** Начинается ли слово с заглавной буквы. */
function isCapitalizedWord(word: string): boolean {
    const first = word.charAt(0);
    return first === first.toUpperCase() && first !== first.toLowerCase();
}

/**
 * Запятая после обращения в начале предложения («Маша иди сюда» →
 * «Маша, иди сюда»).
 *
 * Обращение подтверждается императивом сразу за именем — это отсекает
 * подлежащее при утверждении («Маша пришла»).
 */
function checkAddress(morph: MorphAnalyzer, tokens: Token[], text: string): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (!token.isWord || !isCapitalizedWord(token.text)) continue;
        if (!atSentenceStart(tokens, i)) continue;
        // Только имена собственные: иначе подлежащее при омонимичном
        // императиве («Дети пришли» — «пришли» бывает повелительным).
        const nameParses = parsesOf(morph, token.text).filter(
            (p) => p.tag.grammemes.has('Name') || p.tag.grammemes.has('Surn'),
        );
        if (!nameParses.length) continue;

        const next = nextMeaningfulIndex(tokens, i);
        if (next < 0 || !tokens[next].isWord || !spaceGap(text, token, tokens[next])) continue;
        if (!parsesOf(morph, tokens[next].text).some((p) => p.tag.grammemes.has('impr'))) continue;

        issues.push({
            from: token.to,
            to: tokens[next].from,
            kind: 'punctuation-address',
            messageKey: 'grammar.address',
            params: { word: token.text },
            word: token.text,
            replacements: [', '],
        });
    }
    return issues;
}

// ─── Пунктуация: тире в «X — это Y» ─────────────────────────────────

/**
 * Тире перед указательным «это» между подлежащим и сказуемым-существительным
 * («Москва это город» → «Москва — это город»).
 *
 * Глагол после «это» означает дополнение, а не сказуемое-существительное
 * («Иван это сделал»), тогда тире не ставится.
 */
function checkDash(morph: MorphAnalyzer, tokens: Token[], text: string): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (!token.isWord || token.text.toLowerCase() !== 'это') continue;
        if (atSentenceStart(tokens, i)) continue;
        if (!hasPos(parsesOf(morph, token.text), 'NPRO')) continue;

        const prev = prevMeaningfulIndex(tokens, i);
        if (prev < 0 || !tokens[prev].isWord || !spaceGap(text, tokens[prev], token)) continue;
        const prevP = parsesOf(morph, tokens[prev].text);
        if (!hasPos(prevP, 'NOUN') || !prevP.some((x) => x.tag.grammemes.has('nomn'))) continue;

        const next = nextMeaningfulIndex(tokens, i);
        if (next < 0 || !tokens[next].isWord || !spaceGap(text, token, tokens[next])) continue;
        const nextP = parsesOf(morph, tokens[next].text);
        if (hasPos(nextP, 'VERB')) continue;
        if (!['NOUN', 'ADJF', 'NPRO', 'NUMR'].some((p) => hasPos(nextP, p))) continue;

        issues.push({
            from: tokens[prev].to,
            to: token.from,
            kind: 'punctuation-dash',
            messageKey: 'grammar.dash',
            params: { word: token.text },
            word: token.text,
            replacements: [' — '],
        });
    }
    return issues;
}

// ─── Пунктуация: обособление деепричастия ───────────────────────────

/**
 * Запятая перед деепричастием/деепричастным оборотом («Он шёл, напевая»).
 *
 * Пропускаются деепричастия-наречия и деепричастия-предлоги
 * (:data:`constants.GERUND_STOPWORDS`) и обороты с «не» («не спеша»).
 */
function checkGerund(morph: MorphAnalyzer, text: string, tokens: Token[]): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (!token.isWord) continue;

        const lower = token.text.toLowerCase();
        if (GERUND_STOPWORDS.has(lower)) continue;
        if (!hasPos(parsesOf(morph, token.text), 'GRND')) continue;

        const prev = prevMeaningfulIndex(tokens, i);
        const prevIsComma = prev >= 0 && tokens[prev].text === ',';
        if (prev >= 0 && tokens[prev].isWord && tokens[prev].text.toLowerCase() === 'не') continue;

        const atStart = atSentenceStart(tokens, i);

        // Оборот в начале предложения или после запятой — нужна ЗАКРЫВАЮЩАЯ
        // запятая перед главной частью («Напевая песню он шёл» → «…, он шёл»).
        if (atStart || prevIsComma) {
            const boundary = gerundBoundary(morph, tokens, i);
            if (boundary < 0 || boundary >= tokens.length) continue;
            const bt = tokens[boundary];
            if (!bt.isWord) continue; // уже пунктуация (в т.ч. запятая)
            const end = prevMeaningfulIndex(tokens, boundary);
            if (end < i) continue;
            if (!spaceGap(text, tokens[end], bt)) continue;
            issues.push({
                from: tokens[end].to,
                to: bt.from,
                kind: 'punctuation-gerund',
                messageKey: 'grammar.gerundClose',
                params: { word: token.text },
                word: token.text,
                replacements: [', '],
            });
            continue;
        }

        // Середина фразы после слова — нужна ОТКРЫВАЮЩАЯ запятая.
        if (prev < 0 || !tokens[prev].isWord) continue;
        if (!spaceGap(text, tokens[prev], token)) continue;
        issues.push({
            from: tokens[prev].to,
            to: token.from,
            kind: 'punctuation-gerund',
            messageKey: 'grammar.gerund',
            params: { word: token.text },
            word: token.text,
            replacements: [', '],
        });
    }
    return issues;
}

/**
 * Начало главной части после деепричастного оборота: подлежащее (NPRO/NOUN в
 * им. падеже) перед сказуемым или само сказуемое; иначе — знак/конец.
 * Возвращает индекс токена главной части или `tokens.length`.
 */
function gerundBoundary(morph: MorphAnalyzer, tokens: Token[], i: number): number {
    for (let k = i + 1; k < tokens.length; k++) {
        const tk = tokens[k];
        if (tk.isSpace) continue;
        if (!tk.isWord) return k;
        const p = parsesOf(morph, tk.text);
        if (hasPos(p, 'VERB') || hasPos(p, 'ADJS') || hasPos(p, 'PRTS')) return k;
        if ((hasPos(p, 'NPRO') || hasPos(p, 'NOUN')) && p.some((x) => x.tag.grammemes.has('nomn'))) {
            const nx = nextMeaningfulIndex(tokens, k);
            if (nx >= 0 && tokens[nx].isWord && hasPos(parsesOf(morph, tokens[nx].text), 'VERB')) {
                return k;
            }
        }
    }
    return tokens.length;
}

// ─── Пунктуация: обособление причастного оборота ────────────────────

/**
 * Индекс существительного, к которому относится причастие (позади него),
 * пропуская согласованные прилагательные. -1, если существительного нет.
 */
function participleNounIndex(morph: MorphAnalyzer, tokens: Token[], text: string, partIndex: number): number {
    let cur = partIndex;
    let k = prevMeaningfulIndex(tokens, cur);
    let guard = 0;
    while (k >= 0 && guard++ < 5) {
        const tk = tokens[k];
        if (!spaceGap(text, tk, tokens[cur])) return -1;
        if (!tk.isWord) return -1;
        const p = parsesOf(morph, tk.text);
        if (hasPos(p, 'NOUN')) return k;
        if (hasPos(p, 'ADJF')) { cur = k; k = prevMeaningfulIndex(tokens, k); continue; }
        return -1;
    }
    return -1;
}

/** Граница причастного оборота после причастия: сказуемое, пунктуация или конец. */
function participleBoundary(
    morph: MorphAnalyzer,
    tokens: Token[],
    partIndex: number,
): { index: number; kind: 'verb' | 'punct' | 'end'; text: string } {
    for (let k = partIndex + 1; k < tokens.length; k++) {
        const tk = tokens[k];
        if (tk.isSpace) continue;
        if (!tk.isWord) return { index: k, kind: 'punct', text: tk.text };
        const p = parsesOf(morph, tk.text);
        // Сказуемое главной части: финитный глагол или краткая форма
        // (прилагательное/причастие) — они завершают оборот.
        if (hasPos(p, 'VERB') || hasPos(p, 'ADJS') || hasPos(p, 'PRTS')) {
            return { index: k, kind: 'verb', text: tk.text };
        }
    }
    return { index: tokens.length, kind: 'end', text: '' };
}

/**
 * Обособление причастного оборота после определяемого слова.
 *
 * «Мальчик читающий книгу сидел» → «Мальчик, читающий книгу, сидел».
 * Оборот перед существительным (``стоящий на углу дом``) не трогается; как и
 * одиночное причастие-сказуемое без зависимых слов (``человек известный``).
 */
function checkParticiple(morph: MorphAnalyzer, text: string, tokens: Token[]): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (!token.isWord) continue;

        const partParses = parsesOf(morph, token.text).filter((p) => p.tag.pos === 'PRTF');
        if (!partParses.length) continue;

        // Определяемое слово — позади (постпозиция) и согласовано.
        const nounIdx = participleNounIndex(morph, tokens, text, i);
        if (nounIdx < 0) continue;
        const nounParses = parsesOf(morph, tokens[nounIdx].text).filter((p) => p.tag.pos === 'NOUN');
        if (!nounParses.some((n) => partParses.some((a) => agrees(a, n)))) continue;

        // У оборота должны быть зависимые слова.
        const boundary = participleBoundary(morph, tokens, i);
        let endIdx = boundary.kind === 'end'
            ? lastMeaningfulIndex(tokens)
            : prevMeaningfulIndex(tokens, boundary.index);
        // Не включаем конечные союзы: «… написанную вчера и ушёл» → запятая
        // ставится после «вчера», а не после «и».
        while (endIdx > i && hasPos(parsesOf(morph, tokens[endIdx].text), 'CONJ')) {
            endIdx = prevMeaningfulIndex(tokens, endIdx);
        }
        if (endIdx <= i) continue;

        const prevC = prevMeaningfulIndex(tokens, i);
        if (prevC < 0) continue;
        const prevIsComma = tokens[prevC].text === ',';

        let closeNeeded = false;
        if (boundary.kind === 'verb') {
            closeNeeded = true;
        } else if (boundary.kind === 'punct') {
            // Запятая уже закрывает оборот; другая пунктуация заменяет запятую.
            if (tokens[boundary.index].text === ',' && prevIsComma) continue;
            closeNeeded = false;
        }
        const openNeeded = !prevIsComma;
        if (!openNeeded && !closeNeeded) continue;
        if (openNeeded && !spaceGap(text, tokens[prevC], token)) continue;

        const phraseText = text.slice(token.from, tokens[endIdx].to);
        issues.push({
            from: openNeeded ? tokens[prevC].to : token.from,
            to: tokens[endIdx].to,
            kind: 'punctuation-participle',
            messageKey: 'grammar.participle',
            params: { word: token.text },
            word: token.text,
            replacements: [(openNeeded ? ', ' : '') + phraseText + (closeNeeded ? ', ' : '')],
        });
    }
    return issues;
}

// ─── Орфография: «-тся» вместо «-ться» после модального слова ────────

/**
 * После «будет», «можно», «должен» и т. п. нужен инфинитив на «-ться»:
 * «будет учится» → «будет учиться».
 */
function checkTsya(tokens: Token[], text: string): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    for (let i = 1; i < tokens.length; i++) {
        const token = tokens[i];
        if (!token.isWord) continue;
        const lower = token.text.toLowerCase();
        if (!lower.endsWith('тся') || lower.endsWith('ться')) continue;

        const prev = prevMeaningfulIndex(tokens, i);
        if (prev < 0 || !tokens[prev].isWord) continue;
        if (!TSYA_TRIGGERS.has(tokens[prev].text.toLowerCase())) continue;
        if (!spaceGap(text, tokens[prev], token)) continue;

        const ending = token.text.slice(-3);
        const newEnding = ending === ending.toUpperCase() && ending !== ending.toLowerCase()
            ? 'ТЬСЯ'
            : 'ться';
        issues.push({
            from: token.to - 3,
            to: token.to,
            kind: 'verb-tsya',
            messageKey: 'grammar.tsya',
            params: { word: token.text, expected: token.text.slice(0, -3) + newEnding },
            word: token.text,
            replacements: [newEnding],
        });
    }
    return issues;
}

// ─── Управление: неверный предлог при слове-голове ──────────────────

/** «уверен за результат» → «уверен в результате»; «согласно с законом» → «согласно закону». */
function checkGovernment(morph: MorphAnalyzer, text: string, tokens: Token[]): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    const words = tokens.filter((t) => t.isWord);

    for (let i = 0; i + 2 < words.length; i++) {
        const rule = GOVERNMENT_RULES.find((r) => r.heads.includes(words[i].text.toLowerCase()));
        if (!rule) continue;

        const prepTok = words[i + 1];
        if (prepTok.text.toLowerCase() !== rule.wrongPrep) continue;
        if (!adjacent(words[i], prepTok, text)) continue;

        const modifiers: Token[] = [];
        let j = i + 2;
        while (j < words.length) {
            if (j > i + 2 && !adjacent(words[j - 1], words[j], text)) { j = words.length; break; }
            const p = parsesOf(morph, words[j].text);
            if (hasPos(p, 'NOUN')) break;
            if (hasPos(p, 'ADJF') || hasPos(p, 'PRTF') || hasPos(p, 'NPRO')) {
                modifiers.push(words[j]);
                j++;
                continue;
            }
            j = words.length;
            break;
        }
        if (j >= words.length) continue;

        const noun = words[j];
        const cased = parsesOf(morph, noun.text)
            .filter((p) => p.tag.pos === 'NOUN' && CASE_GRAMMEMES.some((c) => p.tag.grammemes.has(c)));
        if (!cased.length) continue;

        const newNoun = inflectToCase(morph, cased[0], rule.case);
        if (!newNoun) continue;

        const requiredAdj = agreeGrammemes(newNoun);
        const phrase = [...modifiers, noun];
        const forms = phrase.map((t, idx) => {
            if (idx === phrase.length - 1) return matchCase(t.text, newNoun.word);
            const f = parsesOf(morph, t.text)
                .filter((p) => p.tag.pos === 'ADJF' || p.tag.pos === 'PRTF' || p.tag.pos === 'NPRO')
                .map((a) => morph.inflect(a, requiredAdj)?.word)
                .filter((w): w is string => Boolean(w) && w !== t.text);
            return f.length ? matchCase(t.text, f[0]) : t.text;
        });
        const fixedPhrase = joinWithGaps(text, phrase, forms);
        const replacement = rule.correctPrep ? `${rule.correctPrep} ${fixedPhrase}` : fixedPhrase;

        issues.push({
            from: prepTok.from,
            to: noun.to,
            kind: 'government',
            messageKey: 'grammar.government',
            params: { word: words[i].text, expected: replacement },
            word: words[i].text,
            replacements: [replacement],
        });
    }
    return issues;
}

// ─── Пунктуация: двоеточие перед перечислением (эксперимент) ────────

/**
 * Двоеточие после обобщающего слова перед перечислением («Таковы результаты,
 * выводы и задачи» → «Таковы: результаты, выводы и задачи»).
 *
 * Правило **экспериментальное** (выключено по умолчанию): надёжно отличить
 * обобщающее слово от определения без синтаксиса нельзя. Срабатывает только
 * для узкого списка слов и при ≥2 запятых в предложении без уже стоящего
 * двоеточия.
 */
function checkColon(tokens: Token[], text: string): GrammarIssue[] {
    const issues: GrammarIssue[] = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (!token.isWord || !COLON_TRIGGERS.has(token.text.toLowerCase())) continue;

        const next = nextMeaningfulIndex(tokens, i);
        if (next < 0 || !tokens[next].isWord) continue; // уже двоеточие/конец
        if (!spaceGap(text, token, tokens[next])) continue;

        let commas = 0;
        let hasColon = false;
        for (let k = next; k < tokens.length; k++) {
            const tk = tokens[k];
            if (tk.isWord || tk.isSpace) continue;
            if (tk.text === ':') { hasColon = true; break; }
            if (/[.!?…]/.test(tk.text)) break;
            if (tk.text === ',') commas++;
        }
        if (hasColon || commas < 2) continue;

        issues.push({
            from: token.to,
            to: tokens[next].from,
            kind: 'punctuation-colon',
            messageKey: 'grammar.colon',
            params: { word: token.text },
            word: token.text,
            replacements: [': '],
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
        ...checkPrepositionCase(morph, text, tokens),
        ...checkSubjectPredicate(morph, tokens),
        ...checkCommaBeforeConjunction(morph, tokens),
        ...checkIntroductory(tokens, text),
        ...checkGerund(morph, text, tokens),
        ...checkHomogeneous(morph, tokens, text),
        ...checkParticiple(morph, text, tokens),
        ...checkAddress(morph, tokens, text),
        ...checkDash(morph, tokens, text),
        ...checkGovernment(morph, text, tokens),
        ...checkTsya(tokens, text),
        ...checkColon(tokens, text),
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
