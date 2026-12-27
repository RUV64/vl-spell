/**
 * Модальное окно пошаговой проверки орфографии.
 *
 * .. module:: ui.spellcheck_modal
 *    :synopsis: Пошаговый разбор и исправление найденных ошибок в заметке.
 *
 * Особенности реализации:
 *
 * * замены выполняются через ``editor.replaceRange`` — сохраняются undo-история
 *   и позиция курсора;
 * * после каждой замены список ошибок пересчитывается по актуальному тексту,
 *   чтобы позиции не «съезжали»;
 * * модалка работает с локальной копией массива ошибок и не мутирует исходный.
 */

import { App, Editor, Modal } from "obsidian";
import type SpellcheckerPlugin from "../main";
import { SpellError } from "../types";
import { addUserWord } from "../commands/add-word-to-dictionary";
import { t } from "../i18n";

/**
 * Модальное окно для интерактивного исправления орфографических ошибок.
 */
export class SpellcheckModal extends Modal {
    /** Локальная очередь ошибок для пошагового разбора. */
    private localErrors: SpellError[];

    /**
     * :param app: Экземпляр приложения Obsidian.
     * :type app: App
     * :param editor: Редактор проверяемой заметки.
     * :type editor: Editor
     * :param errors: Исходный список найденных ошибок.
     * :type errors: SpellError[]
     * :param plugin: Экземпляр плагина спеллчекера.
     * :type plugin: SpellcheckerPlugin
     */
    constructor(
        app: App,
        private editor: Editor,
        errors: SpellError[],
        private plugin: SpellcheckerPlugin
    ) {
        super(app);
        this.localErrors = [...errors];
    }

    /**
     * Формирует содержимое модального окна и запускает цикл разбора ошибок.
     *
     * :returns: ``undefined``.
     * :rtype: void
     */
    onOpen(): void {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl("h2", { text: t('modal.title') });

        const container = contentEl.createDiv({ cls: "spellcheck-modal-container" });

        /**
         * Заменяет текущее (первое в очереди) слово и пересчитывает ошибки.
         *
         * :param replacement: Строка замены.
         * :type replacement: string
         * :returns: ``undefined``.
         * :rtype: void
         */
        const replaceCurrent = (replacement: string) => {
            const err = this.localErrors[0];
            if (!err) return;

            this.editor.replaceRange(
                replacement,
                this.editor.offsetToPos(err.from),
                this.editor.offsetToPos(err.to)
            );

            // Пересчёт по новому тексту — позиции больше не «съезжают».
            const newText = this.editor.getValue();
            this.localErrors = this.plugin.spellchecker.checkText(newText);
            renderErrors();
        };

        /** Перерисовывает интерфейс для текущей ошибки или закрывает окно. */
        const renderErrors = () => {
            container.empty();
            if (this.localErrors.length === 0) {
                container.createEl("p", { text: t('modal.noErrorsLeft') });
                window.setTimeout(() => this.close(), 1500);
                return;
            }

            const err = this.localErrors[0];
            const div = container.createDiv({ cls: "spellcheck-item" });
            div.createEl("p", { text: t('modal.found', { word: err.word }), cls: "spellcheck-word" });

            const btnContainer = div.createDiv({ cls: "spellcheck-actions" });

            for (const sugg of err.suggestions) {
                const btn = btnContainer.createEl("button", {
                    text: t('modal.replace', { sugg }),
                });
                btn.addEventListener("click", () => replaceCurrent(sugg));
            }

            // «Пропустить» — временно (только текущая сессия).
            const ignoreBtn = btnContainer.createEl("button", { text: t('modal.skip') });
            ignoreBtn.addEventListener("click", () => {
                this.plugin.spellchecker.sessionIgnored.add(err.word.toLowerCase());
                this.localErrors.shift();
                renderErrors();
                this.plugin.updateLiveCheck();
            });

            // «Пропустить всё» — постоянно (в data.json).
            const ignorePermBtn = btnContainer.createEl("button", { text: t('modal.skipAll') });
            ignorePermBtn.addEventListener("click", () => {
                this.plugin.spellchecker.ignoredWords.add(err.word.toLowerCase());
                void this.plugin.saveSettings().then(() => {
                    this.localErrors.shift();
                    renderErrors();
                    this.plugin.updateLiveCheck();
                });
            });

            // «Добавить в словарь» — data.json (основа+характеристики).
            const dictBtn = btnContainer.createEl("button", { text: t('modal.addToDictionary') });
            dictBtn.addEventListener("click", () => {
                void addUserWord(
                    {
                        app: this.app,
                        spellchecker: this.plugin.spellchecker,
                        persist: () => this.plugin.saveSettings(),
                        updateLiveCheck: () => this.plugin.updateLiveCheck(),
                    },
                    err.word,
                ).then((added) => {
                    if (!added) return;
                    this.localErrors.shift();
                    renderErrors();
                });
            });
        };

        renderErrors();
    }

    /**
     * Очищает содержимое и обновляет live-подсветку при закрытии окна.
     *
     * :returns: ``undefined``.
     * :rtype: void
     */
    onClose(): void {
        this.contentEl.empty();
        this.plugin.updateLiveCheck();
    }
}
