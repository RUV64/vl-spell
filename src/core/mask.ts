/**
 * Маскирование «непроверяемых» областей Markdown-текста.
 *
 * Линтер проверяет прозу, но не должен подчёркивать слова внутри:
 *
 * * YAML-frontmatter (первый блок ``--- … ---``);
 * * блоков кода (````` ``` ````` / ``~~~``);
 * * строчного кода (`` `…` ``);
 * * вики‑ссылок (``[[…]]`` / ``![[…]]``) — маскируется цель, алиас остаётся;
 * * адресов Markdown‑ссылок (``](url)``), строк‑определений ссылок и
 *   обычных URL (``http(s)://…``, ``www.…``);
 * * HTML‑тегов.
 *
 * Два представления результата:
 *
 * * :func:`maskIgnoredRegions` — **копия текста той же длины**, где символы
 *   внутри непроверяемых областей заменены пробелами (переводы строк
 *   сохранены, чтобы границы предложений не склеивались). Подходит для
 *   проверок, работающих с текстом целиком (орфография, грамматика).
 * * :func:`ignoredRanges` — отсортированные диапазоны ``[from, to)``.
 *   Подходит для фильтрации проверок, которым нужен **сырой** текст
 *   (пробелы/регистр), где замена пробелами исказила бы результат.
 *
 * Оба представления строятся из одного прохода. Чистая функция: без
 * Obsidian/CodeMirror API, тестируется отдельно.
 */

/** Диапазон ``[from, to)`` в исходном тексте. */
export type IgnoredRange = readonly [number, number];

/** Пробел-заполнитель (не влияет на токенизацию слов и границы предложений). */
const BLANK = ' ';

/** Тип функции регистрации диапазона ``[from, to)``. */
type Mark = (from: number, to: number) => void;

/**
 * Возвращает копию `text`, в которой непроверяемые области заменены пробелами.
 *
 * :param text: Исходный текст заметки.
 * :returns: Текст той же длины без слов в непроверяемых областях.
 */
export function maskIgnoredRegions(text: string): string {
    return maskWithRanges(text, ignoredRanges(text));
}

/**
 * Возвращает копию `text` той же длины, где все диапазоны `ranges` (включая
 * пересекающиеся) заменены пробелами (переводы строк сохранены).
 */
export function maskWithRanges(text: string, ranges: ReadonlyArray<IgnoredRange>): string {
    if (!text) return text;
    const chars = text.split('');
    for (const [from, to] of mergeRanges(ranges)) {
        const end = Math.min(chars.length, to);
        for (let i = Math.max(0, from); i < end; i++) {
            if (chars[i] !== '\n') chars[i] = BLANK;
        }
    }
    return chars.join('');
}

/** Сортирует и объединяет диапазоны (экспортируется для сборки набора зон). */
export function mergeRanges(ranges: ReadonlyArray<IgnoredRange>): IgnoredRange[] {
    return mergeSorted(ranges as IgnoredRange[]);
}

/**
 * Возвращает отсортированные непересекающиеся диапазоны непроверяемых
 * областей исходного текста.
 */
export function ignoredRanges(text: string): IgnoredRange[] {
    if (!text) return [];
    const collected: IgnoredRange[] = [];
    const mark: Mark = (from, to) => {
        if (to > from) collected.push([from, to]);
    };

    maskFrontmatter(text, mark);
    maskFencedCode(text, mark);
    maskInlineCode(text, mark);
    maskWikiLinks(text, mark);
    maskLinkDestinations(text, mark);
    maskHtmlTags(text, mark);
    maskBareUrls(text, mark);

    return mergeSorted(collected);
}

/** Пересекается ли диапазон `[from, to)` с хотя бы одним из `ranges`. */
export function intersectsIgnored(
    from: number,
    to: number,
    ranges: ReadonlyArray<IgnoredRange>,
): boolean {
    for (const [start, end] of ranges) {
        if (from < end && start < to) return true;
    }
    return false;
}

