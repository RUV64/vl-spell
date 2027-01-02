import assert from "node:assert/strict";
import test from "node:test";

import { loadDictionary } from "../src/storage/loader";
import { SpellcheckerCore } from "../src/core/spellchecker-core";

test("storage/loader: вшитый словарь собирается и подключается", async () => {
    const core = new SpellcheckerCore(true, false, false, false);
    const result = await loadDictionary(core);

    assert.equal(result.dictionaryReady, true);
    assert.equal(result.dictionaryFormat, "hunspell");
    assert.ok(result.dictionarySize > 1000, `size=${result.dictionarySize}`);
    assert.equal(core.isDictionaryReady(), true);
    assert.ok(core.englishDictionary, "английский словарь должен быть подключён");
});
