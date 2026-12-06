#!/usr/bin/env python3
"""res/puzzle/map.json — country outlines for the photo choice's map, cut to central Europe.
Source: world-atlas (Natural Earth, public domain) countries-50m.json, a TopoJSON.
  npm pack world-atlas && tar xzf world-atlas-*.tgz && python3 scripts/make_map.py package/countries-50m.json
Rings that touch the box are kept whole (the canvas clips); points are 0.02° apart at least."""
import json, sys
BOX = (3.0, 43.0, 16.0, 55.0)   # lon0, lat0, lon1, lat1
topo = json.load(open(sys.argv[1]))
sx, sy = topo['transform']['scale']; tx, ty = topo['transform']['translate']
arcs = []
for a in topo['arcs']:
    x = y = 0; pts = []
    for dx, dy in a:
        x += dx; y += dy; pts.append((x * sx + tx, y * sy + ty))
    arcs.append(pts)
def arc(i): return arcs[i] if i >= 0 else arcs[~i][::-1]
def ring(idx):
    out = []
    for i in idx:
        pts = arc(i); out += pts if not out else pts[1:]
    return out
def hit(r): return any(BOX[0] <= x <= BOX[2] and BOX[1] <= y <= BOX[3] for x, y in r)
def thin(r):
    o = [r[0]]
    for p in r[1:]:
        if abs(p[0] - o[-1][0]) + abs(p[1] - o[-1][1]) >= 0.02: o.append(p)
    return o
rings = []
for g in topo['objects']['countries']['geometries']:
    polys = [g['arcs']] if g['type'] == 'Polygon' else g['arcs'] if g['type'] == 'MultiPolygon' else []
    for poly in polys:
        for idx in poly:
            r = ring(idx)
            if hit(r): rings.append([[round(x, 2), round(y, 2)] for x, y in thin(r)])
json.dump({'box': BOX, 'rings': rings}, open('res/puzzle/map.json', 'w'), separators=(',', ':'))
print(len(rings), 'rings', sum(map(len, rings)), 'points')
