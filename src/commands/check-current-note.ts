/**
 * Команда пошаговой проверки текущей заметки.
 *
 * .. module:: commands.check_current_note
 *    :synopsis: Запуск модального окна проверки для активного редактора.
 */

import { Editor, Notice } from "obsidian";
import type SpellcheckerPlugin from "../main";
import { SpellcheckModal } from "../ui/spellcheck-modal";
import { t } from "../i18n";

/**
 * Запускает проверку текста активного редактора и открывает модальное окно.
 *
 * При отсутствии ошибок показывает уведомление и не открывает модалку.
 *
 * :param plugin: Экземпляр плагина спеллчекера.
 * :type plugin: SpellcheckerPlugin
 * :param editor: Активный редактор Obsidian.
 * :type editor: Editor
 * :returns: ``undefined``.
 * :rtype: void
 */
export async function checkCurrentNote(plugin: SpellcheckerPlugin, editor: Editor): Promise<void> {
    await plugin.ensureDictionariesLoaded();
    if (!plugin.spellchecker.isDictionaryReady()) {
        new Notice(t('notices.dictionaryLoading'));
        return;
    }
    // Проверяем «прозу»: код, ссылки и frontmatter пропускаются.
    const errors = plugin.checkProseText(editor.getValue());

    if (errors.length === 0) {
        new Notice(t('notices.noErrors'));
        return;
    }
    new SpellcheckModal(plugin.app, editor, errors, plugin).open();
}
