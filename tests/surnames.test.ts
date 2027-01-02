import assert from "node:assert/strict";
import test from "node:test";

import { SurnameIndex } from "../src/core/surnames";
import { embeddedSurnames, embeddedDictionary } from "../src/storage/embedded";
import { HunspellDictionary } from "../src/core/hunspell";
import { SpellcheckerCore } from "../src/core/spellchecker-core";

test("фамилии: front-coding декодируется", () => {
    // «иванов», «иванова» (префикс 6), «петров»
    const text = `${String.fromCharCode(0 + 32)}иванов\n${String.fromCharCode(6 + 32)}а\n${String.fromCharCode(0 + 32)}петров\n`;
    const index = SurnameIndex.fromFrontCoded(text);
    assert.equal(index.has("иванов"), true);
    assert.equal(index.has("иванова"), true);
    assert.equal(index.has("петров"), true);
    assert.equal(index.has("сидоров"), false);
});

test("фамилии: вшитый индекс находит реальные фамилии", () => {
    const index = embeddedSurnames();
    // Только те, что действительно отсутствуют в словаре/морфологии.
    for (const name of ["бабель", "улицкая", "водолазкин", "яхина"]) {
        assert.equal(index.has(name), true, name);
    }
    assert.equal(index.has("абракадабракс"), false);
});

test("фамилии: ядро принимает фамилию, которой нет в словаре", () => {
    const { aff, dic } = embeddedDictionary();
    const core = new SpellcheckerCore(true, false, false, false);
    core.dictionary = HunspellDictionary.fromContent({ aff, dic });
    core.dictionaryLoaded = true;

    assert.equal(core.isWordValid("Бабель"), false);
    core.surnames = embeddedSurnames();
    assert.equal(core.isWordValid("Бабель"), true);
    assert.equal(core.isWordValid("абракадабракс"), false);
});
