/**
 * Движок проверки орфографии по словарям Hunspell (.aff/.dic).
 *
 * Адаптировано из Obsidian-плагина «Hunspell Spellchecker»
 * (https://github.com/delonborges/obsidian-hunspell-spellchecker, MIT).
 * Используется в VL Spell для русской морфологии (аффиксы, составные слова).
 *
 * Модуль не зависит от Obsidian API.
 */

import {
    DEFAULT_TRY_CHARS,
    EDIT_COST,
    FREQ_MAX_PENALTY,
    HUNSPELL_WORD_SEPARATOR as WORD_SEPARATOR,
    SOFT_SIGNS,
    VOWELS,
} from './constants';

export interface DictionaryFiles {
    aff: string;
    dic: string;
}

/** Таймер: в Obsidian — `window.setTimeout`, в Node (тесты) — глобальный. */
const setTimer: (handler: () => void, timeout: number) => unknown =
    typeof window === 'undefined' ? setTimeout : window.setTimeout.bind(window);

/** Уступает управление, чтобы не блокировать UI при загрузке большого словаря. */
function nextTick(): Promise<void> {
    return new Promise((resolve) => { setTimer(() => resolve(), 0); });
}


interface AffixRule {
    flag: string;
    strip: string;
    add: string;
    condition: RegExp;
    crossProduct: boolean;
    type: "PFX" | "SFX";
}

interface ParsedAffixes {
    flagMode: "UTF-8" | "LONG" | "NUM" | "ASCII";
    prefixes: Map<string, AffixRule[]>;
    suffixes: Map<string, AffixRule[]>;
    ignoredChars: Set<string>;
    replacements: ReplacementRule[];
    maps: string[][];
    tryChars: string[];
}

interface ParsedWord {
    word: string;
    flags: string[];
}

interface ReplacementRule {
    from: string;
    to: string;
}

export class HunspellDictionary {
    private readonly rootWords = new Map<string, string[]>();
    private readonly lowerRootWords = new Map<string, string[]>();
    private readonly affixes: ParsedAffixes;

    /** Частотный список: слово (строчное) → ранг (0 — самое частое). */
    private frequency: ReadonlyMap<string, number> = new Map();

    private readonly flatSuffixes: Array<{
        flag: string;
        rule: AffixRule
    }> = [];
    private readonly flatPrefixes: Array<{
        flag: string;
        rule: AffixRule
    }> = [];

    private constructor(affixes: ParsedAffixes) {
        this.affixes = affixes;
        for (const [flag, rules] of affixes.suffixes.entries()) {
            for (const rule of rules) {
                this.flatSuffixes.push({flag, rule});
            }
        }
        for (const [flag, rules] of affixes.prefixes.entries()) {
            for (const rule of rules) {
                this.flatPrefixes.push({flag, rule});
            }
        }
    }

    static async fromFiles(
        files: DictionaryFiles,
        onProgress?: (msg: string) => void,
        frequency?: ReadonlyMap<string, number>,
    ): Promise<HunspellDictionary> {
        if (onProgress) onProgress("Parsing affixes...");
        const affixes = parseAffixes(files.aff);

        await nextTick();

        if (onProgress) onProgress("Parsing dictionary file...");
        const parsedWords = parseDictionary(files.dic, affixes.flagMode);

        const dict = new HunspellDictionary(affixes);
        if (frequency) dict.frequency = frequency;

        const CHUNK_SIZE = 5000;
        const total = parsedWords.length;

        for (let i = 0; i < total; i += CHUNK_SIZE) {
            if (onProgress && i % (CHUNK_SIZE * 3) === 0) {
                onProgress(`Loading roots... ${Math.round((i / total) * 100)}%`);
            }

            const chunk = parsedWords.slice(i, i + CHUNK_SIZE);
            for (const parsed of chunk) {
                dict.addRootWord(parsed);
            }

            await nextTick();
        }

        if (onProgress) onProgress("Dictionary loaded");
        return dict;
    }

