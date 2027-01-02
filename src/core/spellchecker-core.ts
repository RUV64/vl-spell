/**
 * Ядро проверки орфографии (русский язык, движок Hunspell).
 *
 * .. module:: core.spellchecker_core
 *    :synopsis: Словари, проверка слов/текста, подсказки и автоисправления.
 *
 * Полностью офлайн. Модуль не зависит от Obsidian API. Морфология и составные
 * слова — забота движка :class:`core.hunspell.HunspellDictionary`. Пользовательский
 * и игнорируемый словари, а также правила автозамены — здесь.
 */

import { AutoReplacement, SpellError, UserDictionaryEntry } from "../types";
import {
    KEYBOARD_LATIN_TO_CYRILLIC,
    KEYBOARD_LAYOUT_STOPWORDS,
    MAX_CACHE_SIZE,
    MAX_SUGGESTIONS,
} from "./constants";
import { HunspellDictionary } from "./hunspell";
import { tryFixLatinMix } from "./latin-cyrillic";
import { toCyrillicLayout } from "./keyboard-layout";
import type { MorphAnalyzer } from "./morphology";
import { expandUserEntry, resolveUserEntry } from "./morphology/user-entry";
import { hasConfidentEnding } from "./morphology/endings";
import { reshapeSuggestions } from "./morphology/suggest";
import { matchCase } from "./morphology/case";
import { YO_WORDS } from "./yo";
import type { WordIndex } from "./word-index";
import {
    hasCyrillic as tokenizerHasCyrillic,
    isNumeric,
    iterateWords,
    normalizeForLookup,
    stripTypographyArtifacts,
} from "./tokenizer";

/**
 * Ядро спеллчекера: хранит словари, выполняет проверку и предлагает исправления.
 *
 * :param checkUppercase: Проверять ли слова, состоящие целиком из заглавных букв.
 * :param checkWithDigits: Проверять ли слова, содержащие цифры.
 * :param useAutoReplacements: Использовать ли правила автозамены.
 */
export class SpellcheckerCore {
    /** Основной словарь Hunspell (``null``, пока не загружен). */
    public dictionary: HunspellDictionary | null = null;

    /** Флаг готовности основного словаря. */
    public dictionaryLoaded = false;

    /**
     * Английский словарь Hunspell (необязательно): слова из него — не ошибки
     * раскладки. ``null``, пока не загружен.
     */
    public englishDictionary: HunspellDictionary | null = null;

    /** Пользовательский словарь (``user_dictionary.json``). */
    public readonly userDictionary: Set<string> = new Set();

    /** Записи пользовательского словаря (основа + характеристики). */
    private userEntries: UserDictionaryEntry[] = [];

    /** Постоянно игнорируемые слова (``ignored_words.json``). */
    public readonly ignoredWords: Set<string> = new Set();

    /** Слова, игнорируемые в текущей сессии (не сохраняются на диск). */
    public readonly sessionIgnored: Set<string> = new Set();

    /** Правила автозамены (``auto_replacements.json``). */
    public autoReplacements: AutoReplacement[] = [];

    /** Морфологический анализатор (необязательно; для подсказок и валидации). */
    public morphology: MorphAnalyzer | null = null;

    /** Ё‑фикация: помечать слова из списка как требующие «ё» (по умолчанию выкл.). */
    public checkYo = false;

    /** Пользовательские слова, всегда считающиеся верными (в нижнем регистре). */
    public userWords: ReadonlySet<string> = new Set();

    /** Слова, которые всегда считаются ошибкой (в нижнем регистре). */
    public flagWords: ReadonlySet<string> = new Set();

    /**
     * Индекс фамилий (необязательно): формы, которых нет в словаре/морфологии,
     * но которые являются реальными фамилиями.
     */
    public surnames: WordIndex | null = null;

    /** Дополнительные слова (неологизмы, аббревиатуры, имена) — необязательно. */
    public extraWords: WordIndex | null = null;

    /** LRU-кэш подсказок: ключ — нормализованное слово в нижнем регистре. */
    private readonly suggestionsCache = new Map<string, string[]>();

    constructor(
        public checkUppercase: boolean,
        public checkWithDigits: boolean,
        public useAutoReplacements: boolean,
        public checkKeyboardLayout: boolean = true,
    ) {}

