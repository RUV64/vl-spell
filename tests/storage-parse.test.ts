import assert from "node:assert/strict";
import test from "node:test";

import {
    mergeCollections,
    parseAutoReplacements,
    parseWordList,
    serializeAutoReplacements,
    serializeWordList,
} from "../src/storage/parse";

test("mergeCollections: объединяет без дублей, базовая запись побеждает", () => {
    const base = {
        userDictionary: [{ word: "кот", lemma: "кот", tag: "NOUN" }],
        ignoredWords: ["а"],
        autoReplacements: [{ pattern: "x", replacement: "y" }],
    };
    const incoming = {
        userDictionary: [{ word: "кот", lemma: "кот", tag: "NOUN" }, { word: "пёс" }],
        ignoredWords: ["А", "б"],
        autoReplacements: [{ pattern: "X", replacement: "z" }, { pattern: "q", replacement: "w" }],
    };
    const merged = mergeCollections(base, incoming);
    assert.equal(merged.userDictionary.length, 2);
    assert.equal(merged.userDictionary[1].word, "пёс");
    assert.deepEqual(merged.ignoredWords, ["а", "б"]);
    assert.equal(merged.autoReplacements.length, 2);
    assert.equal(merged.autoReplacements[1].pattern, "q");
});

test("parseWordList: нормализация, фильтрация, не-массив", () => {
    assert.deepEqual(parseWordList('["Привет ", "  ", "ЁЖ", 5]'), ["привет", "ёж"]);
    assert.deepEqual(parseWordList("{}"), []);
    assert.deepEqual(parseWordList('["а\\u00ADб"]'), ["аб"]);
});

test("parseAutoReplacements: валидные и битые записи", () => {
    assert.deepEqual(
        parseAutoReplacements('[{"pattern":"стло","replacement":"стол"},{"pattern":"","replacement":"x"},{"p":1}]'),
        [{ pattern: "стло", replacement: "стол" }],
    );
    assert.deepEqual(parseAutoReplacements('{"a":1}'), []);
});

test("сериализация", () => {
    assert.equal(serializeWordList(["а", "б"]), '["а","б"]');
    const s = serializeAutoReplacements([{ pattern: "a", replacement: "b" }]);
    assert.equal(JSON.parse(s)[0].pattern, "a");
    assert.ok(s.endsWith("\n"));
});
