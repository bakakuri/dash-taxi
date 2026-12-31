#!/usr/bin/env python3
# osmium export-ის GeoJSON ნაკადს აქცევს addresses ცხრილის სტრიქონებად (TSV).
import json, math, sys

PLACES = {'city': 1, 'town': 2, 'village': 3, 'hamlet': 3, 'suburb': 3, 'neighbourhood': 3}
POI = ('amenity', 'shop', 'tourism', 'office', 'leisure', 'historic', 'healthcare', 'craft', 'aeroway', 'railway', 'public_transport', 'natural', 'man_made')
NAMES = ('name', 'name:ka', 'name:en', 'name:ru', 'name:hy', 'name:az', 'alt_name', 'old_name')

def center(geometry):
    points = []
    def walk(c):
        if c and isinstance(c[0], (int, float)):
            points.append(c)
        else:
            for x in c:
                walk(x)
    walk(geometry['coordinates'])
    if geometry['type'] == 'LineString':
        return points[len(points) // 2]
    return (sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points))

def clean(s):
    return ' '.join(str(s).replace('\\', ' ').split())

items, grid = [], {}
for line in sys.stdin:
    line = line.strip().lstrip('\x1e')
    if not line:
        continue
    f = json.loads(line)
    t, g = f.get('properties') or {}, f.get('geometry')
    if not g or not g.get('coordinates'):
        continue
    name = t.get('name:ka') or t.get('name') or ''
    house, street = t.get('addr:housenumber'), t.get('addr:street:ka') or t.get('addr:street') or t.get('addr:place')
    place = t.get('place')
    if place in PLACES and name:
        kind, rank = 'place', PLACES[place]
    elif house and street:
        kind, rank = 'house', 5
    elif t.get('highway') and name:
        kind, rank = 'street', 4
    elif name and any(k in t for k in POI):
        kind, rank = 'poi', 6
    else:
        continue
    lon, lat = center(g)
    title = clean(f'{street} {house}') if kind == 'house' else clean(name)
    words = [t[k] for k in NAMES if t.get(k)]
    if house:
        words += [street or '', t.get('addr:street') or '', house]
    if kind == 'house' and name:
        words.append(name)
        title = f'{title} ({clean(name)})'
    items.append((kind, title, words, lat, lon, rank))
    if kind == 'place' and rank <= 3 and place not in ('suburb', 'neighbourhood'):
        cell = (math.floor(lat * 10), math.floor(lon * 10))
        grid.setdefault(cell, []).append((lat, lon, title, [t[k] for k in NAMES if t.get(k)]))

def city_of(lat, lon):
    cx, cy = math.floor(lat * 10), math.floor(lon * 10)
    best, limit = None, 0.12 ** 2
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for p in grid.get((cx + dx, cy + dy), ()):
                d = (p[0] - lat) ** 2 + ((p[1] - lon) * 0.75) ** 2
                if d < limit:
                    best, limit = p, d
    return best

seen = set()
for kind, title, words, lat, lon, rank in items:
    town = None if kind == 'place' else city_of(lat, lon)
    city = town[2] if town else ''
    # ქუჩა ბევრ მონაკვეთად არის დაყოფილი; ერთ დასახლებაში ერთხელ ვწერთ.
    key = (kind, title, city) if kind == 'street' else (kind, title, round(lat, 3), round(lon, 3))
    if key in seen:
        continue
    seen.add(key)
    alt = clean(' '.join(dict.fromkeys(words + (town[3] if town else [])))).lower()
    print('\t'.join([kind, title, alt, city, f'{lat:.6f}', f'{lon:.6f}', str(rank)]))