    /** Проверяет наличие кириллицы в строке. */
    public hasCyrillic(word: string): boolean {
        return tokenizerHasCyrillic(word);
    }

    /** Снимает типографские артефакты (U+00AD, U+00A0) со строки. */
    public stripTypographyArtifacts(text: string): string {
        return stripTypographyArtifacts(text);
    }

    /** Сообщает, загружен ли основной словарь. */
    public isDictionaryReady(): boolean {
        return this.dictionaryLoaded && this.dictionary !== null;
    }

    /** Загружает записи пользовательского словаря и пересобирает формы. */
    public setUserDictionary(entries: UserDictionaryEntry[]): void {
        this.userEntries = [...entries];
        this.rebuildUserDictionary();
    }

    /** Записи пользовательского словаря (только чтение). */
    public getUserEntries(): readonly UserDictionaryEntry[] {
        return this.userEntries;
    }

    /** Добавляет запись в словарь, если такой ещё нет; пересобирает формы. */
    public addUserDictionaryEntry(entry: UserDictionaryEntry): void {
        const exists = this.userEntries.some(
            (e) => e.word === entry.word && (e.lemma ?? '') === (entry.lemma ?? ''),
        );
        if (!exists) this.userEntries.push(entry);
        this.rebuildUserDictionary();
    }

    /** Устанавливает морфологический анализатор и пересобирает формы словаря. */
    public setMorphology(morph: MorphAnalyzer | null): void {
        this.morphology = morph;
        this.rebuildUserDictionary();
    }

    /**
     * Обновляет легаси-записи «как есть» (без основы) до вида «основа+характеристики»
     * по текущей морфологии.
     *
     * Мигрируют только слова с **однозначным** окончанием (сильный сигнал части
     * речи: `-ое`, `-ый`, `-ого`, `-ешь`…). Слова с короткими неоднозначными
     * окончаниями (`-ы`, `-а`, `-и`…) остаются «как есть», чтобы не принимать
     * за формы лишние (например, `валидны` → мнимый `валидон`).
     *
     * :returns: ``true``, если хотя бы одна запись была обновлена.
     */
    public upgradeUserDictionary(): boolean {
        const morph = this.morphology;
        if (!morph) return false;

        let changed = false;
        this.userEntries = this.userEntries.map((entry) => {
            if (entry.lemma) return entry;
            const resolved = resolveUserEntry(morph, entry.word);
            if (resolved.kind === 'determined') {
                const pos = (resolved.entry.tag ?? '').split(/[,\s]/)[0];
                if (hasConfidentEnding(entry.word, pos)) {
                    changed = true;
                    return resolved.entry;
                }
            }
            return entry;
        });
        if (changed) this.rebuildUserDictionary();
        return changed;
    }

    /**
     * Пересобирает множество распознаваемых форм пользовательского словаря:
     * введённые слова плюс все формы, восстановленные из основ (лемм).
     */
    private rebuildUserDictionary(): void {
        this.userDictionary.clear();
        for (const entry of this.userEntries) {
            this.userDictionary.add(normalizeForLookup(entry.word).toLowerCase());
            if (entry.lemma && this.morphology) {
                for (const form of expandUserEntry(this.morphology, entry)) {
                    this.userDictionary.add(form);
                }
            }
        }
    }

    /** Есть ли слово в основном или пользовательском словаре. */
    private dictionaryHas(word: string): boolean {
        if (this.userDictionary.has(word.toLowerCase())) return true;
        return this.dictionary?.has(word) ?? false;
    }

    /** Известное слово: словарь (основной/пользовательский) или морфология. */
    private isKnownRussian(word: string): boolean {
        return this.dictionaryHas(word) || (this.morphology?.isKnown(word) ?? false);
    }

    /**
     * Слово набрано в неверной раскладке: только символы раскладки (буквы и
     * ``[ ] ; ' , .``), ≥4 символов, есть латинские буквы, не частое английское
     * слово, и в кириллице даёт известное русское слово (``"ghbdtn"`` → «привет»).
     */
    private isLayoutError(word: string): boolean {
        if (!this.checkKeyboardLayout) return false;
        const lower = word.toLowerCase();
        if (lower.length < 4 || KEYBOARD_LAYOUT_STOPWORDS.has(lower)) return false;
        if (!/[a-z]/.test(lower)) return false;
        for (const char of lower) {
            if (KEYBOARD_LATIN_TO_CYRILLIC[char] === undefined) return false;
        }
        const cyrillic = toCyrillicLayout(lower);
        return cyrillic !== null && this.isKnownRussian(cyrillic);
    }

