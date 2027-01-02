/**
 * Точка входа плагина Obsidian «VL Spell».
 *
 * Тонкий слой жизненного цикла (:meth:`onload`). Бизнес-логика вынесена:
 *
 * * :mod:`core` — чистая логика проверки (без Obsidian);
 * * :mod:`storage` — вшитый словарь и морфология;
 * * :mod:`editor` — интеграция с CodeMirror (линтер, контекстное меню);
 * * :mod:`commands` — команды палитры;
 * * :mod:`ui` — модальное окно и вкладка настроек.
 *
 * Основной словарь Hunspell вшит в `main.js` (в сжатом виде). Пользовательские
 * коллекции (словарь, исключения, автозамены) и настройки хранятся в одном
 * `data.json` в папке плагина (создаётся при первом запуске).
 */
import { MarkdownView, Plugin, Editor, Menu, Notice } from 'obsidian';
import { SpellcheckerCore } from './core/spellchecker-core';
import {
    SpellcheckerSettings,
    DEFAULT_SETTINGS,
    emptyCollections,
    type PersistedCollections,
    type SpellError,
} from './types';
import { loadDictionary, LoadDataResult } from './storage/loader';
import { embeddedExtraWords, embeddedSurnames } from './storage/embedded';
import type { WordIndex } from './core/word-index';
import { LEGACY_FILES, MORPH_ARCHIVE_NAME, MORPH_REPO } from './storage/constants';
import {
    normalizeUserDictionary,
    normalizeWordList,
    normalizeAutoReplacements,
} from './storage/parse';
import { LinterController } from './editor/linter-controller';
import { handleEditorMenu, ContextMenuContext } from './editor/context-menu';
import { SpellcheckerSettingTab } from './ui/settings-tab';
import { checkCurrentNote } from './commands/check-current-note';
import { checkAllNestedNotes, checkVaultNotes } from './commands/check-all-nested';
import { addWordToDictionary } from './commands/add-word-to-dictionary';
import { checkGrammarCommand } from './commands/check-grammar';
import { exportDictionaries, importDictionaries } from './commands/dictionary-io';
import { resolveLocale, setLocale, t } from './i18n';
import { loadMorphology } from './storage/morph-loader';
import { downloadAndInstallMorphology } from './storage/morph-installer';
import { checkGrammar, type MorphAnalyzer, type GrammarIssue } from './core/morphology';
import { checkTextStyle } from './core/text-checks';
import { checkLexical } from './core/lexical';
import { intersectsIgnored, maskIgnoredRegions, type IgnoredRange } from './core/mask';
import { userPatternRanges } from './core/ignore-zones';
import { parseDicWords } from './core/dic-words';
import {
    publishToVlTools,
    unpublishFromVlTools,
    VL_API_VERSION,
    type VlEditorContext,
    type VlHandlersProvider,
} from './vl-api';

/** Состояние основного словаря (для UI). */
type DictionaryState = 'none' | 'loading' | 'ready' | 'error';

/** Папка в хранилище с пользовательскими словарями (`.dic`/`.txt`). */
const DICT_FOLDER = 'vl-spell-dicts';

/** Булевы настройки, импортируемые из файла обмена. */
const BOOL_SETTINGS = [
    'liveCheck', 'liveGrammar', 'checkUppercase', 'checkWithDigits', 'checkKeyboardLayout',
    'checkYo', 'checkLexical', 'autoLanguage', 'useAutoReplacements',
] as const;

/** Настройки-списки строк, импортируемые из файла обмена. */
const LIST_SETTINGS = ['ignorePatterns', 'words', 'flagWords', 'grammarIgnored'] as const;

/** Вливает булевы правила из `raw` в `target` (только уже существующие ключи). */
function mergeBoolRules(target: Record<string, boolean>, raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        if (key in target && typeof value === 'boolean') target[key] = value;
    }
}

/** Основной класс плагина Obsidian. */
export default class SpellcheckerPlugin extends Plugin {
    /** Настройки плагина (сохраняются в ``data.json``). */
    settings!: SpellcheckerSettings;

    /** Активное ядро проверки; пересоздаётся при изменении настроек. */
    spellchecker!: SpellcheckerCore;

