/**
 * Точка входа плагина Obsidian «VL Spell».
 *
 * Тонкий слой жизненного цикла (:meth:`onload`). Бизнес-логика вынесена:
 *
 * * :mod:`core` — чистая логика проверки (без Obsidian);
 * * :mod:`storage` — загрузка/сохранение словарей (BIN/JSON);
 * * :mod:`editor` — интеграция с CodeMirror (линтер, контекстное меню);
 * * :mod:`commands` — команды палитры;
 * * :mod:`ui` — модальное окно и вкладка настроек.
 *
 * Путь к ``dataDir`` вычисляется из ``manifest.dir`` и не зависит от
 * ``configDir`` и идентификатора плагина.
 */
import { MarkdownView, Plugin, Editor, Menu } from 'obsidian';
import { SpellcheckerCore } from './core/spellchecker-core';
import { SpellcheckerSettings, DEFAULT_SETTINGS } from './types';
import { loadDataDir, LoadDataResult } from './storage/loader';
import { LinterController } from './editor/linter-controller';
import { handleEditorMenu, ContextMenuContext } from './editor/context-menu';
import { SpellcheckerSettingTab } from './ui/settings-tab';
import { checkCurrentNote } from './commands/check-current-note';
import { checkAllNestedNotes } from './commands/check-all-nested';
import { addWordToDictionary } from './commands/add-word-to-dictionary';
import { checkGrammarCommand } from './commands/check-grammar';
import { resolveLocale, setLocale, t } from './i18n';
import { loadMorphology } from './storage/morph-loader';
import { checkGrammar, type MorphAnalyzer, type GrammarIssue } from './core/morphology';
import {
    publishToVlTools,
    type VlEditorContext,
    type VlHandlersProvider,
} from './vl-api';

/** Состояние основного словаря (для UI). */
type DictionaryState = 'none' | 'loading' | 'ready' | 'error';

/** Основной класс плагина Obsidian. */
export default class SpellcheckerPlugin extends Plugin {
    /** Настройки плагина (сохраняются в ``data.json`` Obsidian). */
    settings!: SpellcheckerSettings;

    /** Активное ядро проверки; пересоздаётся при изменении настроек. */
    spellchecker!: SpellcheckerCore;

    /** Путь к папке ``data`` внутри директории плагина. */
    public dataDir!: string;

    /** Состояние основного словаря. */
    public dictionaryState: DictionaryState = 'none';

    /** Формат загруженного словаря. */
    public dictionaryFormat: 'hunspell' | 'none' = 'none';

    /** Число слов в загруженном словаре. */
    public dictionarySize = 0;

    /** Морфологический анализатор (необязательно). */
    public morphology: MorphAnalyzer | null = null;

    /** Контроллер линтера CodeMirror (регистрация и перезапуск). */
    private linterController!: LinterController;

    /** Промис текущей/последней загрузки словарей. */
    private dictionaryLoadPromise: Promise<LoadDataResult> | null = null;

    /**
     * Инициализация плагина. Основной словарь грузится асинхронно в фоне,
     * чтобы не блокировать запуск Obsidian.
     */
    async onload(): Promise<void> {
        await this.loadSettings();
        setLocale(resolveLocale(this.settings.language));

        // Надёжный путь: manifest.dir — официальный, не зависит от configDir.
        this.dataDir = `${this.manifest.dir}/data`;
        await this.ensureDataDir();

        this.reinitSpellchecker();

        // Линтер регистрируется ОДИН РАЗ.
        this.linterController = new LinterController(
            this,
            () => this.spellchecker,
            () => this.settings.liveCheck,
            (text) => this.grammarDiagnostics(text),
        );
        this.linterController.register();

        this.addSettingTab(new SpellcheckerSettingTab(this.app, this));

        this.addCommand({
            id: 'check-current-note',
            name: t('commands.checkCurrentNote'),
            editorCallback: (editor: Editor) => { void checkCurrentNote(this, editor); },
        });
        this.addCommand({
            id: 'check-all-nested-notes',
            name: t('commands.checkAllNested'),
            callback: () => checkAllNestedNotes(this),
        });
        this.addCommand({
            id: 'add-word-to-dictionary',
            name: t('commands.addWordToDictionary'),
            editorCallback: (editor: Editor) => addWordToDictionary(this, editor),
        });
        this.addCommand({
            id: 'check-grammar',
            name: t('commands.checkGrammar'),
            editorCallback: (editor: Editor) => checkGrammarCommand(this, editor),
        });

        this.registerEvent(
            this.app.workspace.on('editor-menu', (menu: Menu, editor: Editor) => {
                const ctx: ContextMenuContext = {
                    app: this.app,
                    dataDir: this.dataDir,
                    spellchecker: this.spellchecker,
                    updateLiveCheck: () => this.updateLiveCheck(),
                };
                handleEditorMenu(menu, editor, ctx);

                if (this.morphology) {
                    menu.addSeparator();
                    menu.addItem((item) =>
                        item.setTitle(t('commands.checkGrammar'))
                            .setIcon('check-check')
                            .onClick(() => checkGrammarCommand(this, editor)),
                    );
                }
            }),
        );

        // Публикуем обработчики для тулбара vl-tools (если он есть).
        this.app.workspace.onLayoutReady(() => this.publishVlApi());

        // Фоновая загрузка словарей — не блокируем onload.
        this.startDictionaryLoad();

        // Морфология (опционально): грузится в фоне, подключается к ядру.
        this.startMorphologyLoad();
    }

