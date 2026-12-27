/**
 * Поиск слова под курсором.
 *
 * Границы совпадают с теми, что использует ядро при проверке
 * (:data:`core.constants.WORD_REGEX`), чтобы позиции для замены/подсветки
 * не расходились.
 */
import { Editor } from "obsidian";
import { WORD_REGEX } from "../core/constants";

/** Слово под курсором и его границы в сырой строке. */
export interface CursorWord {
    /** Слово как оно есть в тексте (без нормализации). */
    rawWord: string;
    /** Начальная позиция в тексте (индекс символа). */
    from: number;
    /** Конечная позиция в тексте (индекс после последнего символа). */
    to: number;
}

/**
 * Находит слово под курсором.
 *
 * :returns: ``{rawWord, from, to}`` или ``null``, если слово не найдено.
 */
export function getWordAtCursor(editor: Editor): CursorWord | null {
    const offset = editor.posToOffset(editor.getCursor());
    const text = editor.getValue();

    WORD_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = WORD_REGEX.exec(text)) !== null) {
        const start = match.index;
        const end = start + match[0].length;
        if (start <= offset && offset <= end) {
            return { rawWord: match[0], from: start, to: end };
        }
    }
    return null;
}
