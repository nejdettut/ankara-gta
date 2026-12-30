# Gölge Takipçileri: Ankara
- Oyunu açmak: bu klasörde `python3 -m http.server 8000` çalıştır, tarayıcıda http://localhost:8000/ankara-oyun.html aç (data/ klasörü HTML'nin yanında olmalı).
- Kaynak: src/game.js (oyun), src/template.html (menü/sayfa). Derleme: `python3 build.py` -> ankara-oyun.html
- Harita verisi: data/tiles. Yeni OSM verisi: OSM_SORGULARI.md, tools/fetch_osm.py, tools/osm2game.py
- Tuşlar: WASD, Shift koş, E bin, Space el freni, J/K yumruk, R radyo, M harita, T saat, Y yağmur, G grafik kalitesi