    /** Путь к папке ``data`` внутри директории плагина (морфология). */
    public dataDir!: string;

    /** Путь к ``data.json`` плагина (настройки + коллекции). */
    public dataFile!: string;

    /** Пользовательские коллекции (часть ``data.json``). */
    private collections: PersistedCollections = emptyCollections();

    /** Нужно ли создать/дописать ``data.json`` при первом запуске. */
    private firstRun = false;

    /** Применяли ли авто-включение live-грамматики в этом сеансе. */
    private liveGrammarDefaultSet = false;

    /** Состояние основного словаря. */
    public dictionaryState: DictionaryState = 'none';

    /** Формат загруженного словаря. */
    public dictionaryFormat: 'hunspell' | 'none' = 'none';

    /** Число слов в загруженном словаре. */
    public dictionarySize = 0;

    /** Морфологический анализатор (необязательно). */
    public morphology: MorphAnalyzer | null = null;

    /** Индекс фамилий (строится лениво в фоне). */
    private surnamesIndex: WordIndex | null = null;

    /** Индекс дополнительных слов (строится лениво в фоне). */
    private extraIndex: WordIndex | null = null;

    /** Слова из .dic/.txt-файлов пользователя (папка `vl-spell-dicts`). */
    private dictFileWords: Set<string> = new Set();

    /** Кэш грамматических проблем по тексту (один последний текст). */
    private grammarCache: { text: string; issues: GrammarIssue[] } | null = null;

    /** Грамматические «слова», скрытые до перезапуска (текущая сессия). */
    private readonly grammarSessionIgnored = new Set<string>();

    /** Проверки оформления отключены до перезапуска (текущая сессия). */
    private styleSessionDisabled = false;

    /** Контроллер линтера CodeMirror (регистрация и перезапуск). */
    private linterController!: LinterController;

    /** Промис текущей/последней загрузки словаря. */
    private dictionaryLoadPromise: Promise<LoadDataResult> | null = null;

