/**
 * Вкладка настроек плагина.
 *
 * Настройки описываются **декларативно** в `getSettingDefinitions()`
 * (Obsidian 1.13+): Obsidian сам рендерит контролы, сохраняет значения и
 * индексирует их в поиске. `display()` не используется.
 *
 * Все строки — через `t()` из i18n.
 */
import { App, PluginSettingTab, type SettingDefinitionItem } from 'obsidian';
import type SpellcheckerPlugin from '../main';
import { t, detectLocale, nativeName } from '../i18n';
import type { AutoReplacement, LanguageSetting } from '../types';

export class SpellcheckerSettingTab extends PluginSettingTab {
    constructor(app: App, private readonly plugin: SpellcheckerPlugin) {
        super(app, plugin);
    }

    /** Декларативное описание настроек (Obsidian ≥ 1.13). */
    getSettingDefinitions(): SettingDefinitionItem[] {
        const dataFile = this.plugin.dataFile;

        return [
            {
                name: t('settings.titleVersion', { version: this.plugin.manifest.version }),
                render: (setting) => { setting.setHeading(); },
            },

            // ─── Язык интерфейса ────────────────────────────────────────
            {
                name: t('settings.language.name'),
                desc: t('settings.language.desc'),
                render: (setting) => {
                    const detected = nativeName(detectLocale());
                    setting.addDropdown((dd) => dd
                        .addOption('auto', t('settings.language.auto', { detected }))
                        .addOption('ru', t('settings.language.ru'))
                        .addOption('en', t('settings.language.en'))
                        .setValue(this.plugin.settings.language)
                        .onChange((value) => {
                            this.plugin.settings.language = value as LanguageSetting;
                            void this.plugin.saveSettings()
                                .then(() => this.plugin.refreshLocale())
                                .then(() => this.update());
                        }));
                },
            },

            // ─── Проверка ───────────────────────────────────────────────
            {
                name: t('settings.live.name'),
                desc: t('settings.live.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.liveCheck)
                        .onChange((value) => {
                            this.plugin.settings.liveCheck = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.liveGrammar.name'),
                desc: t('settings.liveGrammar.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.liveGrammar)
                        .onChange((value) => {
                            this.plugin.settings.liveGrammar = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarIgnored.name'),
                desc: t('settings.grammarIgnored.desc'),
                render: (setting) => {
                    setting.addTextArea((area) => {
                        area.setValue(this.plugin.settings.grammarIgnored.join('\n'))
                            .onChange((value) => {
                                this.plugin.settings.grammarIgnored = value
                                    .split('\n').map((line) => line.trim()).filter((line) => line.length > 0);
                                void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                            });
                        area.inputEl.rows = 4;
                        area.inputEl.addClass('vl-spell-textarea');
                    });
                },
            },
            {
                name: t('settings.grammarRule.adjNoun.name'),
                desc: t('settings.grammarRule.adjNoun.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['agreement-adj-noun'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['agreement-adj-noun'] = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarRule.numNoun.name'),
                desc: t('settings.grammarRule.numNoun.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['agreement-num-noun'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['agreement-num-noun'] = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarRule.subjectPredicate.name'),
                desc: t('settings.grammarRule.subjectPredicate.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['agreement-subject-predicate'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['agreement-subject-predicate'] = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarRule.punctuation.name'),
                desc: t('settings.grammarRule.punctuation.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules.punctuation)
                        .onChange((value) => {
                            this.plugin.settings.grammarRules.punctuation = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.uppercase.name'),
                desc: t('settings.uppercase.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.checkUppercase)
                        .onChange((value) => {
                            this.plugin.settings.checkUppercase = value;
                            void this.plugin.saveSettings().then(() => this.plugin.reinitAndReload());
                        }));
                },
            },
            {
                name: t('settings.digits.name'),
                desc: t('settings.digits.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.checkWithDigits)
                        .onChange((value) => {
                            this.plugin.settings.checkWithDigits = value;
                            void this.plugin.saveSettings().then(() => this.plugin.reinitAndReload());
                        }));
                },
            },
            {
                name: t('settings.keyboardLayout.name'),
                desc: t('settings.keyboardLayout.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.checkKeyboardLayout)
                        .onChange((value) => {
                            this.plugin.settings.checkKeyboardLayout = value;
                            void this.plugin.saveSettings().then(() => this.plugin.reinitAndReload());
                        }));
                },
            },
            {
                name: t('settings.autoreplace.name'),
                desc: t('settings.autoreplace.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.useAutoReplacements)
                        .onChange((value) => {
                            this.plugin.settings.useAutoReplacements = value;
                            void this.plugin.saveSettings().then(() => this.plugin.reinitAndReload());
                        }));
                },
            },

            // ─── Словарь автозамен ──────────────────────────────────────
            {
                name: t('settings.autoreplace.heading'),
                desc: t('settings.autoreplace.hint'),
                cls: 'spellcheck-autoreplacements-setting',
                render: (setting) => {
                    setting.addTextArea((textArea) => {
                        textArea
                            .setPlaceholder(t('settings.autoreplace.placeholder'))
                            .setValue(this.plugin.spellchecker.autoReplacements
                                .map((r) => `${r.pattern}:${r.replacement}`)
                                .join('\n'));
                        textArea.inputEl.rows = 10;
                        textArea.inputEl.addClass('vl-spell-textarea');
                        textArea.inputEl.addClass('vl-spell-textarea-mono');
                        textArea.onChange((value) => { void this.saveAutoReplacementsFromText(value); });
                    });
                },
            },

            // ─── Морфология ─────────────────────────────────────────────
            {
                name: t('settings.morphology.name'),
                desc: this.plugin.morphologyStatusText(),
                render: (setting) => {
                    setting.addButton((button) => button
                        .setButtonText(this.plugin.morphology
                            ? t('settings.morphology.reinstall')
                            : t('settings.morphology.install'))
                        .onClick(() => {
                            button.setDisabled(true);
                            button.setButtonText(t('settings.morphology.downloading'));
                            void this.plugin.installMorphology().finally(() => this.update());
                        }));
                },
            },

            // ─── Словари ────────────────────────────────────────────────
            {
                name: t('settings.dictionaries.heading'),
                desc: t('settings.dictionaries.info', {
                    file: dataFile,
                    status: this.plugin.dictionaryStatusText(),
                }),
                render: () => { /* только информация */ },
            },
        ];
    }

    /** Разбирает текст и сохраняет правила автозамены, обновляя ядро. */
    private async saveAutoReplacementsFromText(value: string): Promise<void> {
        const replacements: AutoReplacement[] = [];
        for (const line of value.split('\n').map((l) => l.trim()).filter((l) => l.length > 0)) {
            const idx = line.indexOf(':');
            if (idx > 0 && idx < line.length - 1) {
                const pattern = line.slice(0, idx).trim();
                const replacement = line.slice(idx + 1).trim();
                if (pattern && replacement) replacements.push({ pattern, replacement });
            }
        }
        this.plugin.spellchecker.autoReplacements = replacements;
        this.plugin.spellchecker.clearSuggestionsCache();
        await this.plugin.saveSettings();
        this.plugin.updateLiveCheck();
    }
}
