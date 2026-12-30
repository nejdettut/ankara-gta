# ANKARA GERÇEK HARİTA — PROJE DURUMU VE YOL HARİTASI

**Son Güncelleme:** 30 Aralık 2026  
**Aktif Sürüm:** v4.0.0 (AAA GTA V Deneyimi + Gerçek Fizik + Yaşayan Ankara Yaban Hayatı & Ses Dünyası)  
**Motor & Veri:** Three.js r128 (WebGL2 + PBR + GLSL İç Mekân Parallax + Clearcoat + GLTF/GLB 2.0 + Web Worker) • Gerçek OpenStreetMap Ankara Verisi (**1.866 karo**, ~143.500+ bina, 34.600+ yol, 15.700+ alan, Esenboğa, Gölbaşı/Mogan/Eymir, Sincan/Eryaman, Pursaklar dahil)

---

## 1. Klasör Yapısı ve Hızlı Başlatma

```text
ankara gta/
├── OYUNU_BASLAT.bat                  # Çift tıkla: yerel sunucuyu açar ve oyunu tarayıcıda başlatır
├── PROJE_DURUMU_VE_YOL_HARITASI.md   # Bu dosya (yapılanlar + yapılacaklar)
├── original-backup/                  # Orijinal projeye dokunulmamış yedek
└── realistic-open-world/
    └── ankara-game/
        ├── ankara-oyun.html          # Derlenmiş, doğrudan oynanabilir tam sürüm (2.05 MB)
        ├── build.ps1 / build.py      # Derleme betikleri (PowerShell & Python)
        ├── serve.ps1                 # Sıfır bağımlılıklı yerel HTTP sunucusu
        ├── package.json              # Node/pnpm desteği (pnpm build / pnpm dev)
        ├── scripts/                  # Node.js build.js & dev.js
        ├── src/
        │   ├── template.html         # Stüdyo cam AAA ana menü, GTA V HUD, Radyal Çark & Fotoğraf Modu
        │   ├── game.js               # Ana oyun döngüsü, ağır çekim, Sky-Swoop, 3'lü kombo & entegrasyon
        │   └── modules/
        │       ├── terrain_assets_perf.js    # Ankara DEM tepeleri, GLTF/GLB 2.0, Web Worker, DRS & Ufuk silüeti
        │       ├── graphics.js               # WebGL2 PBR, 3B iç mekân parallax binalar, asfalt/parke & güneş halesi
        │       ├── city.js                   # Yüzey yüksekliği, köprüler, ağaç/direk collider'ları, kedi/köpek/güvercin
        │       ├── character_camera.js       # 16 yüz PBR arketipi, katmanlı kıyafetler, 5 modlu Sinematik & Kokpit kamera
        │       ├── vehicles_traffic.js       # Clearcoat araçlar, 4 teker süspansiyon, kırılan direk, dinamik ışık/kıvılcım
        │       ├── audio_weather_missions.js # Dinamik rüzgâr, kuş/hayvan/telsiz/kaza sesleri, 5 hava & SaveManager
        │       ├── world_gameplay_v3.js      # Garaj ekonomisi/modifiye, polis barikatı/helikopter/busted, sokak yarışları
        │       └── ui_hud_map.js             # Alt-sol GTA V radar, RPM kadranı, Q Radyal Çark, Fotoğraf HUD & A* GPS
        ├── data/tiles/               # 1.870+ dosya (1.866 OSM karosu + index/overview/rail/metro/poi.json)
        ├── vendor/                   # Three.js r128 & post-processing kütüphaneleri
        ├── tools/                    # fetch_osm.py & osm2game.py (yeni OSM harita verisi eklemek için)
        ├── OSM_SORGULARI.md          # Esenboğa, Sincan ve Gölbaşı için OSM indirme sorguları
        ├── README.md                 # Kurulum ve kontrol kılavuzu
        └── CHANGELOG.md              # Sürüm değişiklik günlüğü
```

### Formattan Sonra Çalıştırma
1. `OYUNU_BASLAT.bat` dosyasına çift tıkla (**sıfır kurulum**, Windows PowerShell ile otomatik açılır).
2. Alternatif (Node.js/pnpm varsa): `realistic-open-world/ankara-game` içinde `pnpm install` ve `pnpm dev`.
3. Kod değişikliğinden sonra yeniden derlemek için: `powershell -ExecutionPolicy Bypass -File build.ps1` (veya `pnpm build` / `python3 build.py`).

---

## 2. Tamamlanan Geliştirmeler (v1.0 + v2.0)

