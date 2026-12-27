import assert from "node:assert/strict";
import test from "node:test";

import { embeddedDictionary } from "../src/storage/embedded";
import { HunspellDictionary } from "../src/core/hunspell";
import { SpellcheckerCore } from "../src/core/spellchecker-core";
import { toCyrillicLayout } from "../src/core/keyboard-layout";

test("раскладка: перевод лат→кир сохраняет регистр клавиш", () => {
    assert.equal(toCyrillicLayout("ghbdtn"), "привет");
    assert.equal(toCyrillicLayout("rf;ljt"), "каждое");
    assert.equal(toCyrillicLayout("Rf;ljt"), "Каждое");
    assert.equal(toCyrillicLayout("привет"), null);
});

test("раскладка: ядро подчёркивает и предлагает кириллицу", () => {
    const { aff, dic } = embeddedDictionary();
    const dict = HunspellDictionary.fromContent({ aff, dic });
    const core = new SpellcheckerCore(true, false, false, true);
    core.dictionary = dict;
    core.dictionaryLoaded = true;

    assert.equal(core.isWordValid("ghbdtn"), false);
    assert.deepEqual(core.getSuggestions("ghbdtn"), ["привет"]);
    assert.equal(core.isWordValid("rf;ljt"), false);
    assert.deepEqual(core.getSuggestions("rf;ljt"), ["каждое"]);

    // Обычная латиница не подчёркивается: неизвестные и частые английские слова.
    assert.equal(core.isWordValid("hello"), true);
    assert.equal(core.isWordValid("here"), true);
    assert.equal(core.checkTextFast("ghbdtn").length, 1);
});
