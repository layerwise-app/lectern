"""Builds the self-hosted fonts and the metrics the layout engine measures with.

Usage: python scripts/build-fonts.py <folder with the Google Fonts TTF files>
Needs: pip install fonttools brotli uharfbuzz

Writes public/fonts/<face>.woff2 (screen), public/fonts/<face>.ttf (PDF), and
src/engine/metrics.json (advance widths and kerning, in thousandths of an em).
"""
import io, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools import subset
import uharfbuzz as hb

SRC = sys.argv[1] if len(sys.argv) > 1 else 'fonts'
OUT = 'public/fonts'
# face: (file, axes, use lining tabular figures)
FACES = {
    'archivo-400': ('archivo.ttf', dict(wght=420, wdth=100), True),
    'archivo-400i': ('archivo-i.ttf', dict(wght=420, wdth=100), True),
    'archivo-600': ('archivo.ttf', dict(wght=640, wdth=100), True),
    'archivo-700': ('archivo.ttf', dict(wght=720, wdth=96), False),
    'garamond-400': ('ebgaramond.ttf', dict(wght=440), True),
    'garamond-400i': ('ebgaramond-i.ttf', dict(wght=440), True),
    'garamond-600': ('ebgaramond.ttf', dict(wght=640), True),
    'garamond-500d': ('ebgaramond.ttf', dict(wght=500), False),
    'martian-300': ('martian.ttf', dict(wght=320, wdth=75), True),
    'martian-600': ('martian.ttf', dict(wght=640, wdth=75), True),
    'gothic-400': ('leaguegothic.ttf', dict(wdth=100), False),
    'zilla-500': ('zilla-500.ttf', None, True),
    'zilla-500i': ('zilla-500i.ttf', None, True),
    'zilla-700': ('zilla-700.ttf', None, True),
    'bodoni-400': ('bodoni.ttf', dict(wght=430, opsz=60), False),
    'bodoni-400i': ('bodoni-i.ttf', dict(wght=430, opsz=60), False),
    'jost-400': ('jost.ttf', dict(wght=400), True),
    'jost-400i': ('jost-i.ttf', dict(wght=400), True),
    'jost-600': ('jost.ttf', dict(wght=580), True),
    'bricolage-400': ('bricolage.ttf', dict(wght=430, wdth=100, opsz=24), True),
    'bricolage-600': ('bricolage.ttf', dict(wght=680, wdth=100, opsz=24), True),
    'bricolage-800': ('bricolage.ttf', dict(wght=800, wdth=84, opsz=96), False),
    'instrument-400': ('instrument.ttf', dict(wght=420, wdth=100), True),
    'instrument-400i': ('instrument-i.ttf', dict(wght=420, wdth=100), True),
    'instrument-600': ('instrument.ttf', dict(wght=600, wdth=100), True),
    'dmmono-400': ('dmmono-400.ttf', None, False),
    'dmmono-500': ('dmmono-500.ttf', None, False),
}
CPS = (list(range(0x20, 0x7f)) + list(range(0xa0, 0x180)) + [0x192, 0x218, 0x219, 0x21a, 0x21b]
       + list(range(0x2010, 0x2028)) + [0x2030, 0x2032, 0x2033, 0x2039, 0x203a, 0x2044, 0x20ac, 0x2122,
       0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x2248, 0x2260, 0x2264, 0x2265])
KERN = [c for c in range(0x21, 0x7f)] + [0x2018, 0x2019, 0x201c, 0x201d, 0x2013, 0x2014, 0xe9]


def figures(font):
    """Points the digits at lining, tabular shapes so columns of numbers align."""
    if 'GSUB' not in font:
        return
    gsub = font['GSUB'].table
    for tag in ('lnum', 'tnum'):
        lookups = {i for f in gsub.FeatureList.FeatureRecord if f.FeatureTag == tag for i in f.Feature.LookupListIndex}
        swap = {}
        for i in lookups:
            for st in gsub.LookupList.Lookup[i].SubTable:
                st = getattr(st, 'ExtSubTable', st)
                if getattr(st, 'LookupType', 0) == 1:
                    swap.update(st.mapping)
        for table in font['cmap'].tables:
            if table.isUnicode():
                for d in range(0x30, 0x3a):
                    if d in table.cmap:
                        table.cmap[d] = swap.get(table.cmap[d], table.cmap[d])


