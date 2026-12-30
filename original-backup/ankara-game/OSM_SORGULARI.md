# Gölge Takipçileri: Ankara — ek harita verisi (OSM) sorguları

Elinde şu an Kızılay çevresi (enlem 39.857–39.984, boylam 32.62–33.06) var. Aşağıdaki bölgeler eksik.
Her bölgeyi ayrı indir; böylece dosyalar küçük kalır ve overpass-turbo çökmez.

## Yöntem A — betikle (önerilen, en güvenlisi)
Python 3 olan bir bilgisayarda (`fetch_osm.py` ile aynı klasörde):

    python fetch_osm.py --bbox 39.984,32.62,40.10,33.06 --out kuzey --tiles 2
    python fetch_osm.py --bbox 39.72,32.55,39.857,33.00 --out guney --tiles 2
    python fetch_osm.py --bbox 39.84,32.30,40.05,32.62  --out bati  --tiles 2
    python fetch_osm.py --bbox 40.07,32.92,40.19,33.08  --out esenboga
    python fetch_osm.py --bbox 39.78,32.30,40.20,33.30  --out poi --poi-only   (istasyon, mahalle adları)

## Yöntem B — overpass-turbo.eu (Export → "raw OSM data")
Aşağıdaki sorguda `[bbox:...]` satırını değiştirerek her bölge için ayrı çalıştır.

### 1) Kuzey: Keçiören, Pursaklar, Yenimahalle kuzeyi
    [out:xml][timeout:300][bbox:39.984,32.62,40.10,33.06];
    ( way["highway"]; way["building"]; way["landuse"]; way["leisure"]; way["natural"];
      way["waterway"]; way["railway"]; way["aeroway"]; node["place"]; );
    out body geom;

### 2) Güney: Çayyolu, Ümitköy, Gölbaşı, Mogan, Eymir
    [out:xml][timeout:300][bbox:39.72,32.55,39.857,33.00]; (aynı gövde)

### 3) Batı: Sincan, Eryaman, Etimesgut batısı, Temelli
    [out:xml][timeout:300][bbox:39.84,32.30,40.05,32.62]; (aynı gövde)

### 4) Esenboğa Havalimanı
    [out:xml][timeout:300][bbox:40.07,32.92,40.19,33.08]; (aynı gövde)

### 5) İstasyonlar ve mahalle adları (küçük dosya, tüm Ankara)
    [out:xml][timeout:120][bbox:39.78,32.30,40.20,33.30];
    ( node["railway"~"station|halt|subway_entrance"]; node["station"~"subway|light_rail"];
      node["public_transport"="station"]; node["place"~"suburb|neighbourhood|quarter|town|village"];
      node["aeroway"~"aerodrome|helipad|terminal"]; node["historic"]["name"]; node["tourism"~"attraction|museum"]["name"]; );
    out body;

## Dosyaları bana yükle
Betik her bölge için birkaç .osm dosyası üretir (kuzey_1.osm, kuzey_2.osm ...). Hepsini yükle (büyükse zip). Ben `tools/osm2game.py dosya1.osm dosya2.osm ... data/tiles --merge` ile mevcut haritaya eklerim;
var olan parçalar bozulmaz.

Not: 1–4 numaralı her dosya 30–80 MB olabilir. Tarayıcıda çok büyük gelirse bölgeyi ikiye böl (örn. kuzeyi 32.62–32.84 ve 32.84–33.06).
