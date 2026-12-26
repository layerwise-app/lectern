"""Writes the letter widths of the system fonts that PowerPoint files name.

Usage: python scripts/measure-standins.py <folder with the fonts>
On a Mac the folder is /System/Library/Fonts/Supplemental. Needs fonttools.
"""
import json
import pathlib
import sys

from fontTools.ttLib import TTFont

FILES = {
    "Arial": "Arial.ttf",
    "Arial bold": "Arial Bold.ttf",
    "Arial italic": "Arial Italic.ttf",
    "Georgia": "Georgia.ttf",
    "Georgia bold": "Georgia Bold.ttf",
    "Georgia italic": "Georgia Italic.ttf",
    "Times New Roman": "Times New Roman.ttf",
    "Times New Roman italic": "Times New Roman Italic.ttf",
    "Impact": "Impact.ttf",
    "Courier New": "Courier New.ttf",
    "Courier New bold": "Courier New Bold.ttf",
}
CHARS = [chr(c) for c in [*range(32, 127), *range(160, 384), 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20AC]]

folder = pathlib.Path(sys.argv[1])
out = {}
for name, file in FILES.items():
    font = TTFont(folder / file)
    cmap, hmtx, em = font.getBestCmap(), font["hmtx"], font["head"].unitsPerEm
    chars = [c for c in CHARS if ord(c) in cmap]
    out[name] = {"chars": "".join(chars), "adv": [round(hmtx[cmap[ord(c)]][0] * 1000 / em) for c in chars]}
target = pathlib.Path(__file__).parent.parent / "src/lib/export/standins.json"
target.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
