#!/usr/bin/env python3
"""Outlines of a TrueType font as a small JSON for the 3D letters (res/puzzle/font.json).
Capitals, digits and punctuation only (the letters are set in capitals).
Usage: font2json.py Inter-Bold.otf > res/puzzle/font.json
Glyph 'o' is a path in font units, y up: M x y · L x y · Q cx cy x y (TrueType's quadratic curves)."""
import json, sys
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen

f = TTFont(sys.argv[1]); gs = f.getGlyphSet(); cmap = f.getBestCmap()
chars = [chr(c) for c in list(range(0x20, 0x41)) + list(range(0x5B, 0x61)) + list(range(0x7B, 0x7F))] + [chr(c) for c in range(0x41, 0x5B)] + list('ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÕÖØÙÚÛÜŒ') + [chr(c) for c in [0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026]]
out = {}
for ch in chars:
    n = cmap.get(ord(ch))
    if not n: continue
    pen = DecomposingRecordingPen(gs); gs[n].draw(pen)
    o = []
    for op, a in pen.value:
        if op == 'moveTo': o += ['M', *a[0]]
        elif op == 'lineTo': o += ['L', *a[0]]
        elif op == 'qCurveTo':
            pts = list(a)
            if pts[-1] is None: continue
            for i in range(len(pts) - 1):   # implied on-curve points between consecutive off-curve ones
                c = pts[i]; e = pts[i + 1] if i == len(pts) - 2 else ((pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2)
                o += ['Q', *c, *e]
        elif op == 'curveTo':   # cubic (CFF fonts)
            o += ['C', *a[0], *a[1], *a[2]]
        elif op == 'closePath': o += ['Z']
    out[ch] = {'a': f['hmtx'][n][0], 'o': ' '.join(str(round(v)) if not isinstance(v, str) else v for v in o)}
json.dump({'ccw': 'CFF ' in f or 'CFF2' in f, 'upm': f['head'].unitsPerEm, 'asc': f['hhea'].ascent, 'glyphs': out}, sys.stdout, ensure_ascii=False, separators=(',', ':'))
