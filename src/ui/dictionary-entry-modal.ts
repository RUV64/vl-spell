/**
 * Модальное окно выбора формы слова при неоднозначном разборе.
 *
 * Показывается, когда морфология даёт несколько различных разборов
 * (например, «стали» → «стать» (глагол) / «сталь» (существительное)).
 * Возвращает выбранный вариант или ``null``, если окно закрыто/отменено.
 */

import { App, Modal } from "obsidian";
import { t } from "../i18n";
import { posLabel } from "../i18n/pos";
import type { UserEntryOption } from "../core/morphology";

export class DictionaryEntryModal extends Modal {
    /** Защита от повторного разрешения промиса (выбор + ``onClose``). */
    private settled = false;

    private constructor(
        app: App,
        private readonly word: string,
        private readonly options: UserEntryOption[],
        private readonly resolveChoice: (choice: UserEntryOption | null) => void,
    ) {
        super(app);
    }

    /** Открывает окно и возвращает выбранный вариант (или ``null``). */
    static pick(
        app: App,
        word: string,
        options: UserEntryOption[],
    ): Promise<UserEntryOption | null> {
        return new Promise((resolve) => {
            new DictionaryEntryModal(app, word, options, resolve).open();
        });
    }

    onOpen(): void {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl("h2", { text: t('dictionary.title') });
        contentEl.createEl("p", { text: t('dictionary.question', { word: this.word }) });

        const list = contentEl.createDiv({ cls: "dictionary-entry-options" });
        for (const option of this.options) {
            const button = list.createEl("button", {
                text: `${option.lemma} — ${posLabel(option.pos)}`,
                cls: "dictionary-entry-option",
            });
            button.addEventListener("click", () => this.choose(option));
        }

        const cancel = contentEl.createEl("button", {
            text: t('dictionary.cancel'),
            cls: "dictionary-entry-cancel",
        });
        cancel.addEventListener("click", () => this.choose(null));
    }

    onClose(): void {
        this.contentEl.empty();
        if (!this.settled) this.settle(null);
    }

    /** Выбирает вариант и закрывает окно. */
    private choose(choice: UserEntryOption | null): void {
        this.settle(choice);
        this.close();
    }

    /** Разрешает промис один раз. */
    private settle(choice: UserEntryOption | null): void {
        if (this.settled) return;
        this.settled = true;
        this.resolveChoice(choice);
    }
}
