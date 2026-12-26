/**
 * Обработчик контекстного меню редактора для слов с ошибками.
 *
 * .. module:: editor.context_menu
 *    :synopsis: Формирование пунктов контекстного меню для ошибочного слова.
 *
 * В заголовках пунктов отображается само слово, чтобы действие было однозначным:
 *
 * * «Заменить на «…»»;
 * * «Пропустить «X»» — временно (до перезагрузки);
 * * «Пропустить всё «X»» — постоянно (в ``ignored_words.json``);
 * * «Добавить «X» в словарь» — в ``user_dictionary.json``.
 */

import { App, Editor, Menu } from "obsidian";
import { WORD_REGEX } from "../core/constants";
import { SpellcheckerCore } from "../core/spellchecker-core";
import { normalizeForLookup } from "../core/tokenizer";
import { appendToFile } from "../storage/writer";
import { t } from "../i18n";

/**
 * Контекст, необходимый обработчику контекстного меню.
 *
 * :ivar app: Экземпляр приложения Obsidian.
 * :vartype app: App
 * :ivar dataDir: Путь к папке ``data`` плагина.
 * :vartype dataDir: string
 * :ivar spellchecker: Активный экземпляр ядра спеллчекера.
 * :vartype spellchecker: SpellcheckerCore
 * :ivar updateLiveCheck: Колбэк перезапуска live-проверки во всех редакторах.
 * :vartype updateLiveCheck: () => void
 */
export interface ContextMenuContext {
    /** Экземпляр приложения Obsidian. */
    app: App;
    /** Путь к папке ``data`` плагина. */
    dataDir: string;
    /** Активный экземпляр ядра спеллчекера. */
    spellchecker: SpellcheckerCore;
    /** Колбэк перезапуска live-проверки во всех редакторах. */
    updateLiveCheck: () => void;
}

/**
 * Дополняет контекстное меню действиями для ошибочного слова под курсором.
 *
 * Если под курсором нет слова, слово не содержит кириллицу или считается
 * корректным — меню не изменяется.
 *
 * :param menu: Контекстное меню Obsidian.
 * :type menu: Menu
 * :param editor: Активный редактор.
 * :type editor: Editor
 * :param ctx: Контекст с доступом к ядру, хранилищу и обновлению линтера.
 * :type ctx: ContextMenuContext
 * :returns: ``undefined``.
 * :rtype: void
 */
export function handleEditorMenu(
    menu: Menu,
    editor: Editor,
    ctx: ContextMenuContext
): void {
    const word = getWordUnderCursor(editor);
    if (!word) return;

    const { rawWord, from, to } = word;
    const displayWord = normalizeForLookup(rawWord);
    if (!displayWord) return;
    if (!ctx.spellchecker.hasCyrillic(displayWord)) return;
    if (ctx.spellchecker.isWordValid(displayWord)) return;

    // 1. Варианты замены.
    const suggestions = ctx.spellchecker.getSuggestions(displayWord);
    if (suggestions.length > 0) {
        for (const sugg of suggestions) {
            menu.addItem(item =>
                item.setTitle(t('menu.replace', { sugg })).onClick(() => {
                    editor.replaceRange(
                        sugg,
                        editor.offsetToPos(from),
                        editor.offsetToPos(to)
                    );
                })
            );
        }
        menu.addSeparator();
    }

    // 2. «Пропустить «X»» — временно (в памяти, до перезагрузки).
    menu.addItem(item =>
        item.setTitle(t('menu.skip', { word: displayWord })).onClick(() => {
            ctx.spellchecker.sessionIgnored.add(displayWord.toLowerCase());
            ctx.updateLiveCheck();
        })
    );

    // 3. «Пропустить всё «X»» — постоянно (в ignored_words.json).
    menu.addItem(item =>
        item.setTitle(t('menu.skipAll', { word: displayWord })).onClick(async () => {
            await appendToFile(
                ctx.app,
                `${ctx.dataDir}/ignored_words.json`,
                displayWord,
                ctx.spellchecker.ignoredWords
            );
            ctx.updateLiveCheck();
        })
    );

    // 4. «Добавить «X» в словарь» — в user_dictionary.json.
    menu.addItem(item =>
        item.setTitle(t('menu.addToDictionary', { word: displayWord })).onClick(async () => {
            await appendToFile(
                ctx.app,
                `${ctx.dataDir}/user_dictionary.json`,
                displayWord,
                ctx.spellchecker.userDictionary
            );
            ctx.updateLiveCheck();
        })
    );
}

/**
 * Определяет слово под курсором и его границы в тексте.
 *
 * Использует :data:`core.constants.WORD_REGEX`, чтобы границы совпадали
 * с теми, что использует ядро при проверке.
 *
 * :param editor: Редактор Obsidian.
 * :type editor: Editor
 * :returns: Объект ``{rawWord, from, to}`` или ``null``, если слово не найдено.
 * :rtype: { rawWord: string; from: number; to: number } | null
 */
function getWordUnderCursor(
    editor: Editor
): { rawWord: string; from: number; to: number } | null {
    const offset = editor.posToOffset(editor.getCursor());
    const text = editor.getValue();

    WORD_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = WORD_REGEX.exec(text)) !== null) {
        const start = match.index;
        const end = match.index + match[0].length;
        if (start <= offset && offset <= end) {
            return { rawWord: match[0], from: start, to: end };
        }
    }
    return null;
}
