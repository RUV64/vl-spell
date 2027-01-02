import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { createMorphAnalyzer, type MorphologyData } from "../src/core/morphology";
import { embeddedPrediction } from "../src/storage/embedded";

const dir = join(process.cwd(), "data", "morph");
const hasData = existsSync(join(dir, "words.dawg"));

function load(): MorphologyData {
    return {
        words: new Uint8Array(readFileSync(join(dir, "words.dawg"))),
        paradigms: new Uint8Array(readFileSync(join(dir, "paradigms.array"))),
        suffixes: JSON.parse(readFileSync(join(dir, "suffixes.json"), "utf8")),
        gramtab: JSON.parse(readFileSync(join(dir, "gramtab-opencorpora-int.json"), "utf8")),
        grammemes: JSON.parse(readFileSync(join(dir, "grammemes.json"), "utf8")),
        meta: JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")),
    };
}

test("предсказание: таблица читается", () => {
    const table = embeddedPrediction();
    assert.ok(table.lookup("ый").length > 0);
    assert.ok(table.lookup("овать").length > 0);
    assert.deepEqual(table.lookup("ъъъъъъ"), []);
});

test("предсказание: неизвестное слово разбирается по окончанию", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(load());
    morph.predictionTable = embeddedPrediction();
    for (const w of ["бутявкать", "крокозябра", "глокая"]) {
        const p = morph.parse(w)[0];
        assert.notEqual(p.tag.pos, "UNKN", w);
    }
});

test("предсказание: известное слово берётся из словаря", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(load());
    morph.predictionTable = embeddedPrediction();
    const parses = morph.parse("привет");
    assert.ok(parses.length > 0);
    // Словарный разбор (не предсказанный): есть парадигма и полный score.
    assert.ok(parses.some((p) => p.paraId >= 0 && p.score === 1 && p.normalForm === "привет"));
});
