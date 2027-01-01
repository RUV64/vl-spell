import assert from "node:assert/strict";
import test from "node:test";

import { embeddedDictionary } from "../src/storage/embedded";
import { HunspellDictionary } from "../src/core/hunspell";
import { SpellcheckerCore } from "../src/core/spellchecker-core";
import { YO_WORDS } from "../src/core/yo";

const { aff, dic } = embeddedDictionary();
const dict = HunspellDictionary.fromContent({ aff, dic });

function makeCore(checkYo: boolean): SpellcheckerCore {
    const core = new SpellcheckerCore(true, false, false, false);
    core.dictionary = dict;
    core.dictionaryLoaded = true;
    core.checkYo = checkYo;
    return core;
}

test("ё-фикация: все формы списка есть в словаре", () => {
    for (const yo of YO_WORDS.values()) {
        assert.equal(dict.has(yo), true, `нет в словаре: ${yo}`);
    }
});

test("ё-фикация: включённая помечает слово и предлагает форму с ё", () => {
    const core = makeCore(true);
    assert.equal(core.isWordValid("еще"), false);
    assert.deepEqual(core.getSuggestions("еще"), ["ещё"]);

    // Отдельное ядро: кэш подсказок не зависит от регистра запроса.
    const coreCaps = makeCore(true);
    assert.equal(coreCaps.isWordValid("Еще"), false);
    assert.deepEqual(coreCaps.getSuggestions("Еще"), ["Ещё"]);
});

test("ё-фикация: выключенная — слово проходит", () => {
    const core = makeCore(false);
    assert.equal(core.isWordValid("еще"), true);
});

test("ё-фикация: омографы не трогаются", () => {
    const core = makeCore(true);
    // «все» и «небо» — самостоятельные слова, не ё‑варианты.
    assert.equal(core.isWordValid("все"), true);
    assert.equal(core.isWordValid("небо"), true);
});

test("ё-фикация: добавленное в словарь слово отменяет пометку", () => {
    const core = makeCore(true);
    core.sessionIgnored.add("еще");
    assert.equal(core.isWordValid("еще"), true);
});
