import assert from "node:assert/strict";
import test from "node:test";

import {
    parseAutoReplacements,
    parseWordList,
    serializeAutoReplacements,
    serializeWordList,
} from "../src/storage/parse";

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