def build(item):
    face, (file, axes, tab) = item
    font = TTFont(os.path.join(SRC, file))
    if axes:
        have = {a.axisTag for a in font['fvar'].axes}
        font = instantiateVariableFont(font, {k: v for k, v in axes.items() if k in have})
    if tab:
        figures(font)
    opts = subset.Options(layout_features=['kern', 'liga', 'mark', 'ccmp'], hinting=False, name_IDs=['*'], notdef_outline=True)
    s = subset.Subsetter(opts)
    s.populate(unicodes=CPS)
    s.subset(font)
    # Every face gets the same vertical box, so the browser, canvas, and PDF agree.
    upm = font['head'].unitsPerEm
    hh, o2 = font['hhea'], font['OS/2']
    hh.ascent, hh.descent, hh.lineGap = round(upm * .8), -round(upm * .2), 0
    o2.sTypoAscender, o2.sTypoDescender, o2.sTypoLineGap = hh.ascent, hh.descent, 0
    o2.usWinAscent, o2.usWinDescent = hh.ascent, -hh.descent
    buf = io.BytesIO()
    font.save(buf)
    data = buf.getvalue()
    font.flavor = 'woff2'
    font.save(f'{OUT}/{face}.woff2')
    lean = TTFont(io.BytesIO(data))
    for t in ('GSUB', 'GPOS', 'GDEF', 'STAT', 'meta', 'DSIG'):
        if t in lean:
            del lean[t]
    lean.save(f'{OUT}/{face}.ttf')

    f = TTFont(io.BytesIO(data))
    upm, cmap, hmtx, os2, hhea = f['head'].unitsPerEm, f.getBestCmap(), f['hmtx'], f['OS/2'], f['hhea']
    k = 1000 / upm
    chars = ''.join(chr(c) for c in CPS if c in cmap)
    adv = [round(hmtx[cmap[ord(c)]][0] * k) for c in chars]
    hbf = hb.Font(hb.Face(data))
    kern = {}
    for a in KERN:
        row = []
        for b in KERN:
            if a not in cmap or b not in cmap:
                continue
            buf2 = hb.Buffer(); buf2.add_str(chr(a) + chr(b)); buf2.guess_segment_properties()
            hb.shape(hbf, buf2, {'liga': False, 'ccmp': False})
            d = round((buf2.glyph_positions[0].x_advance - hmtx[cmap[a]][0]) * k)
            if abs(d) >= 6:
                row.append((d, chr(b)))
        groups = {}
        for d, b in row:
            groups[d] = groups.get(d, '') + b
        if groups:
            kern[chr(a)] = [x for d, bs in sorted(groups.items()) for x in (d, bs)]
    name = f['name']
    return face, dict(
        name=(name.getDebugName(16) or name.getDebugName(1)),
        asc=round(hhea.ascent * k), desc=round(-hhea.descent * k),
        cap=round(getattr(os2, 'sCapHeight', 0) * k) or 700, xh=round(getattr(os2, 'sxHeight', 0) * k) or 500,
        chars=chars, adv=adv, kern=kern)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if len(sys.argv) > 2:  # one face, for the parent process below
        print(json.dumps(build((sys.argv[2], FACES[sys.argv[2]]))))
        sys.exit()

    def run(face):
        out = subprocess.run([sys.executable, __file__, SRC, face], capture_output=True, text=True, check=True).stdout
        return json.loads(out.strip().splitlines()[-1])

    with ThreadPoolExecutor(6) as ex:
        res = dict(ex.map(run, FACES))
    json.dump(res, open('src/engine/metrics.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    with open('src/styles/fonts.css', 'w') as css:
        css.write('/* Written by scripts/build-fonts.py */\n')
        for f in FACES:
            css.write(f"@font-face {{ font-family: '{f}'; src: url('/fonts/{f}.woff2') format('woff2'); font-display: block; }}\n")
    for k2, m in res.items():
        print(k2, m['name'], len(m['chars']), m['cap'], m['xh'], len(m['kern']))
