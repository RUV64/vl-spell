/**
 * Команда «Добавить слово под курсором в словарь».
 *
 * .. module:: commands.add_word_to_dictionary
 *    :synopsis: Добавление слова под курсором в ``user_dictionary.json``.
 */

import { Editor, Notice } from "obsidian";
import type SpellcheckerPlugin from "../main";
import { WORD_REGEX } from "../core/constants";
import { normalizeForLookup } from "../core/tokenizer";
import { appendToFile } from "../storage/writer";
import { t } from "../i18n";

/**
 * Определяет слово под курсором и добавляет его в пользовательский словарь.
 *
 * Сначала пытается использовать ``editor.getWordAtCursor()`` (если доступен),
 * затем выполняет поиск по offset с использованием общего
 * :data:`core.constants.WORD_REGEX`.
 *
 * :param plugin: Экземпляр плагина спеллчекера.
 * :type plugin: SpellcheckerPlugin
 * :param editor: Активный редактор Obsidian.
 * :type editor: Editor
 * :returns: Promise без значения.
 * :rtype: Promise<void>
 */
export async function addWordToDictionary(
    plugin: SpellcheckerPlugin,
    editor: Editor
): Promise<void> {
    let word: string | null = null;

    // Feature-detect: getWordAtCursor есть не во всех версиях API.
    const editorAny = editor as unknown as { getWordAtCursor?: () => string };
    if (typeof editorAny.getWordAtCursor === "function") {
        word = editorAny.getWordAtCursor();
    }

    // Fallback — поиск по offset и общему WORD_REGEX.
    if (!word) {
        const text = editor.getValue();
        const offset = editor.posToOffset(editor.getCursor());
        WORD_REGEX.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = WORD_REGEX.exec(text)) !== null) {
            if (match.index <= offset && offset <= match.index + match[0].length) {
                word = match[0];
                break;
            }
        }
    }

    if (!word) {
        new Notice(t('notices.wordNotFound'));
        return;
    }

    const clean = normalizeForLookup(word).toLowerCase();
    if (!clean) return;

    await appendToFile(
        plugin.app,
        `${plugin.dataDir}/user_dictionary.json`,
        clean,
        plugin.spellchecker.userDictionary
    );

    new Notice(t('notices.wordAdded', { word: clean }));
    plugin.updateLiveCheck();
}
