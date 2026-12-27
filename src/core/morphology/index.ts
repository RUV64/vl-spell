/**
 * Морфология (Слой A): русский морфологический анализ офлайн.
 *
 * Порт ядра pymorphy2 (`dawg-python`, `tagset`, `opencorpora_dict`) на TypeScript.
 */
export { Tag } from './tag';
export { Dictionary, type ParadigmForm } from './dictionary';
export { reshapeSuggestions } from './suggest';
export {
    checkGrammar,
    type GrammarIssue,
    type GrammarKind,
} from './grammar';
export {
    MorphAnalyzer,
    createMorphAnalyzer,
    parseParadigms,
    defaultSubstitutes,
    normalizeMeta,
    type Parse,
    type MorphologyData,
} from './analyzer';
export {
    resolveUserEntry,
    expandUserEntry,
    normalizeUserWord,
    type UserEntryOption,
    type UserEntryResolution,
} from './user-entry';
export {
    endingAffinity,
    hasConfidentEnding,
    ADJECTIVE_ENDINGS,
    VERB_ENDINGS,
} from './endings';
export {
    RecordDawg,
    WordsDawg,
    base64ToBytes,
    toUtf8,
    type ReplaceMap,
    type SimilarItem,
} from './dawg';
