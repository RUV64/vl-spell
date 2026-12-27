/**
 * Добавление слова в пользовательский словарь.
 *
 * .. module:: commands.add_word_to_dictionary
 *    :synopsis: Форма слова определяется морфологией и пишется как
 *       основа+характеристики (все формы распознаются); при неоднозначности
 *       пользователь выбирает вариант, при неопределимости слово пишется «как есть».
 */

import { App, Editor, Notice } from "obsidian";
import type SpellcheckerPlugin from "../main";
import type { UserDictionaryEntry } from "../types";
import type { SpellcheckerCore } from "../core/spellchecker-core";
import { resolveUserEntry } from "../core/morphology";
import { getWordAtCursor } from "../editor/word-at-cursor";
import { DictionaryEntryModal } from "../ui/dictionary-entry-modal";
import { t } from "../i18n";

/** Минимальный контекст для добавления слова (есть у команды, меню и модалки). */
export interface AddWordContext {
    app: App;
    spellchecker: SpellcheckerCore;
    /** Сохранить `data.json` после изменения словаря. */
    persist: () => Promise<void>;
    /** Перезапустить live-проверку (снять подчёркивание добавленного слова). */
    updateLiveCheck: () => void;
}

/**
 * Команда «Добавить слово под курсором в словарь».
 *
 * :returns: Promise без значения.
 */
export async function addWordToDictionary(
    plugin: SpellcheckerPlugin,
    editor: Editor,
): Promise<void> {
    const cursorWord = getWordAtCursor(editor);
    if (!cursorWord) {
        new Notice(t('notices.wordNotFound'));
        return;
    }
    await addUserWord(
        {
            app: plugin.app,
            spellchecker: plugin.spellchecker,
            persist: () => plugin.saveSettings(),
            updateLiveCheck: () => plugin.updateLiveCheck(),
        },
        cursorWord.rawWord,
    );
}

/**
 * Определяет форму слова и добавляет запись в словарь.
 *
 * Алгоритм:
 *
 * 1. морфология даёт единственный разбор → пишем основу+характеристики;
 * 2. несколько разборов → пользователь выбирает вариант (модалка);
 * 3. разбора нет → пишем слово «как есть».
 *
 * :returns: ``true``, если запись добавлена; ``false`` при отмене.
 */
export async function addUserWord(ctx: AddWordContext, rawWord: string): Promise<boolean> {
    const resolution = resolveUserEntry(ctx.spellchecker.morphology, rawWord);

    let entry: UserDictionaryEntry;
    if (resolution.kind === 'determined') {
        entry = resolution.entry;
    } else if (resolution.kind === 'ambiguous') {
        const choice = await DictionaryEntryModal.pick(ctx.app, resolution.word, resolution.options);
        if (!choice) return false;
        entry = { word: resolution.word, lemma: choice.lemma, tag: choice.tag };
    } else {
        entry = { word: resolution.word };
    }
    if (!entry.word) return false;

    ctx.spellchecker.addUserDictionaryEntry(entry);
    await ctx.persist();
    ctx.updateLiveCheck();

    new Notice(addedNotice(entry));
    return true;
}

/** Текст уведомления о добавлении записи. */
function addedNotice(entry: UserDictionaryEntry): string {
    return entry.lemma
        ? t('notices.wordAddedForm', { word: entry.word })
        : t('notices.wordAdded', { word: entry.word });
}
