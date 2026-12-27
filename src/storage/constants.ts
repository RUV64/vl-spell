/**
 * Константы слоя хранения.
 *
 * .. module:: storage.constants
 *    :synopsis: Имена файлов морфологии, архива и легаси-коллекций.
 */

/** Имена файлов морфологии в папке `data/morph`. */
export const MORPH_FILES = {
    words: 'words.dawg',
    paradigms: 'paradigms.array',
    suffixes: 'suffixes.json',
    gramtab: 'gramtab-opencorpora-int.json',
    grammemes: 'grammemes.json',
    meta: 'meta.json',
} as const;

/** Имя архива морфологии (ассет релиза GitHub). */
export const MORPH_ARCHIVE_NAME = 'morph.zip';

/** Репозиторий GitHub, из релиза которого скачивается морфология. */
export const MORPH_REPO = 'RUV64/vl-spell';

/** Имена старых файлов коллекций (до объединения в `data.json`). */
export const LEGACY_FILES = {
    userDictionary: 'user_dictionary.json',
    ignoredWords: 'ignored_words.json',
    autoReplacements: 'auto_replacements.json',
} as const;
