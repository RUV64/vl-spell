import assert from "node:assert/strict";
import test from "node:test";

import { embeddedExtraWords, embeddedDictionary } from "../src/storage/embedded";
import { HunspellDictionary } from "../src/core/hunspell";
import { SpellcheckerCore } from "../src/core/spellchecker-core";

test("доп. слова: вшитый индекс содержит неологизмы и аббревиатуры", () => {
    const index = embeddedExtraWords();
    for (const w of ["коворкинг", "дебаунс", "онбординг", "скейлинг", "фгос", "моэм"]) {
        assert.equal(index.has(w), true, w);
    }
    assert.equal(index.has("абракадабракс"), false);
});

test("доп. слова: ядро принимает неологизм", () => {
    const core = new SpellcheckerCore(true, false, false, false);
    core.dictionary = HunspellDictionary.fromContent(embeddedDictionary());
    core.dictionaryLoaded = true;

    assert.equal(core.isWordValid("коворкинг"), false);
    core.extraWords = embeddedExtraWords();
    assert.equal(core.isWordValid("коворкинг"), true);
    assert.equal(core.isWordValid("абракадабракс"), false);
    assert.equal(core.isWordValid("Дебаунс"), true); // регистр
});