    /** Текст статуса словаря для интерфейса (локализованный). */
    dictionaryStatusText(): string {
        switch (this.dictionaryState) {
            case 'ready':
                return t('status.loaded', { count: this.dictionarySize.toLocaleString() });
            case 'loading':
                return t('status.loading');
            case 'error':
                return t('status.error');
            default:
                return t('status.notLoaded');
        }
    }

    /** Меняет текущую локаль по настройке (после смены языка в настройках). */
    refreshLocale(): void {
        setLocale(resolveLocale(this.settings.language));
    }

    /** Ожидает завершения текущей загрузки словарей. */
    async ensureDictionariesLoaded(): Promise<LoadDataResult | null> {
        return this.dictionaryLoadPromise ? await this.dictionaryLoadPromise : null;
    }

    /** Создаёт новое ядро с текущими настройками (перенося готовый словарь). */
    reinitSpellchecker(): void {
        const prevDictionary = this.spellchecker?.dictionary;
        const prevLoaded = this.spellchecker?.dictionaryLoaded ?? false;
        this.spellchecker = new SpellcheckerCore(
            this.settings.checkUppercase,
            this.settings.checkWithDigits,
            this.settings.useAutoReplacements,
        );
        if (prevDictionary) {
            this.spellchecker.dictionary = prevDictionary;
            this.spellchecker.dictionaryLoaded = prevLoaded;
        }
        this.spellchecker.morphology = this.morphology;
    }

    /** Перезагружает все словари в текущее ядро. */
    async reloadDictionaries(): Promise<LoadDataResult> {
        return await loadDataDir(this.app, this.dataDir, this.spellchecker);
    }

    /** Переинициализирует ядро, перезагружает словари и обновляет live-проверку. */
    async reinitAndReload(): Promise<void> {
        this.reinitSpellchecker();
        this.dictionaryState = 'loading';
        this.dictionaryLoadPromise = this.reloadDictionaries();
        this.applyLoadResult(await this.dictionaryLoadPromise);
        this.updateLiveCheck();
    }

    /** Перезапускает линтер во всех открытых редакторах. */
    updateLiveCheck(): void {
        this.linterController?.updateLiveCheck();
    }

    /** Запускает фоновую загрузку словарей и обновляет статус. */
    private startDictionaryLoad(): void {
        this.dictionaryState = 'loading';
        this.dictionaryLoadPromise = this.reloadDictionaries()
            .then((result) => {
                this.applyLoadResult(result);
                this.updateLiveCheck();
                return result;
            })
            .catch((e) => {
                console.error('[Spellchecker] Ошибка фоновой загрузки словарей', e);
                this.dictionaryState = 'error';
                this.dictionaryFormat = 'none';
                this.dictionarySize = 0;
                return { dictionaryReady: false, dictionaryFormat: 'none' as const, dictionarySize: 0 };
            });
    }

    /** Применяет результат загрузки к состоянию для UI. */
    private applyLoadResult(result: LoadDataResult): void {
        this.dictionaryFormat = result.dictionaryFormat;
        this.dictionarySize = result.dictionarySize;
        this.dictionaryState = result.dictionaryFormat !== 'none' ? 'ready' : 'none';
    }

