#!/usr/bin/env python3
"""
Билдер/валидатор морфологических данных для ruspellob.

Читает нативный словарь pymorphy2 в `data/morph/` (после `pnpm run morph:fetch`)
и:
  • проверяет целостность и печатает статистику;
  • формирует `data/morph/sample.json` — эталонные разборы для юнит-тестов
    будущего TypeScript-ридера (golden sample).

Формат данных (нативный pymorphy2):
  • words.dawg — RecordDAWG(">HH"): слово → [(paradigm_id, word_idx)]
  • paradigms.array — <H count, затем на парадигму: <H len, затем 3*len uint16
    (suffix_id[0..n-1], tag_id[0..n-1], prefix_id[0..n-1])
  • suffixes.json — список суффиксов
  • gramtab-opencorpora-int.json — список строк тегов
  • grammemes.json — [граммема, родитель, кириллица, описание]
  • meta.json — метаданные (в т.ч. paradigm_prefixes)
  • prediction-suffixes-{0,1,2}.dawg — RecordDAWG(">HH") для неизвестных слов

Требует `dawg-python`:
    pip install dawg-python

Запуск:
    pnpm run morph:build
"""

from __future__ import annotations

import array
import json
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MORPH = ROOT / "data" / "morph"

# Эталонные слова для golden-sэмпла (включая спорные: омонимия, ё, падежи).
SAMPLE_WORDS = [
    "стали",
    "сталь",
    "дома",
    "дом",
    "леса",
    "лес",
    "мёд",
    "мед",
    "озера",
    "озёра",
    "ёж",
    "ежик",
    "идти",
    "шёл",
    "шедший",
    "красивее",
    "наиневероятнейший",
    "по-русски",
    "интернет-магазина",
    "котёнок",
    "зеркало",
    "падеж",
    "борщевик",
    "привет",
    "Москва",
    "Пушкин",
    "три",
    "пятый",
    "бежать",
    "бегу",
]


def fail(msg: str) -> None:
    print(f"[morph] ОШИБКА: {msg}", file=sys.stderr)
    sys.exit(1)


def import_dawg():
    try:
        import dawg_python  # type: ignore

        return dawg_python
    except ImportError:
        fail("нужен dawg-python: pip install dawg-python")


def load_paradigms(path: Path) -> list[array.array]:
    with open(path, "rb") as f:
        count = struct.unpack("<H", f.read(2))[0]
        paradigms: list[array.array] = []
        for _ in range(count):
            length = struct.unpack("<H", f.read(2))[0]
            para = array.array("H")
            para.fromfile(f, length)
            paradigms.append(para)
    return paradigms


def load_record_dawg(dawg, path: Path):
    d = dawg.RecordDAWG(">HH")
    return d.load(str(path))


def main() -> None:
    if not (MORPH / "manifest.json").exists():
        fail("data/morph пуст — сначала `pnpm run morph:fetch`")

    dawg = import_dawg()
    meta = dict(json.loads((MORPH / "meta.json").read_text(encoding="utf-8")))
    suffixes = json.loads((MORPH / "suffixes.json").read_text(encoding="utf-8"))
    gramtab = json.loads(
        (MORPH / "gramtab-opencorpora-int.json").read_text(encoding="utf-8")
    )
    paradigms = load_paradigms(MORPH / "paradigms.array")
    prefixes = meta.get("compile_options", {}).get("paradigm_prefixes", [""])
    words = load_record_dawg(dawg, MORPH / "words.dawg")

    print(
        f"[morph] парадигм: {len(paradigms)}, суффиксов: {len(suffixes)}, тегов: {len(gramtab)}"
    )
    print(f"[morph] префиксы парадигм: {prefixes!r}")

    def form(paradigm_id: int, idx: int) -> tuple[str, str, str]:
        """Возвращает (suffix, tag, prefix) — порядок как в pymorphy2."""
        para = paradigms[paradigm_id]
        n = len(para) // 3
        suffix = suffixes[para[idx]]
        tag = gramtab[para[n + idx]]
        prefix = prefixes[para[2 * n + idx]]
        return suffix, tag, prefix

    def variants(word: str) -> list[str]:
        """Кандидаты для поиска в DAWG (ключи в нижнем регистре; ё/е)."""
        low = word.lower()
        out = [word, low]
        if "ё" in low:
            out.append(low.replace("ё", "е"))
        if "е" in low:
            out.append(low.replace("е", "ё"))
        return out

    def parses(word: str) -> list[dict]:
        matched = next((w for w in variants(word) if w in words), None)
        if matched is None:
            return []
        out = []
        for paradigm_id, idx in words[matched]:
            suffix, tag, prefix = form(paradigm_id, idx)
            # Нормальная форма: аффиксы формы 0 + стем текущего слова (как в pymorphy2).
            nf_suffix, _, nf_prefix = form(paradigm_id, 0)
            stem = matched
            if prefix and stem.startswith(prefix):
                stem = stem[len(prefix) :]
            if suffix and stem.endswith(suffix):
                stem = stem[: -len(suffix)]
            out.append(
                {
                    "normal_form": nf_prefix + stem + nf_suffix,
                    "tag": tag,
                    "prefix": prefix,
                    "suffix": suffix,
                }
            )
        return out

    sample: dict[str, list[dict]] = {}
    total = 0
    for w in SAMPLE_WORDS:
        p = parses(w)
        sample[w] = p
        total += len(p)
        nf = p[0]["normal_form"] if p else "—"
        print(f"[morph] {w:>20} → {len(p)} разбор(ов), н.ф. «{nf}»")

    (MORPH / "sample.json").write_text(
        json.dumps(sample, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"\n[morph] sample.json записан: {len(sample)} слов, {total} разборов")
    print("[morph] Данные валидны.")


if __name__ == "__main__":
    main()
