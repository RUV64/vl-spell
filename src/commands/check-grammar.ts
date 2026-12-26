/**
 * Команда «Проверить грамматику»: запускает проверки на основе морфологии
 * и открывает пошаговое окно исправлений.
 */
import { Editor, Notice } from 'obsidian';
import type SpellcheckerPlugin from '../main';
import { GrammarModal } from '../ui/grammar-modal';
import { t } from '../i18n';

export function checkGrammarCommand(plugin: SpellcheckerPlugin, editor: Editor): void {
    const morph = plugin.morphology;
    if (!morph) {
        new Notice(t('notices.grammarNoMorph'));
        return;
    }

    const issues = plugin.grammarIssues(editor.getValue());
    if (issues.length === 0) {
        new Notice(t('notices.grammarNoIssues'));
        return;
    }

    new Notice(t('notices.grammarIssues', { count: issues.length }));
    new GrammarModal(plugin.app, editor, issues, plugin).open();
}
