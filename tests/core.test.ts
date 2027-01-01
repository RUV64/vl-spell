import assert from "node:assert/strict";
import test from "node:test";

import { hasCyrillic, isNumeric, iterateWords, normalizeForLookup, stripTypographyArtifacts, wordAtOffset } from "../src/core/tokenizer";
import { HunspellDictionary } from "../src/core/hunspell";
import { SpellcheckerCore } from "../src/core/spellchecker-core";

/** Крошечный русский словарь по правилам Hunspell для тестов. */
const AFF = [
    "SET UTF-8",
    "SFX S Y 1",
    "SFX S 0 ы .",
].join("\n");

const DIC = [
    "2",
    "стол/S",
    "мир",
].join("\n");

function makeEngine(): HunspellDictionary {
    return HunspellDictionary.fromContent({ aff: AFF, dic: DIC });
}

test("normalizeForLookup убирает невидимые символы", () => {
    assert.equal(normalizeForLookup("при\u00ADвет"), "привет");
    assert.equal(normalizeForLookup("а\u00A0б"), "аб");
});

test("hasCyrillic различает кириллицу и латиницу", () => {
    assert.equal(hasCyrillic("привет"), true);
    assert.equal(hasCyrillic("hello"), false);
    assert.equal(hasCyrillic("привет hello"), true);
});

test("iterateWords находит слова и их границы", () => {
    const found: string[] = [];
    iterateWords("привет, мир!", (word) => found.push(word));
    assert.deepEqual(found, ["привет", "мир"]);
});

test("wordAtOffset находит слово под позицией", () => {
    const text = "привет, мир!";
    assert.deepEqual(wordAtOffset(text, 0), { word: "привет", from: 0, to: 6 });
    assert.deepEqual(wordAtOffset(text, 6), { word: "привет", from: 0, to: 6 });
    assert.deepEqual(wordAtOffset(text, 8), { word: "мир", from: 8, to: 11 });
    assert.equal(wordAtOffset(text, 7), null); // запятая и пробел — не слово
});

test("Hunspell: корни и аффиксы", () => {
    const engine = makeEngine();
    assert.equal(engine.has("стол"), true);
    assert.equal(engine.has("столы"), true); // образовано суффиксом S
    assert.equal(engine.has("миры"), false); // у «мир» нет флага S
    assert.equal(engine.has("нет"), false);
    assert.equal(engine.size, 2);
});

test("Hunspell: подсказки на расстоянии редактирования 1", () => {
    const engine = makeEngine();
    assert.ok(engine.suggest("стло").includes("стол"));
});

test("ядро находит ошибку и предлагает исправление", () => {
    const core = new SpellcheckerCore(false, false, false);
    core.dictionary = makeEngine();
    core.dictionaryLoaded = true;

    assert.deepEqual(core.checkText("стол мир"), []);

    const errors = core.checkText("стло мир");
    assert.equal(errors.length, 1);
    assert.equal(errors[0].word, "стло");
    assert.ok(errors[0].suggestions.includes("стол"));
});

test("ядро без словаря не помечает слова ошибочными", () => {
    const core = new SpellcheckerCore(false, false, false);
    assert.deepEqual(core.checkText("что угодно"), []);
});

test("ядро применяет правила автозамены", () => {
    const core = new SpellcheckerCore(false, false, false);
    core.dictionary = makeEngine();
    core.dictionaryLoaded = true;
    core.autoReplacements = [{ pattern: "стло", replacement: "стол" }];

    const errors = core.checkText("стло");
    assert.equal(errors.length, 1);
    assert.deepEqual(errors[0].suggestions, ["стол"]);
});

test("tokenizer: isNumeric, stripTypographyArtifacts, мягкий перенос", () => {
    assert.equal(isNumeric("123"), true);
    assert.equal(isNumeric("12а"), false);
    assert.equal(stripTypographyArtifacts("а\u00ADб\u00A0в"), "аб в");
    const found: string[] = [];
    iterateWords("при\u00ADвет мир", (w) => found.push(w));
    assert.deepEqual(found, ["при\u00ADвет", "мир"]);
});

test("ядро: getAutoFixes — автозамена и латиница/кириллица", () => {
    const core = new SpellcheckerCore(false, false, true);
    core.dictionary = makeEngine();
    core.dictionaryLoaded = true;
    core.autoReplacements = [{ pattern: "стло", replacement: "стол" }];
    assert.deepEqual(core.getAutoFixes("стло"), [{ from: 0, to: 4, replacement: "стол" }]);

    core.userDictionary.add("привет");
    const fixes = core.getAutoFixes("пpивет мир"); // p — латиница
    assert.ok(fixes.some((f) => f.replacement === "привет"));
});

test("ядро: getAutoFixes без словаря — пусто", () => {
    const core = new SpellcheckerCore(false, false, true);
    assert.deepEqual(core.getAutoFixes("стло"), []);
});

test("ядро: getSuggestions — автозамена, латиница, пустой словарь, кэш", () => {
    const core = new SpellcheckerCore(false, false, true);
    core.autoReplacements = [{ pattern: "стло", replacement: "стол" }];
    assert.deepEqual(core.getSuggestions("стло"), ["стол"]);

    const empty = new SpellcheckerCore(false, false, true);
    assert.deepEqual(empty.getSuggestions("слово"), []);

    const latin = new SpellcheckerCore(false, false, true);
    latin.userDictionary.add("привет");
    assert.deepEqual(latin.getSuggestions("пpивет"), ["привет"]);

    assert.deepEqual(core.getSuggestions("стло"), ["стол"]);
});

test("tokenizer: крайние случаи", () => {
    assert.equal(normalizeForLookup(""), "");
    assert.equal(hasCyrillic("ёж"), true);
    assert.equal(hasCyrillic("ЁЖ"), true);
    assert.equal(isNumeric("0"), true);
    assert.equal(normalizeForLookup("\u00A0"), "");
    assert.equal(stripTypographyArtifacts("\u00AD"), "");
    const none: string[] = [];
    iterateWords("!!! ... 123", (w) => none.push(w));
    assert.deepEqual(none, ["123"]);
    iterateWords("раз два", () => { /* прогрев lastIndex */ });
    const twice: string[] = [];
    iterateWords("раз", (w) => twice.push(w));
    assert.deepEqual(twice, ["раз"]);
});
