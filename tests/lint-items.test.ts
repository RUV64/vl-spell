import assert from "node:assert/strict";
import test from "node:test";

import { collectLintItems } from "../src/editor/lint-items";

test("collectLintItems: орфография (error) + грамматика (warning) с заменой", () => {
    const items = collectLintItems(
        [{ word: "дом", from: 0, to: 3, suggestions: [] }],
        [{ from: 4, to: 5, message: "запятая", replacement: ", " }],
    );
    assert.equal(items.length, 2);
    assert.deepEqual(items[0], { from: 0, to: 3, severity: "error", message: "" });
    assert.deepEqual(items[1], { from: 4, to: 5, severity: "warning", message: "запятая", replacement: ", " });
});

test("collectLintItems: пустые списки", () => {
    assert.deepEqual(collectLintItems([], []), []);
});
