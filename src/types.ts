/**
 * Общие типы и значения настроек по умолчанию.
 *
 * Модуль не зависит от Obsidian API (только типы) и может безопасно
 * импортироваться в юнит-тестах и в чистой логике ядра.
 */
import type { TextIssueId } from './core/text-checks';

/**
 * Описание одной найденной орфографической ошибки.
 *
 * :ivar word: Слово с ошибкой в нормализованном виде (без невидимых символов).
 * :ivar from: Начальная позиция в исходном тексте (индекс символа, по сырой строке).
 * :ivar to: Конечная позиция в исходном тексте (индекс после последнего символа).
 * :ivar suggestions: Список предложенных вариантов исправления.
 *
 * .. note::
 *    Позиции ``from``/``to`` указывают на **сырую** строку (включая U+00AD),
 *    чтобы операция ``replaceRange`` в редакторе заменяла слово целиком.
 */
export interface SpellError {
    /** Слово с ошибкой (нормализованное — без невидимых символов). */
    word: string;
    /** Начальная позиция в тексте (индекс символа, по сырой строке). */
    from: number;
    /** Конечная позиция в тексте (индекс после последнего символа). */
    to: number;
    /** Список предложенных вариантов исправления. */
    suggestions: string[];
}

/**
 * Правило автозамены ошибочного слова на правильное.
 *
 * В JSON-файле ``auto_replacements.json`` хранится как объект
 * ``{"pattern": "...", "replacement": "..."}``.
 */
export interface AutoReplacement {
    /** Шаблон ошибочного слова (сравнение — точное, без regex). */
    pattern: string;
    /** Строка замены. */
    replacement: string;
}

/**
 * Запись пользовательского словаря (``user_dictionary.json``).
 *
 * Слово хранится так же, как в основном морфологическом словаре: **основа**
 * (``lemma`` — начальная форма) + **характеристики** (``tag`` — тег OpenCorpora).
 * Это позволяет распознавать не только введённую форму, но и все формы слова.
 *
 * Если форму определить не удалось, хранится только ``word`` («как есть»).
 */
export interface UserDictionaryEntry {
    /** Форма слова, добавленная пользователем (нормализованная). */
    word: string;
    /** Начальная форма (основа); отсутствует для неопределимых слов. */
    lemma?: string;
    /** Характеристики — тег OpenCorpora; отсутствует для неопределимых слов. */
    tag?: string;
}

/** Настройка «Язык интерфейса». `auto` — по системе. */
export type LanguageSetting = 'auto' | 'ru' | 'en';

/** Идентификаторы правил грамматики (совпадают с `GrammarKind`). */
export type GrammarRuleId =
    | 'agreement-adj-noun'
    | 'agreement-num-noun'
    | 'agreement-prep-noun'
    | 'agreement-subject-predicate'
    | 'punctuation'
    | 'punctuation-introductory'
    | 'punctuation-gerund'
    | 'punctuation-homogeneous'
    | 'punctuation-participle'
    | 'punctuation-address'
    | 'punctuation-dash'
    | 'punctuation-colon'
    | 'verb-tsya'
    | 'government';

/** Включённые правила грамматики. */
export type GrammarRules = Record<GrammarRuleId, boolean>;

/** Включённые проверки оформления (пробелы, пунктуация, регистр). */
export type StyleRules = Record<TextIssueId, boolean>;

/** Настройки плагина, сохраняемые в ``data.json`` Obsidian. */
export interface SpellcheckerSettings {
    /** Включён ли live-режим (подчёркивание ошибок в редакторе). */
    liveCheck: boolean;
    /** Подсвечивать грамматические проблемы в live-режиме. */
    liveGrammar: boolean;
    /** Проверять ли слова, написанные заглавными буквами. */
    checkUppercase: boolean;
    /** Проверять ли слова, содержащие цифры. */
    checkWithDigits: boolean;
    /** Проверять раскладку клавиатуры (лат↔кир: ``"ghbdtn"`` → «привет»). */
    checkKeyboardLayout: boolean;
    /** Ё‑фикация: помечать слова из курируемого списка как требующие «ё». */
    checkYo: boolean;
    /** Лексические проверки (плеоназмы и типовые ошибки). */
    checkLexical: boolean;
    /** Определять язык документа и не проверять нерусские заметки. */
    autoLanguage: boolean;
    /** Пользовательские regex-шаблоны: совпадения не проверяются. */
    ignorePatterns: string[];
    /** Дополнительные верные слова (и `words`-директивы в заметке). */
    words: string[];
    /** Слова, которые всегда считаются ошибкой (аналог `flagWords`). */
    flagWords: string[];
    /** Использовать ли правила автозамены. */
    useAutoReplacements: boolean;
    /** Исключения грамматики: «слова» проблем, которые не показывать. */
    grammarIgnored: string[];
    /** Включённые правила грамматики. */
    grammarRules: GrammarRules;
    /** Включённые проверки оформления (пробелы, пунктуация, регистр). */
    styleRules: StyleRules;
    /** Язык интерфейса (`auto` — по языку Obsidian/системы). */
    language: LanguageSetting;
}

/** Значения настроек по умолчанию. */
export const DEFAULT_SETTINGS: SpellcheckerSettings = {
    liveCheck: true,
    liveGrammar: false,
    checkUppercase: false,
    checkWithDigits: false,
    checkKeyboardLayout: true,
    checkYo: false,
    checkLexical: true,
    autoLanguage: true,
    ignorePatterns: [],
    words: [],
    flagWords: [],
    useAutoReplacements: true,
    grammarIgnored: [],
    grammarRules: {
        'agreement-adj-noun': true,
        'agreement-num-noun': true,
        'agreement-prep-noun': true,
        'agreement-subject-predicate': true,
        punctuation: true,
        'punctuation-introductory': true,
        'punctuation-gerund': true,
        'punctuation-homogeneous': true,
        'punctuation-participle': true,
        'punctuation-address': true,
        'punctuation-dash': true,
        // Экспериментальное правило (риск ложных) — по умолчанию выключено.
        'punctuation-colon': false,
        'verb-tsya': true,
        government: true,
    },
    styleRules: {
        'double-space': true,
        'space-before-punctuation': true,
        'missing-space-after-punctuation': true,
        // Строчная буква в начале предложения — потенциально шумно, по умолчанию выкл.
        capitalization: false,
        'unpaired-bracket': true,
    },
    language: 'auto',
};

/**
 * Пользовательские коллекции, сохраняемые вместе с настройками в одном
 * ``data.json`` (в папке плагина): словарь, исключения и автозамены.
 */
export interface PersistedCollections {
    /** Пользовательский словарь (основа+характеристики и «как есть»). */
    userDictionary: UserDictionaryEntry[];
    /** Постоянно игнорируемые слова. */
    ignoredWords: string[];
    /** Правила автозамены. */
    autoReplacements: AutoReplacement[];
}

/** Пустые пользовательские коллекции. */
export function emptyCollections(): PersistedCollections {
    return { userDictionary: [], ignoredWords: [], autoReplacements: [] };
}

