import assert from "node:assert/strict";
import test from "node:test";

import { parseDicWords } from "../src/core/dic-words";
import { parseDirectives } from "../src/core/ignore-zones";
import { embeddedDictionary } from "../src/storage/embedded";
import { HunspellDictionary } from "../src/core/hunspell";
import { SpellcheckerCore } from "../src/core/spellchecker-core";

test("dic: разбор файла словаря", () => {
    const content = "3\nСлово/AB\nдругое\nСлово\n# comment\n12345\nёж\n";
    assert.deepEqual(parseDicWords(content).sort(), ["другое", "слово", "ёж"].sort());
});

test("директивы: ignore и words", () => {
    const d = parseDirectives("<!-- vl-spell:words коворкинг, дебаунс -->\n<!-- vl-spell:ignore абракадабра -->");
    assert.equal(d.validWords.has("коворкинг"), true);
    assert.equal(d.validWords.has("дебаунс"), true);
    assert.equal(d.ignoreWords.has("абракадабра"), true);
});

test("ядро: userWords и flagWords", () => {
    const core = new SpellcheckerCore(true, false, false, false);
    core.dictionary = HunspellDictionary.fromContent(embeddedDictionary());
    core.dictionaryLoaded = true;

    assert.equal(core.isWordValid("дом"), true);
    core.flagWords = new Set(["дом"]);
    assert.equal(core.isWordValid("дом"), false);
    assert.deepEqual(core.getSuggestions("дом"), []);

    assert.equal(core.isWordValid("коворкинг"), false);
    core.userWords = new Set(["коворкинг"]);
    assert.equal(core.isWordValid("коворкинг"), true);
});
