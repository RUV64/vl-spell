/**
 * Вкладка настроек плагина.
 *
 * Настройки описываются **декларативно** в `getSettingDefinitions()`
 * (Obsidian 1.13+): Obsidian сам рендерит контролы, сохраняет значения и
 * индексирует их в поиске. `display()` не используется.
 *
 * Все строки — через `t()` из i18n.
 */
import { App, Notice, PluginSettingTab, type SettingDefinitionItem } from 'obsidian';

/** Список непустых строк из textarea. */
function splitList(value: string): string[] {
    return value.split('\n').map((s) => s.trim()).filter((s) => s.length > 0);
}
import type SpellcheckerPlugin from '../main';
import { t, detectLocale, nativeName } from '../i18n';
import type { AutoReplacement, LanguageSetting } from '../types';
import type { TextIssueId } from '../core/text-checks';
import { exportDictionaries, importDictionaries } from '../commands/dictionary-io';

export class SpellcheckerSettingTab extends PluginSettingTab {
    constructor(app: App, private readonly plugin: SpellcheckerPlugin) {
        super(app, plugin);
    }

    /** Декларативное описание настроек (Obsidian ≥ 1.13). */
    getSettingDefinitions(): SettingDefinitionItem[] {
        const dataFile = this.plugin.dataFile;

        /** Декларация тумблера проверки оформления по её id. */
        const styleToggle = (id: TextIssueId, nameKey: string, descKey: string): SettingDefinitionItem => ({
            name: t(nameKey),
            desc: t(descKey),
            render: (setting) => {
                setting.addToggle((toggle) => toggle
                    .setValue(this.plugin.settings.styleRules[id])
                    .onChange((value) => {
                        this.plugin.settings.styleRules[id] = value;
                        void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                    }));
            },
        });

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
                name: t('settings.grammarRule.prepNoun.name'),
                desc: t('settings.grammarRule.prepNoun.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['agreement-prep-noun'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['agreement-prep-noun'] = value;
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
                name: t('settings.grammarRule.introductory.name'),
                desc: t('settings.grammarRule.introductory.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['punctuation-introductory'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['punctuation-introductory'] = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarRule.gerund.name'),
                desc: t('settings.grammarRule.gerund.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['punctuation-gerund'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['punctuation-gerund'] = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarRule.homogeneous.name'),
                desc: t('settings.grammarRule.homogeneous.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['punctuation-homogeneous'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['punctuation-homogeneous'] = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarRule.participle.name'),
                desc: t('settings.grammarRule.participle.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['punctuation-participle'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['punctuation-participle'] = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarRule.address.name'),
                desc: t('settings.grammarRule.address.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['punctuation-address'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['punctuation-address'] = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarRule.dash.name'),
                desc: t('settings.grammarRule.dash.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['punctuation-dash'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['punctuation-dash'] = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarRule.colon.name'),
                desc: t('settings.grammarRule.colon.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['punctuation-colon'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['punctuation-colon'] = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarRule.tsya.name'),
                desc: t('settings.grammarRule.tsya.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules['verb-tsya'])
                        .onChange((value) => {
                            this.plugin.settings.grammarRules['verb-tsya'] = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.grammarRule.government.name'),
                desc: t('settings.grammarRule.government.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.grammarRules.government)
                        .onChange((value) => {
                            this.plugin.settings.grammarRules.government = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },

            // ─── Проверки оформления ────────────────────────────────────
            {
                name: t('settings.style.heading'),
                render: (setting) => { setting.setHeading(); },
            },
            styleToggle('double-space', 'settings.styleRule.doubleSpace.name', 'settings.styleRule.doubleSpace.desc'),
            styleToggle('space-before-punctuation', 'settings.styleRule.spaceBefore.name', 'settings.styleRule.spaceBefore.desc'),
            styleToggle('missing-space-after-punctuation', 'settings.styleRule.missingSpaceAfter.name', 'settings.styleRule.missingSpaceAfter.desc'),
            styleToggle('capitalization', 'settings.styleRule.capitalization.name', 'settings.styleRule.capitalization.desc'),
            styleToggle('unpaired-bracket', 'settings.styleRule.unpairedBracket.name', 'settings.styleRule.unpairedBracket.desc'),

            {
                name: t('settings.lexical.name'),
                desc: t('settings.lexical.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.checkLexical)
                        .onChange((value) => {
                            this.plugin.settings.checkLexical = value;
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
                name: t('settings.yo.name'),
                desc: t('settings.yo.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.checkYo)
                        .onChange((value) => {
                            this.plugin.settings.checkYo = value;
                            void this.plugin.saveSettings().then(() => this.plugin.reinitAndReload());
                        }));
                },
            },
            {
                name: t('settings.autoLanguage.name'),
                desc: t('settings.autoLanguage.desc'),
                render: (setting) => {
                    setting.addToggle((toggle) => toggle
                        .setValue(this.plugin.settings.autoLanguage)
                        .onChange((value) => {
                            this.plugin.settings.autoLanguage = value;
                            void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                        }));
                },
            },
            {
                name: t('settings.ignorePatterns.name'),
                desc: t('settings.ignorePatterns.desc'),
                render: (setting) => {
                    setting.addTextArea((area) => {
                        area.setValue(this.plugin.settings.ignorePatterns.join('\n'))
                            .onChange((value) => {
                                this.plugin.settings.ignorePatterns = value
                                    .split('\n').map((line) => line.trim()).filter((line) => line.length > 0);
                                void this.plugin.saveSettings().then(() => this.plugin.updateLiveCheck());
                            });
                        area.inputEl.rows = 4;
                        area.inputEl.addClass('vl-spell-textarea');
                        area.inputEl.addClass('vl-spell-textarea-mono');
                    });
                },
            },
            {
                name: t('settings.words.name'),
                desc: t('settings.words.desc'),
                render: (setting) => {
                    setting.addTextArea((area) => {
                        area.setValue(this.plugin.settings.words.join('\n'))
                            .onChange((value) => {
                                this.plugin.settings.words = splitList(value);
                                void this.plugin.saveSettings().then(() => this.plugin.reinitAndReload());
                            });
                        area.inputEl.rows = 3;
                        area.inputEl.addClass('vl-spell-textarea');
                    });
                },
            },
            {
                name: t('settings.flagWords.name'),
                desc: t('settings.flagWords.desc'),
                render: (setting) => {
                    setting.addTextArea((area) => {
                        area.setValue(this.plugin.settings.flagWords.join('\n'))
                            .onChange((value) => {
                                this.plugin.settings.flagWords = splitList(value);
                                void this.plugin.saveSettings().then(() => this.plugin.reinitAndReload());
                            });
                        area.inputEl.rows = 3;
                        area.inputEl.addClass('vl-spell-textarea');
                    });
                },
            },
            {
                name: t('settings.dictFiles.name'),
                desc: t('settings.dictFiles.desc'),
                render: (setting) => {
                    setting.addButton((button) => button
                        .setButtonText(t('settings.dictFiles.reload'))
                        .onClick(() => {
                            void this.plugin.loadDictionaryFiles()
                                .then(() => new Notice(t('notices.dictFilesReloaded')));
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
            {
                name: t('settings.dictionaries.io.name'),
                desc: t('settings.dictionaries.io.desc'),
                render: (setting) => {
                    setting.addButton((button) => button
                        .setButtonText(t('settings.dictionaries.export'))
                        .onClick(() => { void exportDictionaries(this.plugin); }));
                    setting.addButton((button) => button
                        .setButtonText(t('settings.dictionaries.import'))
                        .onClick(() => { void importDictionaries(this.plugin).finally(() => this.update()); }));
                },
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
