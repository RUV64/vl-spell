import assert from "node:assert/strict";
import test from "node:test";

import { directiveRanges, userPatternRanges } from "../src/core/ignore-zones";
import { maskWithRanges } from "../src/core/mask";

test("директивы: disable … enable", () => {
    const text = "видно\n<!-- vl-spell:disable -->\nскрыто\n<!-- vl-spell:enable -->\nвидно2";
    const masked = maskWithRanges(text, directiveRanges(text));
    assert.equal(masked.includes("скрыто"), false);
    assert.equal(masked.includes("видно2"), true);
    assert.equal(masked.includes("vl-spell"), false);
});

test("директивы: disable-line и disable-next-line", () => {
    const text = "строка1 <!-- vl-spell:disable-line -->\nстрока2\n<!-- vl-spell:disable-next-line -->\nстрока3";
    const masked = maskWithRanges(text, directiveRanges(text));
    assert.equal(masked.includes("строка1"), false);
    assert.equal(masked.includes("строка2"), true);
    assert.equal(masked.includes("строка3"), false);
});

test("директивы: disable без enable — до конца", () => {
    const text = "видно\n<!-- vl-spell:disable -->\nскрыто";
    const masked = maskWithRanges(text, directiveRanges(text));
    assert.equal(masked.includes("скрыто"), false);
    assert.equal(masked.includes("видно"), true);
});

test("зоны: пользовательские regex-паттерны", () => {
    const text = "код TODO: fix и текст";
    const masked = maskWithRanges(text, userPatternRanges(text, ["TODO:\\s*fix"]));
    assert.equal(masked.includes("TODO"), false);
    assert.equal(masked.includes("текст"), true);
});

test("зоны: некорректный паттерн игнорируется", () => {
    assert.deepEqual(userPatternRanges("x", ["["]), []);
    assert.deepEqual(userPatternRanges("x", ["  "]), []);
});
