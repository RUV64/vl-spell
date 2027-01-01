import assert from "node:assert/strict";
import test from "node:test";

import { embeddedDictionary, embeddedEnglishDictionary } from "../src/storage/embedded";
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

test("англ. словарь: вшитый словарь распознаёт английские слова", () => {
    const en = HunspellDictionary.fromContent(embeddedEnglishDictionary());
    assert.equal(en.has("hello"), true);
    assert.equal(en.has("dyer"), true); // есть в en_US
});

test("англ. словарь: слово в латинице перестаёт быть ошибкой раскладки", () => {
    const { aff, dic } = embeddedDictionary();
    const core = new SpellcheckerCore(true, false, false, true);
    core.dictionary = HunspellDictionary.fromContent({ aff, dic });
    core.dictionaryLoaded = true;

    // «dyer» даёт кириллицей «внук» → без англ. словаря это ошибка раскладки.
    assert.equal(core.isWordValid("dyer"), false);

    core.englishDictionary = HunspellDictionary.fromContent({ aff: "SET UTF-8", dic: "1\ndyer" });
    assert.equal(core.isWordValid("dyer"), true);
    // Настоящая ошибка раскладки не английское слово — остаётся ошибкой.
    assert.equal(core.isWordValid("ghbdtn"), false);
});
