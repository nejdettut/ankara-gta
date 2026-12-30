# ANKARA GERÇEK HARİTA — Realistic 3D Open World (v4.0.0 AAA Edition)

Gerçek **OpenStreetMap** Ankara coğrafi verileri (**1.866 harita karosu**, ~143.500+ gerçek bina, 34.600+ gerçek yol, 15.700+ park/su/arazi alanı, Başkentray banliyö hattı, M2 Kızılay–Koru metro hattı, Esenboğa & Etimesgut Havalimanları ve Mogan/Eymir Gölleri) üzerine kurulmuş, Three.js WebGL2 / PBR tabanlı AAA 3D açık dünya şehir oyunu.

> **Önemli Koruma Notu:** Orijinal proje dosyalarına dokunulmamıştır (`original-backup/` klasöründe eksiksiz korunur). Tüm geliştirmeler `realistic-open-world/ankara-game/` kopyasında modüler mimariyle yapılmıştır.

---

## Kurulum ve Çalıştırma

### Yöntem 1 — Node.js / pnpm (Önerilen)
```bash
pnpm install
pnpm dev
```
Tarayıcıda aç: `http://localhost:8088/ankara-oyun.html`

Üretim derlemesi:
```bash
pnpm build
```

### Yöntem 2 — Windows PowerShell (Sıfır Bağımlılık)
Node.js veya Python kurulu olmayan Windows sistemlerde doğrudan çalışır:
```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
powershell -ExecutionPolicy Bypass -File serve.ps1 -Port 8088
```
Tarayıcıda aç: `http://localhost:8088/ankara-oyun.html`

### Yöntem 3 — Python 3
```bash
python3 build.py
python3 -m http.server 8088
```
Tarayıcıda aç: `http://localhost:8088/ankara-oyun.html`

---

## Modüler Teknik Mimari

Oyun `src/modules/` altında 6 bağımsız modüle ayrılmıştır ve derleme betiği (`build.py` / `build.ps1` / `scripts/build.js`) tarafından tek bir hızlı `ankara-oyun.html` dosyasına birleştirilir:

| Modül | Dosya | Sorumluluk |
|---|---|---|
| **Graphics & PBR** | `src/modules/graphics.js` | WebGL2 PBR materyaller, prosedürel HDR PMREM çevre haritası, Sobel normal/roughness dokuları (asfalt, kilit parke kaldırım, 6 bina cephe stili, kiremit çatı, hareketli su), 4 kademeli grafik kalitesi (`Düşük/Orta/Yüksek/Ultra`), HDR Bloom & ACES Tone Mapping |
| **Ankara City & Landmarks** | `src/modules/city.js` | 3D yükseltilmiş kaldırım ve bordürler, yaya geçitleri, üst geçit/köprüler, parapet/balkon/kiremit çatılı binalar, çok parçalı ağaçlar, sokak lambaları, çalışan trafik ışıkları, EGO durakları, benzin istasyonları ve 11 detaylı Ankara simge yapısı |
| **Character & Camera** | `src/modules/character_camera.js` | Çok eklemli gerçekçi insan & Zaman Robotu modelleri, yürüme/koşma/zıplama/dövüş animasyonları, duvar çarpışmalı 3. şahıs + göz hizası 1. şahıs + dönen direksiyonlu/dijital göstergeli kokpit kamerası (`V`) |
| **Vehicles & Traffic** | `src/modules/vehicles_traffic.js` | 12 araç türü (`sedan`, `hatchback`, `suv`, `sport`, `van`, `taxi`, `dolmus`, `bus`, `police`, `train`, `plane`, `heli`), dönen/direksiyonlu tekerlekler, süspansiyon/drift/yakıt/hasar fiziği, trafik ışıklarına uyan trafik, 2+ yıldız polis takip araçları ve şemsiyeli yayalar |
| **Gameplay, Audio & Weather** | `src/modules/audio_weather_missions.js` | 3D konumsal Web Audio motoru (RPM motor sesi, lastik kayması, ayak sesleri, 5 radyo istasyonu, 3D polis sireni, gök gürültüsü), 5 hava durumu (`Açık/Bulutlu/Yağmurlu/Sisli/Karlı`), 8 Ankara yan görevi ve `SaveManager` (`localStorage`) |
| **AAA UI, HUD & GPS Map** | `src/modules/ui_hud_map.js` & `src/template.html` | Sekmeli karanlık AAA ana menü (Oyna/Devam Et, Karakterler, Garaj, Görevler, Harita, Ayarlar, Kontroller), dayanıklılık/yakıt/hasar/FPS HUD'ı ve gerçek Ankara yol ağı üzerinde A* GPS rota hesaplamalı büyük harita (`M`) |

