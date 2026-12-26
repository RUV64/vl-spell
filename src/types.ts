/**
 * Общие типы и значения настроек по умолчанию.
 *
 * Модуль не зависит от Obsidian API (только типы) и может безопасно
 * импортироваться в юнит-тестах и в чистой логике ядра.
 */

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

/** Настройка «Язык интерфейса». `auto` — по системе. */
export type LanguageSetting = 'auto' | 'ru' | 'en';

/** Идентификаторы правил грамматики (совпадают с `GrammarKind`). */
export type GrammarRuleId =
    | 'agreement-adj-noun'
    | 'agreement-num-noun'
    | 'agreement-subject-predicate'
    | 'punctuation';

/** Включённые правила грамматики. */
export type GrammarRules = Record<GrammarRuleId, boolean>;

/**
 * Настройки плагина, сохраняемые в ``data.json`` Obsidian.
 */
export interface SpellcheckerSettings {
    /** Включён ли live-режим (подчёркивание ошибок в редакторе). */
    liveCheck: boolean;
    /** Подсвечивать грамматические проблемы в live-режиме. */
    liveGrammar: boolean;
    /** Проверять ли слова, написанные заглавными буквами. */
    checkUppercase: boolean;
    /** Проверять ли слова, содержащие цифры. */
    checkWithDigits: boolean;
    /** Использовать ли правила автозамены. */
    useAutoReplacements: boolean;
    /** Исключения грамматики: «слова» проблем, которые не показывать. */
    grammarIgnored: string[];
    /** Включённые правила грамматики. */
    grammarRules: GrammarRules;
    /** Язык интерфейса (`auto` — по языку Obsidian/системы). */
    language: LanguageSetting;
}

/** Значения настроек по умолчанию. */
export const DEFAULT_SETTINGS: SpellcheckerSettings = {
    liveCheck: true,
    liveGrammar: false,
    checkUppercase: false,
    checkWithDigits: false,
    useAutoReplacements: true,
    grammarIgnored: [],
    grammarRules: {
        'agreement-adj-noun': true,
        'agreement-num-noun': true,
        'agreement-subject-predicate': true,
        punctuation: true,
    },
    language: 'auto',
};
