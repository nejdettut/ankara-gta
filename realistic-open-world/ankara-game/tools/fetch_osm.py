#!/usr/bin/env python3
"""Gölge Takipçileri: Ankara için OpenStreetMap verisini indirir.
Kullanım (kendi bilgisayarında, internet gerekir; ek kurulum yok, sadece Python 3):
    python fetch_osm.py                      # Kızılay-Ulus-Çankaya çekirdeği -> ankara_core.json
    python fetch_osm.py --bbox 39.88,32.80,39.97,32.92 --out benim.json
bbox sırası: güney,batı,kuzey,doğu  (enlem,boylam).  Çıkan .json dosyasını bana yükle.
Veri © OpenStreetMap katılımcıları (ODbL)."""
import argparse, json, sys, time, urllib.request, urllib.parse

ENDPOINTS = ["https://overpass-api.de/api/interpreter",
             "https://overpass.kumi.systems/api/interpreter",
             "https://lz4.overpass-api.de/api/interpreter"]
CORE = "39.88,32.80,39.97,32.92"

def query(b):
    s, w, n, e = b
    bb = f"{s},{w},{n},{e}"
    return f"""[out:xml][timeout:240];
(
  way["highway"]["highway"!~"proposed|construction|corridor|elevator|bus_stop|platform"]({bb});
  way["building"]({bb});
  way["landuse"]({bb});
  way["leisure"~"park|garden|pitch|playground|stadium|sports_centre"]({bb});
  way["natural"~"water|wood|scrub"]({bb});
  way["waterway"~"river|stream|canal"]({bb});
  way["railway"~"rail|subway|light_rail|tram|platform"]({bb});
  way["amenity"~"university|college|hospital|school|marketplace|bus_station"]({bb});
  way["aeroway"]({bb});
  node["place"~"suburb|neighbourhood|quarter"]({bb});
  node["tourism"~"attraction|museum|monument"]({bb});
  node["historic"]({bb});
  node["railway"~"station|subway_entrance"]({bb});
);
out body geom;"""

def post(q):
    data = urllib.parse.urlencode({"data": q}).encode()
    last = None
    for attempt in range(3):
        for ep in ENDPOINTS:
            try:
                req = urllib.request.Request(ep, data=data, headers={"User-Agent": "golge-takipcileri-ankara/0.4"})
                with urllib.request.urlopen(req, timeout=300) as r:
                    return r.read().decode("utf-8")
            except Exception as ex:
                last = ex; print("  uyarı:", ep, ex, file=sys.stderr); time.sleep(3)
    raise SystemExit(f"İndirilemedi: {last}")

POI_Q = """[out:xml][timeout:120];
( node["railway"~"station|halt|subway_entrance"]({bb}); node["station"~"subway|light_rail"]({bb}); node["public_transport"="station"]({bb});
  node["place"~"suburb|neighbourhood|quarter|town|village"]({bb}); node["aeroway"~"aerodrome|helipad|terminal"]({bb});
  node["historic"]["name"]({bb}); node["tourism"~"attraction|museum"]["name"]({bb}); );
out body;"""

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bbox", default=CORE); ap.add_argument("--out", default="ankara_core")
    ap.add_argument("--tiles", type=int, default=3, help="bölgeyi NxN parçaya böl (büyük alanlarda arttır)")
    ap.add_argument("--poi-only", action="store_true", help="sadece istasyon/mahalle adı noktaları")
    a = ap.parse_args()
    import os
    s, w, n, e = [float(x) for x in a.bbox.split(",")]
    base = os.path.splitext(a.out)[0]
    if a.poi_only:
        xml = post(POI_Q.replace("{bb}", f"{s},{w},{n},{e}"))
        open(base + ".osm", "w", encoding="utf-8").write(xml); print("Bitti ->", base + ".osm"); return
    N = max(1, a.tiles)
    for i in range(N):
        for j in range(N):
            b = (s + (n - s) * i / N, w + (e - w) * j / N, s + (n - s) * (i + 1) / N, w + (e - w) * (j + 1) / N)
            fn = f"{base}_{i*N+j+1}.osm"
            print(f"parça {i*N+j+1}/{N*N} indiriliyor -> {fn}", flush=True)
            xml = post(query(b)); open(fn, "w", encoding="utf-8").write(xml)
            print(f"   {os.path.getsize(fn)/1e6:.1f} MB"); time.sleep(2)
    print("Bitti. Çıkan .osm dosyalarının hepsini bana yükle (büyükse zip).")
if __name__ == "__main__": main()