    /**
     * Синхронно строит словарь из содержимого `.aff`/`.dic`.
     *
     * Используется в тестах и для небольших словарей (без уступки UI).
     */
    static fromContent(
        files: DictionaryFiles,
        frequency?: ReadonlyMap<string, number>,
    ): HunspellDictionary {
        const affixes = parseAffixes(files.aff);
        const dict = new HunspellDictionary(affixes);
        if (frequency) dict.frequency = frequency;
        for (const parsed of parseDictionary(files.dic, affixes.flagMode)) {
            dict.addRootWord(parsed);
        }
        return dict;
    }

    /** Количество корневых слов в словаре. */
    get size(): number {
        return this.rootWords.size;
    }

    has(word: string): boolean {
        const normalized = this.normalizeWord(word);
        if (!normalized) {
            return true;
        }

        if (this.rootWords.has(normalized) || this.lowerRootWords.has(normalized.toLocaleLowerCase())) {
            return true;
        }

        if (normalized.includes("-")) {
            return normalized.split("-").every((part) => this.has(part));
        }

        const lowerNormalized = normalized.toLocaleLowerCase();
        return this.checkAffixes(normalized) || this.checkAffixes(lowerNormalized);
    }

    suggest(word: string, limit = 8): string[] {
        const normalized = this.normalizeWord(word);
        if (!normalized || this.has(normalized)) {
            return [];
        }

        const candidates = new Set<string>();
        for (const candidate of this.buildReplacementCandidates(normalized)) {
            this.addSuggestionIfValid(candidates, candidate);
        }

        for (const candidate of this.buildMapCandidates(normalized)) {
            this.addSuggestionIfValid(candidates, candidate);
        }

        for (const candidate of this.buildEditCandidates(normalized)) {
            this.addSuggestionIfValid(candidates, candidate);
        }

        // Если кандидатов мало — добавляем «дешёвые» двухправковые (гласные/знаки):
        // так находятся слова с двумя опечатками («малако» → «молоко»).
        if (candidates.size < limit) {
            for (const candidate of this.buildSecondErrorCandidates(normalized)) {
                candidates.add(candidate);
            }
        }

        return Array.from(candidates)
            .sort((left, right) => this.scoreSuggestion(normalized, left) - this.scoreSuggestion(normalized, right))
            .slice(0, limit)
            .map((candidate) => applyOriginalCasing(word, candidate));
    }

    private addRootWord(parsed: ParsedWord): void {
        const normalized = this.normalizeWord(parsed.word);
        if (!normalized) return;

        const flags = mergeFlags(this.rootWords.get(normalized), parsed.flags);
        this.rootWords.set(normalized, flags);
        this.lowerRootWords.set(normalized.toLocaleLowerCase(), flags);
    }