    /** Запускает фоновую загрузку морфологии и подключает её к ядру. */
    private startMorphologyLoad(): void {
        void loadMorphology(this.app, `${this.dataDir}/morph`).then((morph) => {
            this.morphology = morph;
            if (this.spellchecker) this.spellchecker.morphology = morph;
            if (morph) this.updateLiveCheck();
        });
    }

    /** Грамматические проблемы текста (с учётом словаря исключений и правил). */
    grammarIssues(text: string): GrammarIssue[] {
        if (!this.morphology) return [];
        const ignored = new Set(this.settings.grammarIgnored.map((s) => s.toLowerCase()));
        return checkGrammar(this.morphology, text, ignored, this.settings.grammarRules);
    }

    /** Грамматические диагностики для live-линтера (пусто, если выключено). */
    private grammarDiagnostics(text: string): Array<{ from: number; to: number; message: string; replacement?: string }> {
        if (!this.morphology || !this.settings.liveGrammar) return [];
        return this.grammarIssues(text).map((issue) => ({
            from: issue.from,
            to: issue.to,
            message: t(issue.messageKey, issue.params),
            replacement: issue.replacements[0],
        }));
    }

    /** Создаёт папку ``data`` внутри директории плагина, если её нет. */
    private async ensureDataDir(): Promise<void> {
        try {
            if (!(await this.app.vault.adapter.exists(this.dataDir))) {
                await this.app.vault.adapter.mkdir(this.dataDir);
            }
        } catch (e) {
            if (!(await this.app.vault.adapter.exists(this.dataDir))) {
                console.error('[Spellchecker] Не удалось создать папку data', e);
            }
        }
    }

    /** Активный редактор (или ``null``). */
    private getActiveEditor(): Editor | null {
        return this.app.workspace.getActiveViewOfType(MarkdownView)?.editor ?? null;
    }

    /**
     * Публикует обработчики в тулбар `vl-tools` (если он загружен).
     *
     * :returns: ``undefined``.
     */
    private publishVlApi(): void {
        const provider: VlHandlersProvider = {
            pluginId: this.manifest.id,
            pluginName: this.manifest.name,
            groups: [{ id: 'spelling', titleKey: 'vl.group.spelling', order: 50 }],
            handlers: [
                {
                    id: 'check-current-note',
                    titleKey: 'commands.checkCurrentNote',
                    group: 'spelling',
                    icon: 'spell-check',
                    available: (ctx: VlEditorContext) => Boolean(ctx.editor ?? this.getActiveEditor()),
                    run: (ctx: VlEditorContext) => {
                        const editor = ctx.editor ?? this.getActiveEditor();
                        if (editor) void checkCurrentNote(this, editor);
                    },
                },
                {
                    id: 'check-all-nested-notes',
                    titleKey: 'commands.checkAllNested',
                    group: 'spelling',
                    icon: 'files',
                    run: () => checkAllNestedNotes(this),
                },
                {
                    id: 'add-word-to-dictionary',
                    titleKey: 'commands.addWordToDictionary',
                    group: 'spelling',
                    icon: 'book-plus',
                    available: (ctx: VlEditorContext) => Boolean(ctx.editor ?? this.getActiveEditor()),
                    run: (ctx: VlEditorContext) => {
                        const editor = ctx.editor ?? this.getActiveEditor();
                        if (editor) void addWordToDictionary(this, editor);
                    },
                },
                {
                    id: 'check-grammar',
                    titleKey: 'commands.checkGrammar',
                    group: 'spelling',
                    icon: 'check-check',
                    available: (ctx: VlEditorContext) => Boolean(ctx.editor ?? this.getActiveEditor()),
                    run: (ctx: VlEditorContext) => {
                        const editor = ctx.editor ?? this.getActiveEditor();
                        if (editor) checkGrammarCommand(this, editor);
                    },
                },
            ],
        };
        publishToVlTools(this.app, provider);
    }

    /** Загружает настройки, объединяя сохранённые значения со значениями по умолчанию. */
    async loadSettings(): Promise<void> {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    }

    /** Сохраняет текущие настройки плагина. */
    async saveSettings(): Promise<void> {
        await this.saveData(this.settings);
    }
}
