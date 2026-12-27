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
 *
 * Грамматические замены показываются здесь же — ниже «Проверить грамматику»,
 * чтобы не перекрываться встроенным меню Obsidian (инлайновые подсказки линтера
 * для этого отключены).
 */

import { App, Editor, Menu } from "obsidian";
import { SpellcheckerCore } from "../core/spellchecker-core";
import { normalizeForLookup } from "../core/tokenizer";
import { getWordAtCursor } from "./word-at-cursor";
import { addUserWord } from "../commands/add-word-to-dictionary";
import type { GrammarIssue } from "../core/morphology";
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
    /** Грамматические проблемы текста (если морфология загружена). */
    grammarIssues?: (text: string) => GrammarIssue[];
    /** Запуск команды «Проверить грамматику» (если морфология загружена). */
    checkGrammar?: (editor: Editor) => void;
}

/**
 * Дополняет контекстное меню действиями для ошибочного слова под курсором.
 *
 * Пункты замены орфографии добавляются, если слово под курсором ошибочно;
 * грамматические замены — если в месте клика есть грамматическая проблема.
 * Если ни того, ни другого нет (и нет команды проверки) — меню не изменяется.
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
    const displayWord = word ? normalizeForLookup(word.rawWord) : "";
    const misspelled = !!displayWord
        && ctx.spellchecker.hasCyrillic(displayWord)
        && !ctx.spellchecker.isWordValid(displayWord);

    const issues = ctx.grammarIssues ? grammarIssuesNear(editor, word, ctx.grammarIssues) : [];
    if (!misspelled && issues.length === 0 && !ctx.checkGrammar) return;

    // Отделяем блок плагина от верхней части встроенного меню Obsidian.
    menu.addSeparator();

    let added = false;

    // 1. Орфография: варианты замены, затем «пропустить» / «в словарь».
    if (misspelled && word) {
        const suggestions = ctx.spellchecker.getSuggestions(displayWord);
        for (const sugg of suggestions) {
            menu.addItem(item =>
                item.setTitle(t('menu.replace', { sugg })).onClick(() => {
                    editor.replaceRange(sugg, editor.offsetToPos(word.from), editor.offsetToPos(word.to));
                })
            );
        }
        if (suggestions.length > 0) menu.addSeparator();

        menu.addItem(item =>
            item.setTitle(t('menu.skip', { word: displayWord })).onClick(() => {
                ctx.spellchecker.sessionIgnored.add(displayWord.toLowerCase());
                ctx.updateLiveCheck();
            })
        );

        menu.addItem(item =>
            item.setTitle(t('menu.skipAll', { word: displayWord })).onClick(async () => {
                ctx.spellchecker.ignoredWords.add(displayWord.toLowerCase());
                await ctx.persist();
                ctx.updateLiveCheck();
            })
        );

        menu.addItem(item =>
            item.setTitle(t('menu.addToDictionary', { word: displayWord })).onClick(() => {
                void addUserWord(ctx, displayWord);
            })
        );
        added = true;
    }

    // 2. Грамматика: команда проверки и замены для проблемы под курсором.
    if (ctx.checkGrammar) {
        if (added) menu.addSeparator();
        menu.addItem(item =>
            item.setTitle(t('commands.checkGrammar')).setIcon('check-check').onClick(() => {
                ctx.checkGrammar?.(editor);
            })
        );
        addGrammarReplacements(menu, editor, issues);
    }
}

/** Пункты замены для грамматических проблем, пересекающихся с местом клика. */
function addGrammarReplacements(menu: Menu, editor: Editor, issues: GrammarIssue[]): void {
    for (const issue of issues) {
        // Причина подчёркивания (текст правила) — даже если замены нет.
        menu.addItem(item =>
            item.setTitle(t(issue.messageKey, issue.params)).setDisabled(true)
        );
        for (const replacement of issue.replacements) {
            menu.addItem(item =>
                item.setTitle(t('menu.replace', { sugg: replacement })).onClick(() => {
                    editor.replaceRange(
                        replacement,
                        editor.offsetToPos(issue.from),
                        editor.offsetToPos(issue.to),
                    );
                })
            );
        }
    }
}

/** Грамматические проблемы, пересекающиеся с местом клика (слово или курсор). */
function grammarIssuesNear(
    editor: Editor,
    word: ReturnType<typeof getWordAtCursor>,
    getIssues: (text: string) => GrammarIssue[],
): GrammarIssue[] {
    const cursor = editor.posToOffset(editor.getCursor());
    const from = word ? word.from : cursor;
    const to = word ? word.to : cursor;
    return getIssues(editor.getValue()).filter((issue) => issue.from <= to && issue.to >= from);
}
