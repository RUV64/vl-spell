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
 * * «Пропустить всё «X»» — постоянно (в ``data.json``);
 * * «Добавить «X» в словарь» — в ``data.json`` (основа+характеристики).
 */

import { App, Editor, Menu } from "obsidian";
import { SpellcheckerCore } from "../core/spellchecker-core";
import { normalizeForLookup } from "../core/tokenizer";
import { getWordAtCursor } from "./word-at-cursor";
import { addUserWord } from "../commands/add-word-to-dictionary";
import { t } from "../i18n";

/**
 * Контекст, необходимый обработчику контекстного меню.
 *
 * :ivar app: Экземпляр приложения Obsidian.
 * :vartype app: App
 * :ivar spellchecker: Активный экземпляр ядра спеллчекера.
 * :vartype spellchecker: SpellcheckerCore
 * :ivar updateLiveCheck: Колбэк перезапуска live-проверки во всех редакторах.
 * :vartype updateLiveCheck: () => void
 * :ivar persist: Колбэк сохранения `data.json` после изменения словарей.
 * :vartype persist: () => Promise<void>
 */
export interface ContextMenuContext {
    /** Экземпляр приложения Obsidian. */
    app: App;
    /** Активный экземпляр ядра спеллчекера. */
    spellchecker: SpellcheckerCore;
    /** Колбэк перезапуска live-проверки во всех редакторах. */
    updateLiveCheck: () => void;
    /** Сохранить `data.json` после изменения словарей. */
    persist: () => Promise<void>;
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
    const word = getWordAtCursor(editor);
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

    // 3. «Пропустить всё «X»» — постоянно (в data.json).
    menu.addItem(item =>
        item.setTitle(t('menu.skipAll', { word: displayWord })).onClick(async () => {
            ctx.spellchecker.ignoredWords.add(displayWord.toLowerCase());
            await ctx.persist();
            ctx.updateLiveCheck();
        })
    );

    // 4. «Добавить «X» в словарь» — в user_dictionary.json (основа+характеристики).
    menu.addItem(item =>
        item.setTitle(t('menu.addToDictionary', { word: displayWord })).onClick(() => {
            void addUserWord(ctx, displayWord);
        })
    );
}

