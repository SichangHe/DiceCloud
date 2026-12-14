#!/usr/bin/env python3
"""Split a fetch-library.mjs output into one JSON file per library plus index.json.
Usage: tools/split-libraries.py <fetched.json> <outDir>"""
import json, sys, os, collections
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src))
os.makedirs(out, exist_ok=True)
subscribed = {l['_id'] for l in d['libraries']}
libs = {l['_id']: l for l in d['libraries'] + d.get('referencedLibraries', [])}
by_lib = collections.defaultdict(list)
for n in d['libraryNodes']:
    by_lib[n['root']['id']].append(n)
files = []
for lib_id, nodes in sorted(by_lib.items(), key=lambda kv: kv[0] not in subscribed):
    lib = libs.get(lib_id, {'_id': lib_id, 'name': lib_id})
    name = f'{lib_id}.json'
    key = 'libraries' if lib_id in subscribed else 'referencedLibraries'
    json.dump({key: [lib], 'libraryNodes': nodes}, open(os.path.join(out, name), 'w'), separators=(',', ':'))
    files.append(name)
    print(f'{name}: {lib["name"]}: {len(nodes)} nodes')
json.dump({'fetchedAt': d.get('fetchedAt'), 'files': files}, open(os.path.join(out, 'index.json'), 'w'), indent=1)