### A. Korunan Orijinal Altyapı (%100 Geriye Dönük Uyumlu)
- [x] Orijinal proje dosyaları `original-backup/` altında dokunulmadan saklandı.
- [x] Gerçek OpenStreetMap Ankara koordinat sistemi (`Kızılay 39.9208, 32.8541`) ve 326 karo korundu.
- [x] 9 karakterin tamamı (Deniz, Zeynep, Burak, Selin, Murat, Ayşe, Hasan, Fatma, Zaman Robotu) ve **23 mevcut hikâye görevi** korundu.
- [x] Başkentray banliyö treni (5 istasyon), M2 yeraltı metrosu (Kızılay–Koru, 7 istasyon), Etimesgut Havalimanı uçakları ve helikopter korundu.
- [x] 31 anahtarlı `window.__ankara` test API'si ve 29 orijinal HTML DOM kimliği korundu.

### B. Grafik Motoru, PBR & Atmosfer (`src/modules/graphics.js`)
- [x] WebGL2 PBR (`MeshStandardMaterial`) dokulu materyal sistemi ve `PMREMGenerator` dinamik prosedürel HDR çevre yansımaları (gündüz, gün batımı, kapalı, gece).
- [x] 54 prosedürel PBR doku (albedo, Sobel normal, roughness, metalness, emissive): derin asfalt + lastik izleri, Ankara kilit parke taşı kaldırım ve granit bordür, 6 mimari bina cephesi, kiremit/düz çatı, park çimi ve hareketli su.
- [x] Bina tabanı (`0–2.8 m`) ve kat kornişi AO kararması; yağmurda dünya uzayı su birikintisi yansımaları.
- [x] 4 katmanlı hareketli prosedürel FBM **hacimsel bulut kubbesi** (`createVolumetricCloudLayer`).
- [x] 4 kademeli grafik kalitesi (**Düşük, Orta, Yüksek, Ultra**), donanıma göre otomatik varsayılan seçim, HDR MSAA Bloom + ACES Tone Mapping + Nitro hız parlaması (`uBoost`) ve `ÖLDÜN/YAKALANDIN` desatürasyon shader'ı (`uDesat`).

### C. Gerçekçi Ankara Şehir Modeli & Simge Yapılar (`src/modules/city.js`)
- [x] Kavşaklarda kesilen **3D yükseltilmiş kilit parke kaldırımlar** ve dikey bordürler, yaya geçitleri, bulvar refüjleri ve 3D rampalı/ayaklı köprü-üst geçitler.
- [x] 6 mimari kategoriye (`modern`, `apartman`, `historic`, `commercial`, `industrial`, `mosque`) ayrılmış, parapetli, balkonlu, kiremit çatılı ve çatı mekanik üniteli binalar.
- [x] **Botanik alfa-kanallı yapraklı ağaçlar** (meşe/çınar ve Anadolu çam/selvisi, kabuk dokulu gövdeler ve benekli zemin gölgeleri — eski çokgen kürelerin yerini aldı).
- [x] Işıklı Türk esnaf tabelaları (`ECZANE`, `FIRIN & PASTA`, `KAFE & ÇAY`, `MARKET`, `BÜFE`, `OTOPARK`, `BERBER`, `KİTAPÇI`) ve mavi Ankara bulvar yönlendirme kemerleri.
- [x] Çalışan **trafik ışıkları**, kavisli LED sokak lambaları + gece ışık havuzları, EGO otobüs durakları, park bankları, çöp kutuları, benzin istasyonları, yeşil ışıklı **Ankara Sanayi (Pay'n'Spray)** garajları ve **EDS Hız Radarları**.
- [x] 11 detaylı Ankara simge yapısı: **Anıtkabir**, **Atakule**, **Kocatepe Camii**, **Ankara Kalesi**, **TBMM**, **Ankara Garı**, **Hacı Bayram Camii & Augustus Tapınağı**, **Güvenpark & Güvenlik Anıtı**, **Kızılay Meydanı**, **Ulus Zafer Anıtı**, **Gençlik Parkı Dönme Dolabı**, **Etimesgut Havalimanı & Helipad**.
- [x] Mesafe bazlı gölge ve sokak detayı LOD optimizasyonu (`updateTileLOD`).