---

## Kontroller

| Tuş | İşlev |
|---|---|
| `W A S D` | Hareket / Araç sürüşü |
| `Shift` | Koşma (dayanıklılık barı ile) / Helikopter alçalma |
| `Space` | Zıplama / El freni (drift) / Helikopter yükselme |
| `E` | Araca bin / in / Metro / Kafe / Gardırop / Yol yardımı |
| `Q` (Basılı Tut) | Ağır çekim GTA V Radyo & Mekanik Aksiyon Çarkı |
| `V` | Kamera değiştir (3. Şahıs / 1. Şahıs / Yakın Takip / Kaput / Kokpit / Sinematik) |
| `P` | GTA Fotoğraf Modu (Serbest 360° kamera, 4 filtre & PNG indir) |
| `Z` | Araçta dörtlü flaşör aç/kapa |
| `B` | Takside sınırsız yolcu alma modu |
| `Fare sürükle / Tekerlek` | Kamera döndürme & yakınlaştırma |
| `J` / `K` / Tık | 3 vuruşlu dövüş kombosu |
| `F` | Korna (Polis aracında çakar/siren aç-kapa) |
| `R` | Radyo istasyonu değiştir (5 istasyon) |
| `M` | Büyük Ankara Haritası & GPS rota (`Sol tık`: GPS rotası, `Shift+Tık`: Işınlan) |
| `T` | Saati +3 saat ileri al |
| `Y` | Hava durumunu değiştir (`Açık → Bulutlu → Yağmurlu → Sisli → Karlı`) |
| `G` | Grafik kalitesi (`Düşük → Orta → Yüksek → Ultra`) |
| `H` | Yardım çubuğunu aç/kapat |
| `Esc` | Ana menü / Haritayı kapat |

*Tüm kısayol tuşları `Ana Menü → Kontroller` sekmesinden özelleştirilebilir.*

---

## Gerçek Veri vs. Prosedürel Üretim Şeffaflığı

- **Gerçek Coğrafi Veri (© OpenStreetMap katkıcıları, ODbL):**
  - 326 harita karosu (`data/tiles/t_X_Z.json`): Çankaya, Altındağ, Mamak, Keçiören, Pursaklar, Yenimahalle, Etimesgut (yaklaşık 37 km × 13 km gerçek Ankara koordinatları; merkez Kızılay `39.9208, 32.8541`).
  - Gerçek yol geometrileri, sokak adları, bina taban çokgenleri, park/göl alanları, Başkentray (`rail.json`) ve M2 Kızılay–Koru Metro (`metro.json`).
  - **Ek Veri Notu:** Esenboğa Havalimanı, Sincan batısı ve Gölbaşı/Mogan gölü çevresi için `OSM_SORGULARI.md` ve `tools/fetch_osm.py` / `tools/osm2game.py` kullanılarak ek OSM karoları sisteme eklenebilir.
- **Prosedürel Üretim (Telifsiz, Sıfır Harici Varlık):**
  - OSM'de yükseklik etiketi bulunmayan binalar için kategori ve taban alanına dayalı tahmini kat yükseklikleri kullanılır.
  - Tüm PBR dokular (normal/roughness/emissive), 3D karakter/araç/simge yapı geometrileri ve tüm ses efektleri/radyo kanalları tarayıcı içinde prosedürel olarak (Canvas2D + Three.js + Web Audio API) üretilir; telifli harici varlık kullanılmamıştır.