    private checkAffixes(word: string): boolean {
        const validSuffixes = [];
        for (let i = 0; i < this.flatSuffixes.length; i++) {
            const s = this.flatSuffixes[i];
            if (!s.rule.add || word.endsWith(s.rule.add)) {
                validSuffixes.push(s);
            }
        }

        const validPrefixes = [];
        for (let i = 0; i < this.flatPrefixes.length; i++) {
            const p = this.flatPrefixes[i];
            if (!p.rule.add || word.startsWith(p.rule.add)) {
                validPrefixes.push(p);
            }
        }

        for (let i = 0; i < validSuffixes.length; i++) {
            const {flag, rule} = validSuffixes[i];
            const candidateRoot = word.slice(0, word.length - rule.add.length) + rule.strip;
            if (this.hasRootWithFlag(candidateRoot, flag) && rule.condition.test(candidateRoot)) {
                return true;
            }
        }

        for (let i = 0; i < validPrefixes.length; i++) {
            const {flag, rule} = validPrefixes[i];
            const candidateRoot = rule.strip + word.slice(rule.add.length);
            if (this.hasRootWithFlag(candidateRoot, flag) && rule.condition.test(candidateRoot)) {
                return true;
            }
        }

        for (let i = 0; i < validSuffixes.length; i++) {
            const {flag: sFlag, rule: sRule} = validSuffixes[i];
            if (!sRule.crossProduct) continue;

            const prefixedWord = word.slice(0, word.length - sRule.add.length) + sRule.strip;

            for (let j = 0; j < validPrefixes.length; j++) {
                const {flag: pFlag, rule: pRule} = validPrefixes[j];
                if (!pRule.crossProduct) continue;
                if (pRule.add && !prefixedWord.startsWith(pRule.add)) continue;

                const candidateRoot = pRule.strip + prefixedWord.slice(pRule.add.length);

                if (this.hasRootWithFlag(candidateRoot, sFlag) && this.hasRootWithFlag(candidateRoot, pFlag)) {
                    if (pRule.condition.test(candidateRoot) && sRule.condition.test(prefixedWord)) {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    private hasRootWithFlag(root: string, flag: string): boolean {
        const exactFlags = this.rootWords.get(root);
        if (exactFlags && exactFlags.includes(flag)) return true;

        const lower = root.toLocaleLowerCase();
        const lowerFlags = this.lowerRootWords.get(lower);
        return !!(lowerFlags && lowerFlags.includes(flag));

    }

    private addSuggestionIfValid(candidates: Set<string>, candidate: string): void {
        const normalized = this.normalizeWord(candidate);
        if (!normalized || normalized.length < 2) {
            return;
        }

        if (this.has(normalized)) {
            candidates.add(this.canonical(normalized));
        }
    }

    /**
     * Кандидаты в пределах двух «дешёвых» правок (см. :meth:`cheapEdits`).
     *
     * Ловит слова с двумя опечатками-гласными (`«малако» → «молоко»`,
     * `«кампютер» → «компьютер»`), не порождая согласного «шума» — в отличие
     * от полного перебора пар символов. Проверка идёт только по корневым словам
     * (без перебора аффиксов) — это быстро и даёт чистый результат: формы затем
     * восстанавливает морфология.
     */
    private buildSecondErrorCandidates(word: string): Set<string> {
        const candidates = new Set<string>();
        for (const once of this.cheapEdits(word)) {
            for (const twice of this.cheapEdits(once)) {
                if (twice.length >= 2 && this.hasRootWord(twice)) {
                    candidates.add(this.canonical(twice));
                }
            }
        }
        return candidates;
    }

    /** Одна «дешёвая» правка: замена гласной и вставка/удаление ``ь``/``ъ``. */
    private cheapEdits(word: string): Set<string> {
        const chars = Array.from(word);
        const out = new Set<string>();

        for (let index = 0; index < chars.length; index += 1) {
            const lower = chars[index].toLowerCase();
            const before = chars.slice(0, index).join("");
            const after = chars.slice(index + 1).join("");
            if (VOWELS.has(lower)) {
                for (const vowel of VOWELS) {
                    if (vowel !== lower) out.add(`${before}${vowel}${after}`);
                }
            } else if (SOFT_SIGNS.has(lower)) {
                out.add(`${before}${after}`);
            }
        }

        for (let index = 0; index <= chars.length; index += 1) {
            const before = chars.slice(0, index).join("");
            const after = chars.slice(index).join("");
            for (const sign of SOFT_SIGNS) {
                out.add(`${before}${sign}${after}`);
            }
        }

        return out;
    }

    /** Есть ли слово среди корневых слов словаря (без перебора аффиксов). */
    private hasRootWord(word: string): boolean {
        return this.rootWords.has(word) || this.lowerRootWords.has(word.toLowerCase());
    }

    /** Каноническое написание слова: точное совпадение с словарём или строчное. */
    private canonical(word: string): string {
        return this.rootWords.has(word) ? word : word.toLowerCase();
    }

    private buildReplacementCandidates(word: string): Set<string> {
        const candidates = new Set<string>();
        for (const replacement of this.affixes.replacements) {
            addStringReplacementCandidates(candidates, word, replacement.from, replacement.to);
            addStringReplacementCandidates(candidates, word, replacement.to, replacement.from);
        }
        return candidates;
    }

    private buildMapCandidates(word: string): Set<string> {
        const candidates = new Set<string>();
        const chars = Array.from(word);

        chars.forEach((char, index) => {
            const lowerChar = char.toLocaleLowerCase();
            const group = this.affixes.maps.find((item) => item.some((mapped) => mapped.toLocaleLowerCase() === lowerChar));
            if (!group) {
                return;
            }

            for (const mapped of group) {
                if (mapped === char) {
                    continue;
                }

                const next = [...chars];
                next[index] = preserveCharCasing(char, mapped);
                candidates.add(next.join(""));
            }
        });

        return candidates;
    }

    private buildEditCandidates(word: string): Set<string> {
        const candidates = new Set<string>();
        const chars = Array.from(word);
        const alphabet = this.affixes.tryChars.length ? this.affixes.tryChars : DEFAULT_TRY_CHARS;

        for (let index = 0; index <= chars.length; index += 1) {
            for (const char of alphabet) {
                candidates.add([...chars.slice(0, index), char, ...chars.slice(index)].join(""));
            }
        }

        for (let index = 0; index < chars.length; index += 1) {
            candidates.add([...chars.slice(0, index), ...chars.slice(index + 1)].join(""));

            for (const char of alphabet) {
                if (char !== chars[index]) {
                    candidates.add([...chars.slice(0, index), char, ...chars.slice(index + 1)].join(""));
                }
            }

            if (index < chars.length - 1) {
                candidates.add([...chars.slice(0, index), chars[index + 1], chars[index], ...chars.slice(index + 2)].join(""));
            }
        }

        return candidates;
    }

    private scoreSuggestion(word: string, candidate: string): number {
        return weightedEditDistance(word, candidate) + this.frequencyPenalty(candidate);
    }

    /** Штраф за редкость слова: 0 — частое, ``FREQ_MAX_PENALTY`` — вне списка. */
    private frequencyPenalty(candidate: string): number {
        if (this.frequency.size === 0) return 0;
        const rank = this.frequency.get(candidate.toLowerCase());
        if (rank === undefined) return FREQ_MAX_PENALTY;
        return FREQ_MAX_PENALTY * (rank / this.frequency.size);
    }

    private normalizeWord(word: string): string {
        let normalized = word.trim();
        for (const ignored of this.affixes.ignoredChars) {
            normalized = normalized.split(ignored).join("");
        }
        return normalized;
    }
}

export function parseAffixes(source: string): ParsedAffixes {
    const prefixes = new Map<string, AffixRule[]>();
    const suffixes = new Map<string, AffixRule[]>();
    const ignoredChars = new Set<string>();
    const replacements: ReplacementRule[] = [];
    const maps: string[][] = [];
    let tryChars: string[] = [];
    let flagMode: ParsedAffixes["flagMode"] = "ASCII";
    const lines = source.split(/\r?\n/);

    for (let index = 0; index < lines.length; index += 1) {
        const line = cleanLine(lines[index]);
        if (!line) {
            continue;
        }

        const parts = line.split(/\s+/);
        if (parts[0] === "FLAG" && parts[1]) {
            flagMode = parts[1] as ParsedAffixes["flagMode"];
            continue;
        }

        if (parts[0] === "TRY" && parts[1]) {
            tryChars = Array.from(parts[1]);
            continue;
        }

        if (parts[0] === "MAP" && parts.length === 2 && !/^\d+$/.test(parts[1])) {
            maps.push(Array.from(parts[1]));
            continue;
        }

        if (parts[0] === "REP" && parts.length >= 3 && !/^\d+$/.test(parts[1])) {
            replacements.push({
                from: unescapeAffixPattern(parts[1]), to: unescapeAffixPattern(parts[2])
            });
            continue;
        }

        if (parts[0] === "IGNORE" && parts[1]) {
            for (const char of Array.from(parts[1])) {
                ignoredChars.add(char);
            }
            continue;
        }

        if ((parts[0] === "PFX" || parts[0] === "SFX") && parts.length >= 4 && /^\d+$/.test(parts[3])) {
            const type = parts[0];
            const flag = parts[1];
            const crossProduct = parts[2] === "Y";
            const count = Number(parts[3]);
            const target = type === "PFX" ? prefixes : suffixes;
            const rules = target.get(flag) ?? [];

            for (let offset = 1; offset <= count && index + offset < lines.length; offset += 1) {
                const ruleLine = cleanLine(lines[index + offset]);
                const ruleParts = ruleLine.split(/\s+/);
                if (ruleParts[0] !== type || ruleParts[1] !== flag || ruleParts.length < 5) {
                    continue;
                }

                rules.push({
                    flag, type, crossProduct, strip: ruleParts[2] === "0" ? "" : unescapeHunspellValue(ruleParts[2]), add: stripAffixFlags(ruleParts[3] === "0" ? "" : unescapeHunspellValue(ruleParts[3])), condition: conditionToRegExp(ruleParts[4], type)
                });
            }

            target.set(flag, rules);
            index += count;
        }
    }

    return {flagMode, prefixes, suffixes, ignoredChars, replacements, maps, tryChars};
}

export function parseDictionary(source: string, flagMode: ParsedAffixes["flagMode"]): ParsedWord[] {
    const lines = source.split(/\r?\n/);
    const words: ParsedWord[] = [];
    const start = /^\d+$/.test(lines[0]?.trim() ?? "") ? 1 : 0;

    for (let index = start; index < lines.length; index += 1) {
        const line = cleanLine(lines[index]);
        if (!line) {
            continue;
        }

        const separatorIndex = findFlagSeparator(line);
        if (separatorIndex === -1) {
            words.push({word: line, flags: []});
            continue;
        }

        const word = line.slice(0, separatorIndex);
        const rawFlags = line.slice(separatorIndex + WORD_SEPARATOR.length).split(/\s+/)[0] ?? "";
        words.push({word, flags: parseFlags(rawFlags, flagMode)});
    }

    return words;
}

function parseFlags(flags: string, mode: ParsedAffixes["flagMode"]): string[] {
    if (!flags) {
        return [];
    }

    if (mode === "UTF-8" || mode === "ASCII") {
        return Array.from(flags);
    }

    if (mode === "LONG") {
        return flags.match(/.{1,2}/g) ?? [];
    }

    return flags.split(",");
}

function mergeFlags(existing: string[] | undefined, flags: string[]): string[] {
    if (!existing || existing.length === 0) {
        return flags;
    }

    return Array.from(new Set([...existing, ...flags]));
}

function sanitizeConditionClasses(condition: string): string {
    const chars = Array.from(condition);
    let result = "";
    let classStart = -1;

    for (let index = 0; index < chars.length; index += 1) {
        const char = chars[index] ?? "";

        if (char === "\\") {
            result += `${char}${chars[index + 1] ?? ""}`;
            index += 1;
            continue;
        }

        if (classStart === -1) {
            if (char === "[") {
                classStart = index;
            }
            result += char;
            continue;
        }

        if (char === "]") {
            classStart = -1;
            result += char;
            continue;
        }

        const rangeStart = chars[classStart + 1] === "^" ? classStart + 2 : classStart + 1;
        const isRangeHyphen = char === "-" && index > rangeStart && index < chars.length - 1 && chars[index + 1] !== "]";
        if (isRangeHyphen && (chars[index - 1]?.codePointAt(0) ?? 0) > (chars[index + 1]?.codePointAt(0) ?? 0)) {
            result += "\\-";
            continue;
        }

        result += char;
    }

    return result;
}

function conditionToRegExp(condition: string, type: "PFX" | "SFX"): RegExp {
    const normalized = condition === "." ? ".*" : condition;
    const safeCondition = sanitizeConditionClasses(normalized);

    try {
        return new RegExp(type === "SFX" ? `${safeCondition}$` : `^${safeCondition}`, "u");
    } catch {
        console.warn(`Hunspell: affix condition "${condition}" is not a valid regular expression, matching any word instead.`);
        return new RegExp(".*", "u");
    }
}

function stripAffixFlags(value: string): string {
    const separatorIndex = value.indexOf(WORD_SEPARATOR);
    return separatorIndex === -1 ? value : value.slice(0, separatorIndex);
}

function findFlagSeparator(line: string): number {
    for (let index = 1; index < line.length; index += 1) {
        if (line[index] === WORD_SEPARATOR && line[index - 1] !== "\\") {
            return index;
        }
    }

    return -1;
}

function cleanLine(line: string | undefined): string {
    if (!line) {
        return "";
    }

    return line.replace(/\s+#.*$/, "").trim();
}

function unescapeHunspellValue(value: string): string {
    return value.replace(/\\\//g, WORD_SEPARATOR);
}

function unescapeAffixPattern(value: string): string {
    return value.replace(/_/g, " ").replace(/\\\//g, WORD_SEPARATOR);
}

function addStringReplacementCandidates(candidates: Set<string>, word: string, from: string, to: string): void {
    if (!from || !word.includes(from)) {
        return;
    }

    let index = word.indexOf(from);
    while (index !== -1) {
        candidates.add(`${word.slice(0, index)}${to}${word.slice(index + from.length)}`);
        index = word.indexOf(from, index + 1);
    }
}


function applyOriginalCasing(original: string, suggestion: string): string {
    if (/^[A-ZА-ЯЁÁÀÂÃÉÊÍÓÔÕÚÜÇ]+$/u.test(original)) {
        return suggestion.toLocaleUpperCase();
    }

    if (/^[A-ZА-ЯЁÁÀÂÃÉÊÍÓÔÕÚÜÇ]/u.test(original)) {
        const chars = Array.from(suggestion);
        return `${chars[0]?.toLocaleUpperCase() ?? ""}${chars.slice(1).join("")}`;
    }

    return suggestion;
}

function preserveCharCasing(original: string, replacement: string): string {
    return original === original.toLocaleUpperCase() ? replacement.toLocaleUpperCase() : replacement.toLocaleLowerCase();
}

/**
 * Взвешенное расстояние редактирования для ранжирования подсказок.
 *
 * Путаница безударных гласных (``а↔о``, ``е↔и↔я``) и знаков ``ь/ъ`` дешевле
 * замены согласных. Поэтому частотная ошибка «собака» для «сабака» обгоняет
 * редких соседей словаря («салака», «табака»).
 */
export function weightedEditDistance(left: string, right: string): number {
    const a = Array.from(left.toLowerCase());
    const b = Array.from(right.toLowerCase());

    const indelCost = (char: string): number => {
        if (SOFT_SIGNS.has(char)) return EDIT_COST.sign;
        return VOWELS.has(char) ? EDIT_COST.indel : EDIT_COST.consonantIndel;
    };

    let previous = Array.from({ length: b.length + 1 }, () => 0);
    previous[0] = 0;
    for (let j = 1; j <= b.length; j += 1) {
        previous[j] = previous[j - 1] + indelCost(b[j - 1]);
    }

    for (let i = 1; i <= a.length; i += 1) {
        const current = Array.from({ length: b.length + 1 }, () => 0);
        current[0] = previous[0] + indelCost(a[i - 1]);
        for (let j = 1; j <= b.length; j += 1) {
            const x = a[i - 1];
            const y = b[j - 1];
            let substitution: number;
            if (x === y) {
                substitution = 0;
            } else if (SOFT_SIGNS.has(x) || SOFT_SIGNS.has(y)) {
                substitution = EDIT_COST.sign;
            } else if (VOWELS.has(x) && VOWELS.has(y)) {
                substitution = EDIT_COST.vowel;
            } else {
                substitution = EDIT_COST.consonant;
            }
            current[j] = Math.min(
                previous[j] + indelCost(x),
                current[j - 1] + indelCost(y),
                previous[j - 1] + substitution,
            );
        }
        previous = current;
    }

    return previous[b.length];
}

export function boundedLevenshteinDistance(left: string, right: string, maxDistance: number): number {
    const leftChars = Array.from(left);
    const rightChars = Array.from(right);

    if (Math.abs(leftChars.length - rightChars.length) > maxDistance) {
        return maxDistance + 1;
    }

    const previous = Array.from({length: rightChars.length + 1}, (_, index) => index);
    const current = Array.from({ length: rightChars.length + 1 }, () => 0);

    for (let leftIndex = 1; leftIndex <= leftChars.length; leftIndex += 1) {
        current[0] = leftIndex;
        let colMin = current[0];

        for (let rightIndex = 1; rightIndex <= rightChars.length; rightIndex += 1) {
            const substitutionCost = leftChars[leftIndex - 1] === rightChars[rightIndex - 1] ? 0 : 1;
            current[rightIndex] = Math.min(previous[rightIndex] + 1, current[rightIndex - 1] + 1, previous[rightIndex - 1] + substitutionCost);
            colMin = Math.min(colMin, current[rightIndex]);
        }

        if (colMin > maxDistance) {
            return maxDistance + 1;
        }

        for (let index = 0; index < previous.length; index += 1) {
            previous[index] = current[index];
        }
    }

    return previous[rightChars.length];
}