### D. Karakter, Animasyon & Çift Kamera (`src/modules/character_camera.js`)
- [x] Anatomik daralan (`LatheGeometry`) gövdeli, kumaş/kot dokulu organik insan modelleri, ayak altı temas gölgeleri, karakter rol aksesuarları, polis üniforması, yağmurda şemsiye ve gelişmiş PBR **Zaman Robotu**.
- [x] Akıcı animasyon sistemi (nefes alma, yürüme/koşma/sprint, dönüşe eğilme, zıplama, düşme/kalkma, yumruk/tekme) ve dayanıklılık (stamina) barı.
- [x] **`V` tuşuyla** yumuşak geçişli kamera sistemi: duvar çarpışmasını önleyen & fare tekerleğiyle yakınlaşan **3. Şahıs**, göz hizasında **1. Şahıs**, ayrıca araçlar için **Takip / Yakın Takip / Kaput / 1. Şahıs Kokpit** (dönen 3D direksiyon, dijital gösterge ve yağmur silecekleri) + Nitro FOV artışı ve drift kamera gecikmesi.

### E. Araçlar, Fizik, Trafik & GTA Aktiviteleri (`src/modules/vehicles_traffic.js`)
- [x] 12 araç sınıfı (`sedan`, `hatchback`, `suv`, `sport`, `van`, `taxi`, `dolmus`, `bus`, `police`, `train`, `plane`, `heli`).
- [x] 9 kara aracı sınıfının tamamında eğimli/yontulmuş 3D gövdeler (`ExtrudeGeometry`), tekerlek yuvası kesimleri, çok kollu dönen/direksiyonlu tekerlekler, `06 ANK` plakaları, fren lambaları ve araç altı temas gölgeleri.
- [x] **`Shift` Nitro/Turbo Boost** (parlayan egzoz alevleri + +%45 ivme), el freninde **kalıcı asfalt drift lastik izleri** (220 parça halka tamponu) ve duman efektleri.
- [x] Yakıt/hasar sistemi, benzin istasyonunda otomatik dolum/tamir ve **Ankara Sanayi / Pay'n'Spray** (tamir + yeniden boyama + polis yıldızı sıfırlama).
- [x] Takside **`B` tuşuyla sınırsız yolcu alma** mini oyunu (`80–260 ₺` ödül).
- [x] Uçak/helikopterlerin OSM bina çokgenleriyle (`c.t === 2`) çarpışma hatası giderildi (`airHitFixed`).
- [x] Kırmızı trafik ışığında duran trafik ve **2+ yıldızda devreye giren çakarlı Polis Takip Araçları**.

### F. Ses, Hava Durumu, Görevler, Kayıt & AAA Arayüz (`audio_weather_missions.js`, `ui_hud_map.js`, `template.html`)
- [x] 3D konumsal Web Audio motoru: araç sınıfına göre RPM motor sesi, turbo/nitro sesi, lastik kayması, yüzey bazlı ayak sesleri, kapı/çarpışma/boya/radar/görev/ölüm müzik efektleri, şehir ambiyansı, gök gürültüsü, 3D polis sireni ve 5 radyo kanalı.
- [x] 5 hava durumu (**Açık, Bulutlu, Yağmurlu, Sisli, Karlı**) + GPU kar parçacıkları ve gece-gündüz döngüsü.
- [x] 8 yeni Ankara serbest yan görevi (Hacı Bayram, Söğütözü, Atatürk Bulvarı, TBMM, Etimesgut, Tunalı, Bahçelievler, Emniyetten Kaçış) ve EDS Hız Radarı ödül/aranma sistemi.
- [x] `SaveManager` (`localStorage`): karakter, konum, para, tamamlanan görevler, keşfedilen bölgeler, araç, saat, hava durumu, ayarlar ve özel tuş atamaları kalıcı olarak kaydedilir ve sayfa yenilendikten sonra eksiksiz geri yüklenir.
- [x] Modern karanlık AAA sekmeli ana menü (**Oyna/Devam Et, Karakter, Garaj, Görevler, Harita, Ayarlar, Kontroller**), Nitro/Yakıt/Hasar/Dayanıklılık/FPS HUD'ı ve gerçek Ankara yol ağında **A\* GPS rota hesaplamalı Büyük Harita (`M`)**.

### G. Canlı Tarayıcı Test Sonuçları (Doğrulanmış)
- **Konsol & Ağ Hataları:** `0` konsol/sayfa hatası, `0` başarısız ağ isteği.
- **Doğrulanan Akışlar:** 7/7 menü sekmesi, 9 karakter, Garajdan kırmızı `Spor Coupe` doğurma (çakışmasız), `W + Shift` Nitro egzoz alevleri, `B` Taksi yolcu modu, `Space` drift, `V` 1./3. şahıs & kokpit kamerası, `M` Büyük Harita 1:1 GPS rotası, `Anıtkabir` hızlı ışınlanma, gece/yağmur/kar/sis, 2★ polis takibi ve `Devam Et` konum/saat/hava geri yüklemesi.
- **Ölçülen FPS (Yazılım WebView GPU):** `Yüksek` grafikte `12–17 karo` yüklüyken `20–22 FPS` (yerleşimde `60 FPS`). Donanım GPU'lu Chrome/Edge'de çok daha yüksek FPS beklenir.