    /**
     * Инициализация плагина. Основной словарь грузится асинхронно в фоне,
     * чтобы не блокировать запуск Obsidian.
     */
    async onload(): Promise<void> {
        // Надёжные пути: manifest.dir — официальный, не зависит от configDir.
        this.dataDir = `${this.manifest.dir}/data`;
        this.dataFile = `${this.manifest.dir}/data.json`;

        await this.loadSettings();
        setLocale(resolveLocale(this.settings.language));
        await this.ensureDataDir();

        this.reinitSpellchecker();

        // Создаём/мигрируем data.json при первом запуске.
        if (this.firstRun) await this.saveSettings();

        // Линтер регистрируется ОДИН РАЗ.
        this.linterController = new LinterController(
            this,
            () => this.spellchecker,
            () => this.settings.liveCheck,
            (text) => this.grammarDiagnostics(text),
            (text, ranges) => this.styleDiagnostics(text, ranges),
            () => this.settings.autoLanguage,
            (text) => userPatternRanges(text, this.settings.ignorePatterns),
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
            id: 'check-vault',
            name: t('commands.checkVault'),
            callback: () => checkVaultNotes(this),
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

        this.addCommand({
            id: 'export-dictionaries',
            name: t('commands.exportDictionaries'),
            callback: () => { void exportDictionaries(this); },
        });
        this.addCommand({
            id: 'import-dictionaries',
            name: t('commands.importDictionaries'),
            callback: () => { void importDictionaries(this); },
        });
        this.addCommand({
            id: 'skip-style-session',
            name: t('commands.skipStyleSession'),
            callback: () => {
                this.disableStyleForSession();
                new Notice(t('notices.styleDisabled'));
            },
        });
        this.addCommand({
            id: 'reload-dictionaries',
            name: t('commands.reloadDictFiles'),
            callback: () => {
                void this.loadDictionaryFiles().then(() => new Notice(t('notices.dictFilesReloaded')));
            },
        });

        this.registerEvent(
            this.app.workspace.on('editor-menu', (menu: Menu, editor: Editor) => {
                const ctx: ContextMenuContext = {
                    app: this.app,
                    spellchecker: this.spellchecker,
                    updateLiveCheck: () => this.updateLiveCheck(),
                    persist: () => this.saveSettings(),
                    grammarIssues: this.morphology
                        ? (text: string) => this.grammarIssues(text)
                        : undefined,
                    checkGrammar: this.morphology
                        ? (ed: Editor) => checkGrammarCommand(this, ed)
                        : undefined,
                };
                handleEditorMenu(menu, editor, ctx);
            }),
        );

        // Публикуем обработчики для тулбара vl-tools (если он есть): сразу в
        // onload и после готовности workspace — порядок загрузки плагинов не
        // гарантирован.
        this.publishVlApi();
        this.app.workspace.onLayoutReady(() => this.publishVlApi());

        // Фоновая загрузка словаря — не блокируем onload.
        this.startDictionaryLoad();

        // Морфология (опционально): грузится в фоне, подключается к ядру.
        this.startMorphologyLoad();

        // Словари фамилий и дополнительных слов строятся в фоне (не блокируя старт).
        this.loadWordListsInBackground();

        // Пользовательские словари-файлы (.dic/.txt) из папки хранилища.
        void this.loadDictionaryFiles();
    }

    /**
     * Загружает пользовательские словари из папки `vl-spell-dicts` в хранилище
     * (`.dic` и `.txt`, по слову в строке) и подключает их к ядру.
     */
    async loadDictionaryFiles(): Promise<void> {
        const words = new Set<string>();
        const adapter = this.app.vault.adapter;
        try {
            if (await adapter.exists(DICT_FOLDER)) {
                const listing = await adapter.list(DICT_FOLDER);
                for (const path of listing.files) {
                    if (!/\.(dic|txt)$/i.test(path)) continue;
                    try {
                        for (const w of parseDicWords(await adapter.read(path))) words.add(w);
                    } catch (e) {
                        console.error(`[Spellchecker] Не удалось прочитать ${path}`, e);
                    }
                }
            }
        } catch (e) {
            console.error('[Spellchecker] Не удалось прочитать папку словарей', e);
        }
        this.dictFileWords = words;
        if (this.spellchecker) {
            this.spellchecker.userWords = new Set([
                ...this.settings.words.map((w) => w.toLowerCase()),
                ...this.dictFileWords,
            ]);
            this.updateLiveCheck();
        }
    }

    /** Строит индексы фамилий и дополнительных слов в фоне, подключает к ядру. */
    private loadWordListsInBackground(): void {
        window.setTimeout(() => {
            try {
                this.surnamesIndex = embeddedSurnames();
                this.spellchecker.surnames = this.surnamesIndex;
            } catch (e) {
                console.error('[Spellchecker] Не удалось загрузить словарь фамилий', e);
            }
            try {
                this.extraIndex = embeddedExtraWords();
                this.spellchecker.extraWords = this.extraIndex;
            } catch (e) {
                console.error('[Spellchecker] Не удалось загрузить дополнительные слова', e);
            }
            this.updateLiveCheck();
        }, 0);
    }

    /** Выгрузка плагина: снимаем обработчики с тулбара `vl-tools`. */
    onunload(): void {
        unpublishFromVlTools(this.app, this.manifest.id);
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

    /** Текст статуса морфологии для интерфейса (локализованный). */
    morphologyStatusText(): string {
        return this.morphology
            ? t('settings.morphology.loaded')
            : t('settings.morphology.missing');
    }

    /** URL архива морфологии в текущем релизе GitHub. */
    private morphologyArchiveUrl(): string {
        return `https://github.com/${MORPH_REPO}/releases/download/${this.manifest.version}/${MORPH_ARCHIVE_NAME}`;
    }

    /**
     * Скачивает и устанавливает морфологию из релиза, затем подключает её к ядру.
     *
     * :returns: Promise без значения.
     */
    async installMorphology(): Promise<void> {
        new Notice(t('notices.morphDownloading'));
        try {
            await downloadAndInstallMorphology(
                this.app,
                this.morphologyArchiveUrl(),
                `${this.dataDir}/morph`,
            );
            const morph = await loadMorphology(this.app, `${this.dataDir}/morph`);
            this.morphology = morph;
            this.spellchecker?.setMorphology(morph);
            this.migrateUserDictionary();
            this.enableLiveGrammarOnFirstRun();
            this.updateLiveCheck();
            new Notice(morph ? t('notices.morphInstalled') : t('notices.morphFailed'));
        } catch (e) {
            console.error('[Spellchecker] Не удалось установить морфологию', e);
            new Notice(t('notices.morphFailed'));
        }
    }

    /** Ожидает завершения текущей загрузки словаря. */
    async ensureDictionariesLoaded(): Promise<LoadDataResult | null> {
        return this.dictionaryLoadPromise ? await this.dictionaryLoadPromise : null;
    }

    /** Создаёт новое ядро с текущими настройками (перенося готовый словарь). */
    reinitSpellchecker(): void {
        const prevDictionary = this.spellchecker?.dictionary;
        const prevEnglish = this.spellchecker?.englishDictionary ?? null;
        const prevSurnames = this.spellchecker?.surnames ?? null;
        const prevExtra = this.spellchecker?.extraWords ?? null;
        const prevLoaded = this.spellchecker?.dictionaryLoaded ?? false;
        this.spellchecker = new SpellcheckerCore(
            this.settings.checkUppercase,
            this.settings.checkWithDigits,
            this.settings.useAutoReplacements,
            this.settings.checkKeyboardLayout,
        );
        if (prevDictionary) {
            this.spellchecker.dictionary = prevDictionary;
            this.spellchecker.dictionaryLoaded = prevLoaded;
        }
        this.spellchecker.englishDictionary = prevEnglish;
        this.spellchecker.surnames = this.surnamesIndex ?? prevSurnames;
        this.spellchecker.extraWords = this.extraIndex ?? prevExtra;
        this.spellchecker.checkYo = this.settings.checkYo;
        this.spellchecker.userWords = new Set([
            ...this.settings.words.map((w) => w.toLowerCase()),
            ...this.dictFileWords,
        ]);
        this.spellchecker.flagWords = new Set(this.settings.flagWords.map((w) => w.toLowerCase()));
        this.spellchecker.setMorphology(this.morphology);
        this.applyCollections(this.spellchecker);
    }

    /** Заменяет пользовательские коллекции (импорт), сохраняет и обновляет. */
    async replaceCollections(collections: PersistedCollections): Promise<void> {
        this.collections = collections;
        this.applyCollections(this.spellchecker);
        this.grammarCache = null;
        await this.saveSettings();
        this.updateLiveCheck();
    }

    /**
     * Применяет импортированные настройки (из файла обмена). Перезаписываются
     * только известные ключи корректного типа; структуры правил вливаются.
     */
    applyImportedSettings(raw: unknown): void {
        if (!raw || typeof raw !== 'object') return;
        const rec = raw as Record<string, unknown>;
        const s = this.settings as unknown as Record<string, unknown>;
        for (const key of BOOL_SETTINGS) {
            if (typeof rec[key] === 'boolean') s[key] = rec[key];
        }
        if (rec.language === 'ru' || rec.language === 'en' || rec.language === 'auto') {
            this.settings.language = rec.language;
        }
        for (const key of LIST_SETTINGS) {
            if (Array.isArray(rec[key])) {
                s[key] = (rec[key] as unknown[]).filter((x) => typeof x === 'string');
            }
        }
        mergeBoolRules(this.settings.grammarRules, rec.grammarRules);
        mergeBoolRules(this.settings.styleRules, rec.styleRules);
    }

    /** Применяет пользовательские коллекции к ядру. */
    private applyCollections(core: SpellcheckerCore): void {
        core.setUserDictionary(this.collections.userDictionary);
        core.ignoredWords.clear();
        for (const word of this.collections.ignoredWords) core.ignoredWords.add(word);
        core.autoReplacements = [...this.collections.autoReplacements];
    }

    /** Строит основной словарь Hunspell из вшитых данных в текущее ядро. */
    async reloadDictionaries(): Promise<LoadDataResult> {
        return await loadDictionary(this.spellchecker);
    }

    /** Переинициализирует ядро, перезагружает словарь и обновляет live-проверку. */
    async reinitAndReload(): Promise<void> {
        this.reinitSpellchecker();
        this.dictionaryState = 'loading';
        this.dictionaryLoadPromise = this.reloadDictionaries();
        this.applyLoadResult(await this.dictionaryLoadPromise);
        this.migrateUserDictionary();
        this.updateLiveCheck();
    }

    /** Перезапускает линтер во всех открытых редакторах. */
    updateLiveCheck(): void {
        this.linterController?.updateLiveCheck();
    }

    /** Запускает фоновую загрузку словаря и обновляет статус. */
    private startDictionaryLoad(): void {
        this.dictionaryState = 'loading';
        this.dictionaryLoadPromise = this.reloadDictionaries()
            .then((result) => {
                this.applyLoadResult(result);
                this.migrateUserDictionary();
                this.updateLiveCheck();
                return result;
            })
            .catch((e) => {
                console.error('[Spellchecker] Ошибка фоновой загрузки словаря', e);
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
            this.spellchecker?.setMorphology(morph);
            this.migrateUserDictionary();
            this.enableLiveGrammarOnFirstRun();
            if (morph) this.updateLiveCheck();
        });
    }

    /**
     * При первом запуске включает live-грамматику, если морфология доступна.
     *
     * Пользовательские настройки существующих установок не трогаются: срабатывает
     * только когда ``data.json`` ещё не было (новая установка).
     */
    private enableLiveGrammarOnFirstRun(): void {
        if (this.liveGrammarDefaultSet || !this.firstRun || !this.morphology) return;
        this.liveGrammarDefaultSet = true;
        if (this.settings.liveGrammar) return;
        this.settings.liveGrammar = true;
        void this.saveSettings();
    }

    /**
     * Мигрирует легаси-записи словаря («как есть» → основа+характеристики)
     * и сохраняет `data.json`, если что-то обновилось.
     */
    private migrateUserDictionary(): void {
        if (!this.morphology) return;
        if (this.spellchecker.upgradeUserDictionary()) void this.saveSettings();
    }

    /**
     * Проверка орфографии по «прозе»: код, ссылки и frontmatter пропускаются.
     *
     * Позиции ошибок указывают на исходный текст (замена пробелами сохраняет
     * длину), поэтому замены в редакторе остаются корректными.
     */
    checkProseText(text: string): SpellError[] {
        return this.spellchecker.checkText(maskIgnoredRegions(text));
    }

    /** 100%-уверенные автоисправления по «прозе» (код/ссылки пропускаются). */
    proseAutoFixes(text: string): { from: number; to: number; replacement: string }[] {
        return this.spellchecker.getAutoFixes(maskIgnoredRegions(text));
    }

    /**
     * Грамматические проблемы текста (с учётом словаря исключений и правил).
     *
     * Непроверяемые области (код/ссылки/frontmatter) маскируются; маскирование
     * идемпотентно, поэтому можно вызывать и с уже замаскированным текстом.
     */
    grammarIssues(text: string): GrammarIssue[] {
        if (!this.morphology) return [];
        const masked = maskIgnoredRegions(text);
        if (this.grammarCache && this.grammarCache.text === masked) return this.grammarCache.issues;
        const ignored = new Set([
            ...this.settings.grammarIgnored.map((s) => s.toLowerCase()),
            ...this.grammarSessionIgnored,
        ]);
        const issues = checkGrammar(this.morphology, masked, ignored, this.settings.grammarRules);
        this.grammarCache = { text: masked, issues };
        return issues;
    }

    /** Скрывает грамматическую проблему до перезапуска Obsidian (сессия). */
    skipGrammarForSession(word: string): void {
        this.grammarSessionIgnored.add(word.toLowerCase());
        this.grammarCache = null;
        this.updateLiveCheck();
    }

    /** Отключает проверки оформления и лексики до перезапуска Obsidian. */
    disableStyleForSession(): void {
        this.styleSessionDisabled = true;
        this.updateLiveCheck();
    }

    /** Грамматические диагностики для live-линтера (пусто, если выключено). */
    private grammarDiagnostics(text: string): Array<{ from: number; to: number; message: string; replacement?: string }> {
        if (!this.morphology || !this.settings.liveGrammar) return [];
        // Подчёркиваем только проблемы с готовой заменой: без неё подсказка
        // недоступна (инлайновые тултипы отключены), и слово «висит» впустую.
        return this.grammarIssues(text)
            .filter((issue) => issue.replacements.length > 0)
            .map((issue) => ({
                from: issue.from,
                to: issue.to,
                message: t(issue.messageKey, issue.params),
                replacement: issue.replacements[0],
            }));
    }

    /**
     * Диагностики оформления для live-линтера (пробелы/пунктуация/регистр).
     *
     * Считаются по **сырому** тексту (замена пробелами исказила бы пробелы и
     * регистр), затем отбрасываются те, что попали в непроверяемые области.
     */
    private styleDiagnostics(
        raw: string,
        ranges: ReadonlyArray<IgnoredRange>,
    ): Array<{ from: number; to: number; message: string; replacement?: string }> {
        if (this.styleSessionDisabled) return [];
        const issues = [
            ...checkTextStyle(raw, this.settings.styleRules),
            ...(this.settings.checkLexical ? checkLexical(raw) : []),
        ];
        return issues
            .filter((issue) => !intersectsIgnored(issue.from, issue.to, ranges))
            .map((issue) => ({
                from: issue.from,
                to: issue.to,
                message: t(issue.messageKey, issue.params),
                replacement: issue.replacement,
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
     * Названия передаются локализованными (`title`); `titleKey` оставлен
     * заделом под общий слой i18n.
     *
     * :returns: ``undefined``.
     */
    private publishVlApi(): void {
        const currentEditor = (ctx: VlEditorContext): Editor | null =>
            ctx.editor ?? this.getActiveEditor();
        const withEditor = (action: (editor: Editor) => void) =>
            (ctx: VlEditorContext): void => {
                const editor = currentEditor(ctx);
                if (editor) action(editor);
            };
        const commandId = (id: string): string => `${this.manifest.id}:${id}`;

        const provider: VlHandlersProvider = {
            pluginId: this.manifest.id,
            pluginName: this.manifest.name,
            version: VL_API_VERSION,
            groups: [
                {
                    id: 'check',
                    title: t('vl.group.check'),
                    titleKey: 'vl.group.check',
                    icon: 'spell-check',
                    order: 50,
                },
                {
                    id: 'dictionary',
                    title: t('vl.group.dictionary'),
                    titleKey: 'vl.group.dictionary',
                    icon: 'book-plus',
                    order: 51,
                },
            ],
            handlers: [
                {
                    id: 'check-current-note',
                    title: t('commands.checkCurrentNote'),
                    titleKey: 'commands.checkCurrentNote',
                    group: 'check',
                    icon: 'file-check',
                    command: commandId('check-current-note'),
                    available: (ctx: VlEditorContext) => Boolean(currentEditor(ctx)),
                    run: withEditor((editor) => { void checkCurrentNote(this, editor); }),
                },
                {
                    id: 'check-all-nested-notes',
                    title: t('commands.checkAllNested'),
                    titleKey: 'commands.checkAllNested',
                    group: 'check',
                    icon: 'files',
                    command: commandId('check-all-nested-notes'),
                    run: () => checkAllNestedNotes(this),
                },
                {
                    id: 'check-vault',
                    title: t('commands.checkVault'),
                    titleKey: 'commands.checkVault',
                    group: 'check',
                    icon: 'files',
                    command: commandId('check-vault'),
                    run: () => { void checkVaultNotes(this); },
                },
                {
                    id: 'check-grammar',
                    title: t('commands.checkGrammar'),
                    titleKey: 'commands.checkGrammar',
                    group: 'check',
                    icon: 'languages',
                    command: commandId('check-grammar'),
                    available: (ctx: VlEditorContext) => Boolean(currentEditor(ctx)),
                    run: withEditor((editor) => checkGrammarCommand(this, editor)),
                },
                {
                    id: 'add-word-to-dictionary',
                    title: t('commands.addWordToDictionary'),
                    titleKey: 'commands.addWordToDictionary',
                    group: 'dictionary',
                    icon: 'book-plus',
                    command: commandId('add-word-to-dictionary'),
                    available: (ctx: VlEditorContext) => Boolean(currentEditor(ctx)),
                    run: withEditor((editor) => { void addWordToDictionary(this, editor); }),
                },
                {
                    id: 'export-dictionaries',
                    title: t('commands.exportDictionaries'),
                    titleKey: 'commands.exportDictionaries',
                    group: 'dictionary',
                    icon: 'download',
                    command: commandId('export-dictionaries'),
                    run: () => { void exportDictionaries(this); },
                },
                {
                    id: 'import-dictionaries',
                    title: t('commands.importDictionaries'),
                    titleKey: 'commands.importDictionaries',
                    group: 'dictionary',
                    icon: 'upload',
                    command: commandId('import-dictionaries'),
                    run: () => { void importDictionaries(this); },
                },
            ],
        };
        publishToVlTools(this.app, provider);
    }

    /**
     * Загружает настройки и пользовательские коллекции из `data.json`.
     *
     * Правила:
     * * **новая установка** (нет `data.json` и нет старых файлов) — словари пустые;
     * * **обновление** (`data.json` есть) — коллекции берутся из него;
     * * **обновление со старой версии** (`data.json` нет, но есть
     *   `data/{user_dictionary,ignored_words,auto_replacements}.json`) — старые
     *   словари переносятся в `data.json`.
     */
    async loadSettings(): Promise<void> {
        const raw = await this.loadData() as Record<string, unknown> | null;
        const data = raw ?? {};

        const settings = Object.assign({}, DEFAULT_SETTINGS, data) as Record<string, unknown>;
        delete settings.userDictionary;
        delete settings.ignoredWords;
        delete settings.autoReplacements;
        this.settings = settings as unknown as SpellcheckerSettings;

        const hasCollections = 'userDictionary' in data
            || 'ignoredWords' in data
            || 'autoReplacements' in data;
        if (hasCollections) {
            this.collections = {
                userDictionary: normalizeUserDictionary(data.userDictionary),
                ignoredWords: normalizeWordList(data.ignoredWords),
                autoReplacements: normalizeAutoReplacements(data.autoReplacements),
            };
            this.firstRun = false;
        } else {
            this.collections = await this.loadLegacyCollections();
            this.firstRun = true;
        }
    }

    /**
     * Читает старые файлы коллекций из папки ``data`` (миграция при обновлении).
     *
     * На новой установке файлов нет — возвращаются пустые коллекции.
     */
    private async loadLegacyCollections(): Promise<PersistedCollections> {
        const [userDictionary, ignoredWords, autoReplacements] = await Promise.all([
            this.readLegacyJson(LEGACY_FILES.userDictionary).then(normalizeUserDictionary),
            this.readLegacyJson(LEGACY_FILES.ignoredWords).then(normalizeWordList),
            this.readLegacyJson(LEGACY_FILES.autoReplacements).then(normalizeAutoReplacements),
        ]);
        return { userDictionary, ignoredWords, autoReplacements };
    }

    /** Читает один старый JSON коллекции (или `[]`, если файла нет). */
    private async readLegacyJson(name: string): Promise<unknown> {
        const path = `${this.dataDir}/${name}`;
        try {
            if (!(await this.app.vault.adapter.exists(path))) return [];
            return JSON.parse(await this.app.vault.adapter.read(path)) as unknown;
        } catch (e) {
            console.error(`[Spellchecker] Не удалось прочитать ${path}`, e);
            return [];
        }
    }

    /** Сохраняет настройки и пользовательские коллекции в `data.json`. */
    async saveSettings(): Promise<void> {
        // Правила/исключения грамматики могли измениться — сбрасываем кэш.
        this.grammarCache = null;
        if (this.spellchecker) {
            this.collections = {
                userDictionary: [...this.spellchecker.getUserEntries()],
                ignoredWords: [...this.spellchecker.ignoredWords],
                autoReplacements: [...this.spellchecker.autoReplacements],
            };
        }
        await this.saveData({ ...this.settings, ...this.collections });
    }
}