/** Сортирует диапазоны и объединяет пересекающиеся/соседние. */
function mergeSorted(ranges: IgnoredRange[]): IgnoredRange[] {
    if (ranges.length < 2) return ranges;
    const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const merged: IgnoredRange[] = [];
    let [start, end] = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
        const [s, e] = sorted[i];
        if (s <= end) end = Math.max(end, e);
        else { merged.push([start, end]); start = s; end = e; }
    }
    merged.push([start, end]);
    return merged;
}

/** Обходит строки текста, отдавая `(start, endExclusive, content)`. */
function eachLine(text: string, cb: (start: number, end: number, content: string) => void): void {
    let pos = 0;
    while (pos < text.length) {
        const nl = text.indexOf('\n', pos);
        const lineEnd = nl === -1 ? text.length : nl;
        cb(pos, nl === -1 ? text.length : nl + 1, text.slice(pos, lineEnd));
        if (nl === -1) break;
        pos = nl + 1;
    }
}

/** YAML-frontmatter в начале документа. */
function maskFrontmatter(text: string, mark: Mark): void {
    const m = /^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text);
    if (m) mark(0, m[0].length);
}

/** Блоки кода (````` ``` ````` / ``~~~``) — включая незакрытые до конца файла. */
function maskFencedCode(text: string, mark: Mark): void {
    let openFence: string | null = null;
    eachLine(text, (start, end, line) => {
        if (openFence === null) {
            const open = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line);
            if (open) {
                openFence = open[1][0];
                mark(start, end);
            }
            return;
        }
        mark(start, end);
        const close = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*\r?$/.exec(line);
        if (close && close[1][0] === openFence) openFence = null;
    });
}

/** Строчный код (`` `…` ``) — построчно. */
function maskInlineCode(text: string, mark: Mark): void {
    eachLine(text, (start, _end, line) => {
        const re = /(`+)([\s\S]*?)\1/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(line)) !== null) {
            if (m[0].length === 0) { re.lastIndex++; continue; }
            mark(start + m.index, start + m.index + m[0].length);
        }
    });
}

/** Вики‑ссылки ``[[цель|алиас]]``: маскируется цель и скобки, алиас остаётся. */
function maskWikiLinks(text: string, mark: Mark): void {
    const re = /!?\[\[([^\]\n]*)\]\]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        const bracketStart = m.index + (m[0].startsWith('!') ? 1 : 0);
        const innerStart = bracketStart + 2; // после «[[»
        const bar = m[1].indexOf('|');
        if (bar === -1) {
            mark(m.index, m.index + m[0].length);
        } else {
            mark(m.index, innerStart + bar + 1); // «![[цель|»
            mark(innerStart + m[1].length, m.index + m[0].length); // «]]»
        }
    }
}

/** Адреса Markdown‑ссылок, строки‑определения ссылок и автоссылки ``<http…>``. */
function maskLinkDestinations(text: string, mark: Mark): void {
    const inline = /\]\(([^)\n]*)\)/g;
    let m: RegExpExecArray | null;
    while ((m = inline.exec(text)) !== null) {
        const paren = m[0].indexOf('(');
        const urlStart = m.index + paren + 1;
        mark(urlStart, urlStart + m[1].length);
    }

    const definition = /^[ \t]*\[[^\]\n]+\]:[^\n]*/gm;
    while ((m = definition.exec(text)) !== null) {
        mark(m.index, m.index + m[0].length);
    }

    const autolink = /<https?:\/\/[^>\n]*>/g;
    while ((m = autolink.exec(text)) !== null) {
        mark(m.index, m.index + m[0].length);
    }
}

/** HTML‑теги ``<tag …>`` / ``</tag>``. */
function maskHtmlTags(text: string, mark: Mark): void {
    const re = /<\/?[A-Za-z][^<>\n]*>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        mark(m.index, m.index + m[0].length);
    }
}

/** Обычные URL вне разметки. */
function maskBareUrls(text: string, mark: Mark): void {
    const re = /(?:https?:\/\/|www\.)[^\s<>(){}[\]"']+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        mark(m.index, m.index + m[0].length);
    }
}