---

## 3. Yapılacaklar ve İleri Seviye Yol Haritası (TODO)

Formattan sonra projeyi bir üst aşamaya (gerçek AAA / GTA V deneyimine daha da yaklaştırmak için) şu öncelik sırasıyla devam edilebilir:

### Öncelik 1 — Eksik Ankara Bölgelerinin Gerçek OSM Harita Verisi ✅ TAMAMLANDI (v3.0)
- [x] **Kuzey Ankara:** Keçiören kuzeyi, Pursaklar, Bağlum indirildi ve birleştirildi.
- [x] **Güney Ankara:** Çayyolu güneyi, Ümitköy, İncek, **Gölbaşı, Mogan ve Eymir Gölleri** indirildi ve birleştirildi.
- [x] **Batı Ankara:** **Sincan, Eryaman, Etimesgut batısı, Temelli** indirildi ve birleştirildi.
- [x] **Esenboğa Havalimanı:** Gerçek pistler, terminal, kontrol kulesi ve çevre yolu bağlantısı eklendi.
- [x] `tools/fetch_and_merge_osm.ps1` ile **+1.540 yeni karo** mevcut 326 karoya dokunulmadan birleştirildi (toplam **1.866 karo**).

### Öncelik 2 — Gerçekçilik & 3D Varlık Zenginleştirmesi ✅ TAMAMLANDI (v3.0)
- [x] **GLTF / GLB 2.0 Model Yükleyici (`WorldTech.GLTFManager`):** Bağımlılıksız ikili `.glb` ve `.gltf` yükleyici + `window.__ankara.loadGLTF` API'si (prosedürel modeller fallback olarak korunur).
- [x] **Kızılay Metro Giriş Önceliği İyileştirmesi:** Kızılay metro girişi yakınında yakındaki araca binme (`E`, 6.8 m öncelikli yarıçap) her zaman metrodan önce devreye girer.
- [x] **Gerçekçi Araç İçi & Hasar Deformasyonu:** Çarpışmalarda sol/sağ far kırılması + kıvılcım + gece huzme kaybı, kaput eğilmesi/kalkması, motor dumanı/kıvılcımı, lastik patlaması (yalpalama + direksiyon çekmesi), Sanayi/Benzinlikte tam onarım ve **Kokpit görünümünde canlı `WebGLRenderTarget` iç dikiz aynası**.
- [x] **Gerçekçi Ankara Tepeleri / Yükseklik Haritası (DEM):** `window.groundHeight(x, z)` ve `groundNormal(x, z)` ile Çankaya/Atakule, Dikmen, Ankara Kalesi, Keçiören, Anıttepe ve Mamak yükseltileri + düz havalimanı/göl/Kızılay maskeleri; yollar, binalar, ağaçlar, araç eğimleri, yayalar, simge yapılar ve Ayarlar aç/kapa anahtarı tamamen bağlandı.

### Öncelik 3 — Performans & 60 FPS Optimizasyonu ✅ TAMAMLANDI (v3.0)
- [x] **Web Worker Karo Derleyici (`WorldTech.TileWorkerPool`):** Çokgen üçgenleme, bina filtreleme ve park ağaç/bank dağılımı 2 arka plan Worker iş parçacığına taşındı.
- [x] **Adaptif Çözünürlük (`WorldTech.PerformanceManager` / DRS):** Hedef FPS altında piksel oranını yumuşak ölçekler, HUD `#perf` üzerinde canlı `DRS %` gösterir ve Ayarlar'dan açılıp kapatılabilir.
- [x] **Uzak Bina Silüeti (`WorldTech.HorizonSkyline`):** 1.866 karoluk tüm Ankara ufku için tek draw-call `InstancedMesh` (2.835 düşük detaylı silüet bloğu).