    /**
     * Определяет, считается ли слово корректным (не ошибкой).
     *
     * Проверяет игнорируемые множества, словари и фильтры (прописные слова,
     * слова с цифрами).
     */
    public isWordValid(word: string): boolean {
        const normalized = normalizeForLookup(word);
        if (!normalized) return true; // слово из одних \u00AD/\u00A0

        const lower = normalized.toLowerCase();
        if (this.sessionIgnored.has(lower)) return true;
        if (this.ignoredWords.has(lower)) return true;
        if (this.userDictionary.has(lower)) return true;
        // Пользовательский «words»-список: всегда верно.
        if (this.userWords.has(lower)) return true;
        // «flagWords»: всегда ошибка (перекрывает словарь).
        if (this.flagWords.has(lower)) return false;
        // Реальная фамилия, которой нет в словаре/морфологии.
        if (this.surnames?.has(lower)) return true;
        // Дополнительные слова (неологизмы, аббревиатуры, имена).
        if (this.extraWords?.has(lower)) return true;
        // Ё‑фикация: слово из списка пишется через «ё».
        if (this.checkYo && YO_WORDS.has(lower)) return false;
        if (this.dictionary?.has(normalized)) return true;
        // Морфология: признаём слово корректным, если оно есть в OpenCorpora.
        if (this.morphology?.isKnown(normalized)) return true;

        // Чистая латиница: известное английское слово — корректно; иначе
        // ошибка только если это похоже на неверную раскладку клавиатуры.
        if (!this.hasCyrillic(normalized)) {
            if (this.englishDictionary?.has(normalized)) return true;
            return !this.isLayoutError(normalized);
        }

        if (!this.checkUppercase && /^[А-ЯЁ]+$/.test(normalized)) return true;
        if (!this.checkWithDigits && /\d/.test(normalized)) return true;

        return false;
    }

    /**
     * Возвращает варианты исправления слова (до :data:`core.constants.MAX_SUGGESTIONS`).
     *
     * Приоритет источников:
     *
     * 1. Точные автозамены (без учёта регистра, без regex);
     * 2. Исправление смешения латиницы/кириллицы (если результат есть в словаре);
     * 3. Подсказки движка Hunspell (аффиксы, замены, расстояние редактирования).
     *
     * Результат кэшируется (LRU).
     */
    public getSuggestions(word: string): string[] {
        const normalized = normalizeForLookup(word);
        if (!normalized) return [];

        const lower = normalized.toLowerCase();
        const cached = this.suggestionsCache.get(lower);
        if (cached) {
            // Настоящий LRU: отмечаем запись как «свежеиспользованную».
            this.suggestionsCache.delete(lower);
            this.suggestionsCache.set(lower, cached);
            return cached;
        }

        // Слово из «flagWords» — просто помечаем, без подсказок.
        if (this.flagWords.has(lower)) return this.cache(lower, []);

        // Ё‑фикация: предлагаем форму с «ё».
        const yo = this.checkYo ? YO_WORDS.get(lower) : undefined;
        if (yo !== undefined) return this.cache(lower, [matchCase(normalized, yo)]);

        // 1. Автозамены (точное совпадение без учёта регистра).
        if (this.useAutoReplacements) {
            for (const rule of this.autoReplacements) {
                if (rule.pattern.toLowerCase() === lower) {
                    return this.cache(lower, [rule.replacement]);
                }
            }
        }

        // 2. Латиница → кириллица: визуально похожие символы и раскладка клавиатуры.
        const fixed = this.latinCandidates(normalized).find((candidate) => this.isKnownRussian(candidate));
        if (fixed !== undefined) {
            return this.cache(lower, [fixed]);
        }

        // 3. Движок Hunspell.
        if (!this.dictionary) return this.cache(lower, []);
        let suggestions = this.cleanSuggestions(
            normalized,
            this.dictionary.suggest(normalized, MAX_SUGGESTIONS * 2),
        );

        // 4. Морфология: привести подсказки к грамматической форме исходного слова.
        if (this.morphology && suggestions.length) {
            suggestions = this.cleanSuggestions(
                normalized,
                reshapeSuggestions(this.morphology, normalized, suggestions),
            );
        }

        return this.cache(lower, suggestions);
    }

