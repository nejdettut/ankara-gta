#!/usr/bin/env python3
"""OSM (overpass 'out geom' xml) -> tiled compact JSON for the game. usage: osm2game.py in1.osm [in2.osm ...] outdir [--merge]"""
import sys, json, math, os, collections
import xml.etree.ElementTree as ET
LAT0, LON0 = 39.9208, 32.8541
KZ = 110574.0; KX = 111320.0*math.cos(math.radians(LAT0))
TILE = 1000
def proj(lat, lon): return ((lon-LON0)*KX, (LAT0-lat)*KZ)
ROAD = {'motorway':(1,14),'motorway_link':(1,7),'trunk':(2,13),'trunk_link':(2,7),'primary':(3,12),'primary_link':(3,7),
 'secondary':(4,10),'secondary_link':(4,6),'tertiary':(5,8),'tertiary_link':(5,6),'residential':(6,6.5),'unclassified':(6,6),
 'living_street':(7,5),'service':(8,4),'pedestrian':(9,5),'footway':(10,2),'steps':(10,2),'cycleway':(10,2.5),'path':(10,1.5),'track':(11,3)}
def rnd(v): return round(v,1)
def main(srcs, out, merge=False):
    import itertools; seen_ids = set()
    tiles = collections.defaultdict(lambda: {'r':[],'b':[],'a':[],'l':[]})
    names = []; pois = []
    ov = {'r':[],'a':[],'l':[]}; ovk = {'r':[],'a':[],'l':[]}
    cnt = collections.Counter()
    def tk(x, z): return (int(math.floor(x/TILE)), int(math.floor(z/TILE)))
    for ev, el in itertools.chain.from_iterable(ET.iterparse(sp) for sp in srcs):
        if el.tag != 'way':
            if el.tag == 'node':
                nt = {x.get('k'): x.get('v') for x in el.findall('tag')}
                nm = nt.get('name')
                if nm and el.get('lat'):
                    x, z = proj(float(el.get('lat')), float(el.get('lon')))
                    ty = None
                    if nt.get('railway') in ('station','halt','tram_stop','subway_entrance') or nt.get('station') in ('subway','light_rail') or nt.get('public_transport') == 'station': ty = 'st'
                    elif nt.get('place') in ('suburb','neighbourhood','quarter','town','village','city','locality'): ty = 'pl'
                    elif nt.get('aeroway') in ('aerodrome','helipad','terminal'): ty = 'av'
                    elif nt.get('tourism') in ('attraction','museum','hotel') or nt.get('historic') or nt.get('amenity') in ('university','hospital','place_of_worship'): ty = 'hi'
                    if ty: pois.append([ty, nm, rnd(x), rnd(z), nt.get('station') or nt.get('railway') or nt.get('place') or nt.get('aeroway') or nt.get('amenity') or '']); cnt['poi'] += 1
            if el.tag in ('node','relation'): el.clear()
            continue
        wid = el.get('id')
        if wid in seen_ids: el.clear(); continue
        seen_ids.add(wid)
        t = {x.get('k'): x.get('v') for x in el.findall('tag')}
        nd = [(float(n.get('lat')), float(n.get('lon'))) for n in el.findall('nd') if n.get('lat')]
        el.clear()
        if len(nd) < 2: continue
        P = [proj(a, b) for a, b in nd]
        cx = sum(p[0] for p in P)/len(P); cz = sum(p[1] for p in P)/len(P)
        key = tk(cx, cz)
        flat = [rnd(v) for p in P for v in p]
        if 'building' in t and len(P) >= 4:
            h = None
            try:
                if 'height' in t: h = float(t['height'].split()[0].replace(',','.'))
                elif 'building:levels' in t: h = float(t['building:levels'])*3.2+1
            except: h = None
            if h is None:
                h = {'apartments':18,'residential':12,'house':7,'detached':7,'commercial':14,'office':24,'industrial':9,'warehouse':8,'retail':9,'school':11,'university':14,'hospital':20,'hotel':25,'mosque':14,'church':10,'garage':3,'garages':3,'shed':3,'roof':4,'service':4,'hut':3}.get(t['building'], 10)
            cat = {'industrial':1,'warehouse':1,'factory':1,'commercial':2,'retail':2,'office':2,'hotel':2,'school':3,'university':3,'college':3,'hospital':4,'mosque':5,'house':6,'detached':6,'residential':7,'apartments':7}.get(t['building'], 0)
            tiles[key]['b'].append([round(h,1), cat] + flat); cnt['b'] += 1
            if t.get('name') and h > 0: names.append([t['name'], rnd(cx), rnd(cz), 'b'])
        elif 'highway' in t and t['highway'] in ROAD:
            c, w = ROAD[t['highway']]
            if 'width' in t:
                try: w = float(t['width'])
                except: pass
            elif 'lanes' in t:
                try: w = max(w, int(t['lanes'])*3.4)
                except: pass
            fl = (1 if t.get('oneway') == 'yes' else 0) | (2 if t.get('bridge') in ('yes','viaduct') else 0) | (4 if t.get('tunnel') in ('yes','building_passage') else 0)
            try: lay = int(t.get('layer', 0))
            except: lay = 0
            tiles[key]['r'].append([c, w, fl, lay, t.get('name','')] + flat)
            if c <= 5: ovk['r'].append(key); ov['r'].append([c] + [rnd(v) for p in P[::2 if len(P)>8 else 1] for v in p] + ([rnd(P[-1][0]), rnd(P[-1][1])] if len(P)>8 and len(P)%2==0 else [])); cnt['r'] += 1
            if t.get('name') and c <= 5: names.append([t['name'], rnd(cx), rnd(cz), 'r'])
        elif t.get('aeroway') in ('runway','taxiway') and len(P) >= 2:
            try: w = float(t.get('width', 45 if t['aeroway']=='runway' else 18))
            except: w = 30
            tiles[key]['l'].append([30 if t['aeroway']=='runway' else 31, round(w)] + flat); cnt['rw'] += 1
        else:
            kind = None
            if t.get('natural') == 'water' or t.get('waterway') in ('riverbank',) or t.get('landuse') in ('reservoir','basin'): kind = 1
            elif t.get('leisure') in ('park','garden','playground','recreation_ground','golf_course','pitch'): kind = 2
            elif t.get('landuse') in ('forest','grass','meadow','cemetery','village_green','orchard','vineyard') or t.get('natural') in ('wood','scrub','grassland'): kind = 3
            elif t.get('landuse') in ('industrial','quarry'): kind = 4
            elif t.get('landuse') in ('commercial','retail'): kind = 5
            elif t.get('landuse') in ('residential',): kind = 6
            elif t.get('landuse') in ('farmland','farmyard'): kind = 7
            elif t.get('amenity') in ('university','college','school') : kind = 8
            elif t.get('aeroway') in ('aerodrome','apron','runway','taxiway'): kind = 9
            if kind and len(P) >= 3:
                tiles[key]['a'].append([kind] + flat); cnt['a'] += 1
                if kind in (1,2,3,9):
                    xs=[p[0] for p in P]; zs=[p[1] for p in P]
                    if (max(xs)-min(xs))*(max(zs)-min(zs)) > 30000: ov['a'].append([kind] + [rnd(v) for p in P[::max(1,len(P)//40)] for v in p]); ovk['a'].append(key)
                if t.get('name') and kind in (2,8): names.append([t['name'], rnd(cx), rnd(cz), 'a'])
            elif t.get('railway') in ('rail','subway','light_rail','tram','narrow_gauge'):
                k = {'rail':0,'subway':1,'light_rail':1,'tram':2,'narrow_gauge':0}[t['railway']]
                if t.get('tunnel') == 'yes': k += 10
                tiles[key]['l'].append([k] + flat); cnt['l'] += 1
                ov['l'].append([k] + [rnd(v) for p in P[::3 if len(P)>9 else 1] for v in p]); ovk['l'].append(key)
            elif t.get('waterway') in ('river','stream','canal'):
                tiles[key]['l'].append([20] + flat); cnt['w'] += 1
    os.makedirs(out, exist_ok=True)
    idx = {}; old = {}; added = 0
    if merge and os.path.exists(os.path.join(out,'index.json')):
        old = json.load(open(os.path.join(out,'index.json'))); idx = dict(old['tiles'])
    if merge and os.path.exists(os.path.join(out,'overview.json')):
        o0 = json.load(open(os.path.join(out,'overview.json')))
        for k in ('r','a','l'): o0[k] += [e for e, kk in zip(ov[k], ovk[k]) if f"{kk[0]},{kk[1]}" not in idx]
        ov = o0
    json.dump(ov, open(os.path.join(out,'overview.json'),'w'), separators=(',',':'))
    for (i, j), d in tiles.items():
        fn = f"t_{i}_{j}.json"
        if merge and f"{i},{j}" in idx: continue
        added += 1
        with open(os.path.join(out, fn), 'w') as f: json.dump(d, f, separators=(',',':'))
        idx[f"{i},{j}"] = [len(d['b']), len(d['r'])]
    json.dump({'lat0':LAT0,'lon0':LON0,'tile':TILE,'tiles':idx,'names':(old.get('names',[]) if merge else [])+names}, open(os.path.join(out,'index.json'),'w'), ensure_ascii=False, separators=(',',':'))
    pf = os.path.join(out, 'poi.json'); p0 = json.load(open(pf)) if (merge and os.path.exists(pf)) else []
    seen = {(q[1], round(q[2]), round(q[3])) for q in p0}
    json.dump(p0 + [q for q in pois if (q[1], round(q[2]), round(q[3])) not in seen], open(pf, 'w'), ensure_ascii=False, separators=(',',':'))
    print(cnt, len(tiles), 'tiles seen,', added, 'written', len(names), 'names')
args = [a for a in sys.argv[1:] if not a.startswith('--')]
main(args[:-1], args[-1], '--merge' in sys.argv)
