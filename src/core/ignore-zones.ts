/**
 * Дополнительные «непроверяемые» зоны: in-document директивы и паттерны
 * пользователя (аналог `cSpell:disable` / `ignoreRegExp`).
 *
 * Чистые функции без Obsidian API; возвращают диапазоны для маскирования.
 */
import type { IgnoredRange } from './mask';

/** HTML-комментарий-директива: ``<!-- vl-spell: disable -->`` и т. п. */
const DIRECTIVE = /<!--\s*vl-spell\s*:\s*(disable-next-line|disable-line|disable|enable|ignore|words)\b([^>]*?)-->/i;

/** Результат разбора директив документа. */
export interface DocumentDirectives {
    /** Диапазоны для маскирования (директивы и отключённые области). */
    ranges: IgnoredRange[];
    /** Слова из ``vl-spell:ignore`` — не помечать в этом документе (нижний регистр). */
    ignoreWords: Set<string>;
    /** Слова из ``vl-spell:words`` — считать верными в этом документе. */
    validWords: Set<string>;
}

/** Разбирает слова из аргумента директивы. */
function parseWords(arg: string): string[] {
    const out: string[] = [];
    for (const raw of arg.split(/[,\s]+/)) {
        const w = raw.trim().toLowerCase();
        if (w.length >= 2 && /^[а-яёa-z-]+$/.test(w)) out.push(w);
    }
    return out;
}

/** Обходит строки, отдавая `(start, endExclusive, content)` (без перевода строки). */
function eachLine(text: string, cb: (start: number, end: number, line: string) => void): void {
    let pos = 0;
    while (pos < text.length) {
        const nl = text.indexOf('\n', pos);
        const lineEnd = nl === -1 ? text.length : nl;
        cb(pos, nl === -1 ? text.length : nl + 1, text.slice(pos, lineEnd));
        if (nl === -1) break;
        pos = nl + 1;
    }
}

/**
 * Диапазоны по директивам в тексте:
 *
 * * ``<!-- vl-spell:disable -->`` … ``<!-- vl-spell:enable -->`` — область;
 * * ``disable-line`` — строка; ``disable-next-line`` — следующая строка.
 *
 * Сама строка-директива тоже маскируется.
 */
export function parseDirectives(text: string): DocumentDirectives {
    const ranges: IgnoredRange[] = [];
    const ignoreWords = new Set<string>();
    const validWords = new Set<string>();
    let disabledFrom = -1;
    let disableNext = false;

    eachLine(text, (start, end, line) => {
        if (disableNext) {
            ranges.push([start, end]);
            disableNext = false;
            return;
        }
        const m = DIRECTIVE.exec(line);
        if (!m) return;

        ranges.push([start, end]); // строка-директива
        const cmd = m[1].toLowerCase();
        if (cmd === 'disable') {
            if (disabledFrom < 0) disabledFrom = start;
        } else if (cmd === 'enable') {
            if (disabledFrom >= 0) {
                ranges.push([disabledFrom, end]);
                disabledFrom = -1;
            }
        } else if (cmd === 'disable-next-line') {
            disableNext = true;
        } else if (cmd === 'ignore') {
            for (const w of parseWords(m[2])) ignoreWords.add(w);
        } else if (cmd === 'words') {
            for (const w of parseWords(m[2])) validWords.add(w);
        }
        // 'disable-line' — строка уже замаскирована выше.
    });

    if (disabledFrom >= 0) ranges.push([disabledFrom, text.length]);
    return { ranges, ignoreWords, validWords };
}

/** Диапазоны по директивам (совместимость). */
export function directiveRanges(text: string): IgnoredRange[] {
    return parseDirectives(text).ranges;
}

/**
 * Диапазоны по пользовательским regex-паттернам (по одному шаблону в строке).
 * Некорректные шаблоны пропускаются.
 */
export function userPatternRanges(
    text: string,
    patterns: ReadonlyArray<string>,
): IgnoredRange[] {
    const ranges: IgnoredRange[] = [];
    for (const raw of patterns) {
        const pattern = raw.trim();
        if (!pattern) continue;
        let re: RegExp;
        try {
            re = new RegExp(pattern, 'gi');
        } catch {
            continue;
        }
        let m: RegExpExecArray | null;
        while ((m = re.exec(text)) !== null) {
            if (m[0].length === 0) { re.lastIndex++; continue; }
            ranges.push([m.index, m.index + m[0].length]);
        }
    }
    return ranges;
}
