/**
 * Проверки оформления на уровне предложения (пробелы, пунктуация, регистр).
 *
 * Чистые функции: принимают **сырой** текст и включённые правила, возвращают
 * список проблем с диапазоном и заменой. Без Obsidian API.
 *
 * Реализовано:
 *   • двойные пробелы между словами;
 *   • пробел перед знаком препинания;
 *   • отсутствие пробела после ``,``/``;``/``:``;
 *   • строчная буква в начале предложения;
 *   • непарные скобки.
 *
 * Все позиции указывают на сырой текст. Непроверяемые области (код, ссылки)
 * отсекает вызывающий код — см. :func:`core.mask.intersectsIgnored`.
 */

/** Идентификаторы проверок оформления (совпадают с ключами настроек). */
export type TextIssueId =
    | 'double-space'
    | 'space-before-punctuation'
    | 'missing-space-after-punctuation'
    | 'capitalization'
    | 'unpaired-bracket';

/** Найденная проблема оформления. */
export interface TextIssue {
    from: number;
    to: number;
    id: TextIssueId;
    /** i18n‑ключ сообщения. */
    messageKey: string;
    /** Параметры для сообщения. */
    params: Record<string, string>;
    /** Замена диапазона `from..to` (или отсутствует, если замены нет). */
    replacement?: string;
}

/** Двойной (и более) пробел между словами. Два пробела в конце строки — не ошибка. */
const DOUBLE_SPACE = /[^\s][ \t]{2,}(?=\S)/g;
/** Пробел(ы) перед знаком препинания. */
const SPACE_BEFORE = /[ \t]+([,.:;!?…]+)/g;
/** Отсутствие пробела после ``,``/``;``/``:`` перед буквой. */
const MISSING_SPACE_AFTER = /([,;:])(?=[А-Яа-яЁёA-Za-z])/g;
/** Границы предложения для проверки регистра (после ``.!?…``). */
const SENTENCE_BOUNDARY = /[.!?…][ \t\r\n]+(?=[а-яёa-z])/g;

/**
 * Запускает проверки оформления и возвращает проблемы, отсортированные по позиции.
 *
 * :param text: Сырой текст.
 * :param rules: Включённые проверки (не выключает — отсутствующие считаются
 *               включёнными по умолчанию).
 */
export function checkTextStyle(
    text: string,
    rules?: Partial<Record<TextIssueId, boolean>>,
): TextIssue[] {
    const issues: TextIssue[] = [];
    if (isOn(rules, 'double-space')) issues.push(...checkDoubleSpace(text));
    if (isOn(rules, 'space-before-punctuation')) issues.push(...checkSpaceBefore(text));
    if (isOn(rules, 'missing-space-after-punctuation')) issues.push(...checkMissingSpaceAfter(text));
    if (isOn(rules, 'capitalization')) issues.push(...checkCapitalization(text));
    if (isOn(rules, 'unpaired-bracket')) issues.push(...checkUnpairedBrackets(text));
    return issues.sort((a, b) => a.from - b.from || a.to - b.to);
}

/** Правило включено, если явно не задано ``false``. */
function isOn(rules: Partial<Record<TextIssueId, boolean>> | undefined, id: TextIssueId): boolean {
    return rules?.[id] !== false;
}

/** Двойные пробелы между словами; заменяются одиночным. */
function checkDoubleSpace(text: string): TextIssue[] {
    const issues: TextIssue[] = [];
    const re = new RegExp(DOUBLE_SPACE.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        issues.push({
            from: m.index + 1,
            to: m.index + m[0].length,
            id: 'double-space',
            messageKey: 'text.doubleSpace',
            params: {},
            replacement: ' ',
        });
    }
    return issues;
}

/** Пробел перед знаком препинания; удаляется. */
function checkSpaceBefore(text: string): TextIssue[] {
    const issues: TextIssue[] = [];
    const re = new RegExp(SPACE_BEFORE.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        issues.push({
            from: m.index,
            to: m.index + m[0].length,
            id: 'space-before-punctuation',
            messageKey: 'text.spaceBefore',
            params: { punct: m[1] },
            replacement: m[1],
        });
    }
    return issues;
}

/** Пропущенный пробел после ``,``/``;``/``:`` перед буквой. */
function checkMissingSpaceAfter(text: string): TextIssue[] {
    const issues: TextIssue[] = [];
    const re = new RegExp(MISSING_SPACE_AFTER.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        issues.push({
            from: m.index,
            to: m.index + m[1].length,
            id: 'missing-space-after-punctuation',
            messageKey: 'text.missingSpaceAfter',
            params: { punct: m[1] },
            replacement: `${m[1]} `,
        });
    }
    return issues;
}

/** Строчная буква в начале предложения. */
function checkCapitalization(text: string): TextIssue[] {
    const issues: TextIssue[] = [];

    const at = (index: number, letter: string): void => {
        issues.push({
            from: index,
            to: index + letter.length,
            id: 'capitalization',
            messageKey: 'text.capitalization',
            params: {},
            replacement: letter.toUpperCase(),
        });
    };

    // Начало документа.
    const head = /^[ \t]*([а-яёa-z])/.exec(text);
    if (head) at(head.index + head[0].length - head[1].length, head[1]);

    // После точки/вопроса/восклицания/многоточия.
    const re = new RegExp(SENTENCE_BOUNDARY.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        const punct = m[0][0];
        if (punct === '.' && isAbbreviation(text, m.index)) continue;
        const letterIndex = m.index + m[0].length;
        at(letterIndex, text[letterIndex]);
    }
    return issues;
}

/** Частые сокращения, после которых точка не завершает предложение. */
const ABBREVIATIONS: ReadonlySet<string> = new Set([
    'ул', 'г', 'д', 'с', 'т', 'обл', 'им', 'стр', 'рис', 'см', 'млн', 'млрд',
    'тыс', 'руб', 'коп', 'др', 'пр', 'пп', 'ред', 'ср', 'нг', 'в', 'б', 'к', 'м', 'н', 'п',
]);

/**
 * Похоже ли на сокращение/инициал: точка после цифры (порядковое «5.»),
 * одиночной буквы (инициал «А.») или известного сокращения (``ул.``, ``см.``).
 */
function isAbbreviation(text: string, dotIndex: number): boolean {
    const prev = text[dotIndex - 1] ?? '';
    if (/\d/.test(prev)) return true;
    let i = dotIndex - 1;
    while (i >= 0 && /[А-Яа-яЁёA-Za-z]/.test(text[i])) i--;
    const word = text.slice(i + 1, dotIndex);
    if (!word) return false;
    if (word.length === 1) return true;
    return ABBREVIATIONS.has(word.toLowerCase());
}

/** Непарные скобки ``()``, ``[]``, ``{}``. */
function checkUnpairedBrackets(text: string): TextIssue[] {
    const opening = new Set(['(', '[', '{']);
    const closing: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' };
    const stack: Array<{ ch: string; pos: number }> = [];
    const issues: TextIssue[] = [];

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (opening.has(ch)) {
            stack.push({ ch, pos: i });
        } else if (closing[ch]) {
            const top = stack[stack.length - 1];
            if (top && top.ch === closing[ch]) stack.pop();
            else issues.push(bracketIssue(i, ch));
        }
    }
    for (const { ch, pos } of stack) issues.push(bracketIssue(pos, ch));
    return issues;
}

function bracketIssue(pos: number, brace: string): TextIssue {
    return {
        from: pos,
        to: pos + 1,
        id: 'unpaired-bracket',
        messageKey: 'text.unpairedBracket',
        params: { brace },
    };
}