### Öncelik 4 — Oynanış, Polis & Görev Derinliği ✅ TAMAMLANDI (v3.0)
- [x] **Gelişmiş Polis AI & Barikatlar (`WorldV3.AdvancedPolice`):** 3★+ polis yol barikatları (çakarlı polis araçları + bariyer + koniler), 4★–5★ **projektörlü Ankara Emniyet Polis Helikopteri** ve etrafın sarıldığında devreye giren **`YAKALANDIN (BUSTED)`** tutuklanma + Ankara Emniyet Müdürlüğü'ne nakil mekaniği.
- [x] **Yeni Etkileşimli Mekânlar & Garaj Modifiye (`WorldV3.InteractiveSpots`, `GarageEconomy`):** 7 Ankara Kafe/Büfe & Butik noktası (can yenileme + 6 Ankara kıyafet/stil seçeneği), garajda araç satın alma/serbest mod kilidi ve kalıcı **Motor, Fren, Nitro, Zırh** yükseltmeleri (Lv 1–3).
- [x] **Dinamik Sokak Etkinlikleri (`WorldV3.StreetEvents`):** 3 Ankara Sokak Yarışı (Atatürk Bulvarı Sprint, Eskişehir Yolu Drag, Ulus & Kale Tırmanışı — 3D kontrol noktaları + AI rakip araç) ve rastgele arızalı araç yardım etkinlikleri.
- [x] **Otomatik Test Paketi (`tools/run_autotest.ps1`):** Tek komutla 20/20 kalite ve özellik kontrolünü Chrome/Edge headless CDP üzerinden doğrulayan betik (`0` konsol/sayfa hatası).

### Öncelik 5 — v4.0.0 AAA GTA V Cilası, Gerçek Fizik & Yaşayan Ankara ✅ TAMAMLANDI (30 Aralık 2026)
- [x] **Sıfır Batma & Yüzey/Derinlik Mimarisi:** Yol/kaldırım/kavşak render sırası negatif katmanlara (`-25..-4`) çekildi, `depthWrite: true` ve mikro `polygonOffset` uygulandı, uzun yollar `14 m` aralıkla DEM tepelerine oturtuldu ve `window.surfaceHeight(x, z)` ile asfalt/kaldırım/köprü tabliyesi hizalandı.
- [x] **Gerçekçi GTA V Araç, Çarpışma & Yaya Fiziği:** 4 tekerlekli yer teması, gerçek yerçekimi/rampa zıplaması, yay-amortisör süspansiyon, ıslak/karlı/kuru lastik tutuşu, yokuş yerçekimi, duvar sıyırma kayması, kütleli araç çarpışması & PIT manevrası, katı ağaç gövdesi çarpışması (kaput/far/lastik hasarı + yaprak dökümü), yüksek hızda kırılıp devrilen direk/baba fiziği ve 3B balistik yaya savrulma fiziği.
- [x] **Fotogerçekçi Karakterler, Yollar & Binalar:** 16 arketipli PBR yüz dokuları, saç teli/kumaş/deri/triko bump haritaları, katmanlı Ankara kıyafetleri (açık ceket, kapüşonlu, trençkot, başörtüsü/eşarp, bere, aksesuarlar), `512×1024` çatlaklı asfalt + `512×512` derin pahlı kilit parke taşı + kavşak plakaları/yön okları/sarı görme engelli şeridi/rögar/ızgara/kedi gözü, 64.745+ binada GLSL 3B iç mekân parallax & cam Fresnel yansıması, otomotiv clearcoat boya + çalışan sinyaller & dörtlü flaşör (`Z`).
- [x] **GTA V Arayüzü, Ağır Çekim & Fotoğraf Modu:** Canlı 3B dönen Ankara silüetli cam başlangıç ekranı, GTA V Sky-Swoop gökyüzü inişi, alt-sol dikdörtgen taktiksel radar + 3'lü barlar, sağ-üst yıldız/para pop-up'ları, sağ-alt SVG RPM kadranı, `Q` ağır çekim Radyo & Mekanik çarkı, 5. mod Hollywood Sinematik kamera (`V`), `P` Fotoğraf Modu (4 filtre + PNG indir), 3'lü dövüş kombosu & kaçış taklası.
- [x] **Yaşayan Ankara Yaban Hayatı & Ses Dünyası:** Kızılay/Güvenpark/Ulus'ta gezen 16 sokak kedisi/köpeği, yaklaşınca uçuşan 28 yer güvercini, 24 gökyüzü kuşu, rüzgârda sallanan ağaç yaprakları ve 72 rüzgâr parçacığı; yükseklik/hava/hız duyarlı çok katmanlı dinamik rüzgâr, kedi/köpek/güvercin/kuş/kalabalık/araç uğultusu/trafik kornası/ağaç-direk çarpma ve 155 polis telsizi sesleri.

---

## 4. Formattan Sonra Geliştirmeye Devam Etme İpucu

Yeni sistemde bu projeye devam etmek istediğinde:
1. `ankara gta` klasörünü bilgisayarına kopyala ve çalışma alanı olarak `realistic-open-world/ankara-game` klasörünü aç.
2. Bu `PROJE_DURUMU_VE_YOL_HARITASI.md` dosyasını inceleterek yukarıdaki **Yapılacaklar** listesinden istediğin maddeyle doğrudan devam edebilirsin.
