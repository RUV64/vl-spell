/**
 * Модальное окно пошаговой проверки грамматики.
 *
 * Показывает по одной проблеме; «Исправить» применяет замену через
 * `editor.replaceRange` (сохраняются undo‑история и позиция), после чего
 * проблемы пересчитываются по актуальному тексту.
 */
import { App, Editor, Modal } from 'obsidian';
import type SpellcheckerPlugin from '../main';
import type { GrammarIssue } from '../core/morphology';
import { t } from '../i18n';

export class GrammarModal extends Modal {
    private issues: GrammarIssue[];

    constructor(
        app: App,
        private readonly editor: Editor,
        issues: GrammarIssue[],
        private readonly plugin: SpellcheckerPlugin,
    ) {
        super(app);
        this.issues = [...issues];
    }

    onOpen(): void {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl('h2', { text: t('grammar.title') });

        const container = contentEl.createDiv({ cls: 'spellcheck-modal-container' });

        const render = (): void => {
            container.empty();
            if (this.issues.length === 0) {
                container.createEl('p', { text: t('modal.noErrorsLeft') });
                window.setTimeout(() => this.close(), 1500);
                return;
            }

            const issue = this.issues[0];
            const div = container.createDiv({ cls: 'spellcheck-item' });
            div.createEl('p', { text: t(issue.messageKey, issue.params), cls: 'spellcheck-word' });
            div.createEl('p', { text: t('grammar.found', { word: issue.word }) });

            const actions = div.createDiv({ cls: 'spellcheck-actions' });

            if (issue.replacements.length > 0) {
                const fix = actions.createEl('button', { text: t('grammar.apply') });
                fix.addEventListener('click', () => {
                    this.editor.replaceRange(
                        issue.replacements[0],
                        this.editor.offsetToPos(issue.from),
                        this.editor.offsetToPos(issue.to),
                    );
                    this.recompute();
                    render();
                });
            }

            const skip = actions.createEl('button', { text: t('grammar.next') });
            skip.addEventListener('click', () => {
                this.issues.shift();
                render();
            });

            const skipSession = actions.createEl('button', { text: t('grammar.skipSession') });
            skipSession.addEventListener('click', () => {
                this.plugin.skipGrammarForSession(issue.word);
                this.recompute();
                render();
            });

            const ignore = actions.createEl('button', { text: t('grammar.ignore') });
            ignore.addEventListener('click', () => {
                const key = issue.word.toLowerCase();
                if (!this.plugin.settings.grammarIgnored.includes(key)) {
                    this.plugin.settings.grammarIgnored.push(key);
                    void this.plugin.saveSettings();
                }
                this.recompute();
                render();
            });
        };

        render();
    }

    /** Пересчитывает проблемы по текущему тексту (позиции не «съезжают»). */
    private recompute(): void {
        this.issues = this.plugin.grammarIssues(this.editor.getValue());
    }

    onClose(): void {
        this.contentEl.empty();
    }
}