    /** Возможные исправления смешанной латиницы/кириллицы (визуально + раскладка). */
    private latinCandidates(word: string): string[] {
        const out: string[] = [];
        const visual = tryFixLatinMix(word);
        if (visual) out.push(visual);
        const layout = toCyrillicLayout(word);
        if (layout) out.push(layout);
        return out;
    }

    /**
     * Чистит подсказки движка: убирает «внутренние» заглавные (артефакт
     * кейсинга) и дубликаты без учёта регистра. Для строчного исходного слова
     * все подсказки приводятся к нижнему регистру.
     */
    private cleanSuggestions(original: string, suggestions: string[]): string[] {
        const isLower = original === original.toLowerCase();
        const seen = new Set<string>();
        const out: string[] = [];
        for (const suggestion of suggestions) {
            const value = isLower ? suggestion.toLowerCase() : suggestion;
            const key = value.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(value);
            if (out.length >= MAX_SUGGESTIONS) break;
        }
        return out;
    }

    /** Сбрасывает кэш подсказок (после изменения словарей/автозамен). */
    public clearSuggestionsCache(): void {
        this.suggestionsCache.clear();
    }

    /**
     * Быстрая проверка текста без генерации подсказок (для live-режима).
     *
     * Пока словарь не загружен, возвращает пустой список.
     */
    public checkTextFast(text: string): SpellError[] {
        if (!this.isDictionaryReady()) return [];
        const errors: SpellError[] = [];
        this.forEachUnknownWord(text, (display, from, to) => {
            errors.push({ word: display, from, to, suggestions: [] });
        });
        return errors;
    }

    /** Полная проверка текста с генерацией подсказок. */
    public checkText(text: string): SpellError[] {
        if (!this.isDictionaryReady()) return [];
        const errors: SpellError[] = [];
        this.forEachUnknownWord(text, (display, from, to) => {
            errors.push({ word: display, from, to, suggestions: this.getSuggestions(display) });
        });
        return errors;
    }

    /**
     * Возвращает 100%-уверенные исправления (латиница и автозамены).
     *
     * Позиции указывают на **сырую** строку (включая U+00AD).
     */
    public getAutoFixes(text: string): { from: number; to: number; replacement: string }[] {
        if (!this.isDictionaryReady()) return [];
        const fixes: { from: number; to: number; replacement: string }[] = [];
        const toRule = new Map(this.autoReplacements.map((r) => [r.pattern.toLowerCase(), r.replacement]));

        iterateWords(text, (raw, from, to) => {
            const display = normalizeForLookup(raw);
            if (!display || !this.hasCyrillic(display)) return;

            const fixed = tryFixLatinMix(display);
            if (fixed) {
                if (this.dictionaryHas(fixed)) fixes.push({ from, to, replacement: fixed });
                return;
            }

            if (this.useAutoReplacements) {
                const replacement = toRule.get(display.toLowerCase());
                if (replacement !== undefined) fixes.push({ from, to, replacement });
            }
        });
        return fixes;
    }

    /** Обходит слова текста и вызывает `cb` для тех, что считаются ошибками. */
    private forEachUnknownWord(
        text: string,
        cb: (word: string, from: number, to: number) => void,
    ): void {
        iterateWords(text, (raw, from, to) => {
            const display = normalizeForLookup(raw);
            if (!display) return;
            if (isNumeric(display)) return;
            // Слова без кириллицы пропускаем, если не проверяем раскладку.
            if (!this.hasCyrillic(display) && !this.checkKeyboardLayout) return;
            if (!this.isWordValid(display)) cb(display, from, to);
        });
    }

    /**
     * Помещает значение в LRU-кэш подсказок с ограничением размера.
     *
     * Сначала удаляем возможную старую запись, затем вытесняем самый давний
     * элемент (первый в порядке вставки), затем добавляем в конец.
     */
    private cache(key: string, value: string[]): string[] {
        this.suggestionsCache.delete(key);
        if (this.suggestionsCache.size >= MAX_CACHE_SIZE) {
            const oldest = this.suggestionsCache.keys().next().value;
            if (oldest !== undefined) this.suggestionsCache.delete(oldest);
        }
        this.suggestionsCache.set(key, value);
        return value;
    }
}
