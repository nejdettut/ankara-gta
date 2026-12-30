# Değişiklik Günlüğü — ANKARA GERÇEK HARİTA (Realistic Open World)

## v4.0.0 — AAA GTA V Deneyimi, Gerçek Fizik & Yaşayan Ankara (30 Aralık 2026)

- **Sıfır Batma & Yüzey Derinliği Düzeltmesi (`graphics.js`, `city.js`, `terrain_assets_perf.js`):** Yol/kaldırım/kavşak katmanları negatif `renderOrder` (`-25..-4`), `depthWrite: true` ve mikro `polygonOffset` değerlerine taşındı; uzun yollar `14 m` aralıkla DEM tepelerine alt-örneklendi; köprü tabliyeleri ve kaldırım/asfalt yüksekliği tek `window.surfaceHeight(x, z)` sorgusunda birleştirildi.
- **Gerçekçi GTA V Fizik Motoru (`vehicles_traffic.js`, `game.js`):** 4 tekerlekli yer teması, yerçekimi ve rampa zıplamaları, yay-amortisör süspansiyon (burun dalışı, arka çökme, virajda yatma), kuru/ıslak/karlı lastik tutuşu, yokuş yerçekimi, duvar sıyırma kayması, kütleli araç çarpışması & PIT manevrası, katı ağaç gövdesi çarpışma hasarı + yaprak dökümü, hızlı çarpmada kırılıp devrilen sokak lambası/baba fiziği ve 3B balistik yaya savrulması.
- **Fotogerçekçi Karakterler, Yollar & 3B İç Mekân Binalar (`character_camera.js`, `graphics.js`, `city.js`):** 16 arketipli PBR yüz dokuları, saç teli ve kumaş bump haritaları, katmanlı Ankara kıyafetleri (ceket, kapüşonlu, trençkot, başörtüsü, bere, aksesuarlar) ve 9 oynanabilir karaktere özel tasarım; `512×1024` granitik çatlaklı asfalt + `512×512` derin pahlı kilit parke taşı + kavşak plakaları/dur çizgisi/yön okları/sarı görme engelli şeridi/rögar/ızgara/kedi gözü; tüm binalarda GLSL 3B iç mekân parallax & cam Fresnel yansıması; otomotiv clearcoat boya + çalışan sinyaller & dörtlü flaşör (`Z`).
- **Stüdyo Başlangıç Ekranı, GTA V HUD, `Q` Radyal Çark & `P` Fotoğraf Modu (`template.html`, `ui_hud_map.js`, `game.js`):** Arkasında canlı dönen 3B Ankara silüeti gösteren cam başlangıç ekranı, GTA V Sky-Swoop gökyüzü inişi, alt-sol dikdörtgen taktiksel radar + 3'lü barlar, sağ-üst yıldız ve animasyonlu `+₺/-₺` para pop-up'ları, sağ-alt SVG RPM kadranı, `Q` ağır çekim Radyo & Mekanik çarkı, 5. mod Hollywood Sinematik kamera (`V`), `P` Fotoğraf Modu (4 filtre + PNG indir), 3'lü dövüş kombosu ve kaçış taklası.
- **Yaşayan Ankara Yaban Hayatı & Ses Dünyası (`city.js`, `audio_weather_missions.js`):** 9 sokak kedisi, 7 Anadolu sokak köpeği, yaklaşınca uçuşan 28 yer güvercini, 24 gökyüzü kuşu, rüzgârda sallanan ağaç yaprakları ve 72 rüzgâr parçacığı; yükseklik/hava/hız duyarlı dinamik rüzgâr, kedi/köpek/güvercin/kuş/kalabalık/araç uğultusu/trafik kornası/ağaç-direk çarpma ve 155 polis telsizi sesleri.

## v3.0.0 — Tam Ankara Haritası, DEM Tepeler & Polis/Ekonomi Derinliği (28 Aralık 2026)

- **1.866 Gerçek OSM Karosu:** Kuzey (Keçiören/Pursaklar), Güney (Çayyolu/Gölbaşı/Mogan/Eymir), Batı (Sincan/Eryaman/Temelli) ve Esenboğa Havalimanı mevcut 326 karoyla birleştirildi (~143.500+ bina, 34.600+ yol).
- **WorldTech (`terrain_assets_perf.js`):** Ankara DEM yükselti haritası, bağımlılıksız GLTF/GLB 2.0 yükleyici, Web Worker karo derleyici, Adaptif Çözünürlük (DRS) ve 1.866 karoluk uzak ufuk silüeti (`HorizonSkyline`).
- **WorldV3 (`world_gameplay_v3.js`):** 3★+ polis barikatları, 4★–5★ projektörlü polis helikopteri, `YAKALANDIN (BUSTED)` tutuklanma mekaniği, 7 Kafe/Butik noktası, 6 kıyafet, Garaj araç satın alma & Lv 1–3 Motor/Fren/Nitro/Zırh modifiyesi, 3 Ankara Sokak Yarışı ve arızalı araç yardım etkinlikleri.
- **Canlı Kokpit Dikiz Aynası & Araç Hasar Deformasyonu:** Kokpitte canlı `WebGLRenderTarget` dikiz aynası, kırılan farlar, eğilen kaput ve patlak lastik görselleri.

## v2.0.0 — GTA Seviyesi Görsel & Oynanış Yükseltmesi

- **Aerodinamik Yontulmuş 3D Araçlar (`vehicles_traffic.js`):** 9 kara aracı sınıfının tamamı (`sedan`, `taxi`, `sport`, `suv`, `hatchback`, `van`, `dolmus`, `bus`, `police`) eğimli kaput/cam/çamurluk ve tekerlek yuvası kesimli `ExtrudeGeometry` 3D gövdelerle, araç altı yumuşak temas gölgeleriyle, çok kollu jantlar ve parlak metalik boyayla yenilendi. Garaj renk seçimi birebir uygulanır ve araç üst üste binmeleri önlendi.
- **Nitro Boost, Kalıcı Drift İzleri, Pay'n'Spray & Taksi Görevi:** `Shift` ile Nitro/Turbo (parlayan egzoz alevleri, +45% ivme, FOV artışı ve turbo sesi), el freninde kalıcı 220 parçalık asfalt lastik izleri, yeşil ışıklı **Ankara Sanayi / Pay'n'Spray** (tamir + yeniden boyama + polis yıldızı sıfırlama) ve takside **`B` ile sınırsız yolcu alma** mini oyunu eklendi.
- **Organik Karakterler, Hacimsel Bulutlar & Bina Tabanı AO (`graphics.js`, `character_camera.js`):** Anatomik daralan `LatheGeometry` gövde, kumaş/kot dokuları ve ayak altı temas gölgeli karakterler; 4 katmanlı hareketli prosedürel FBM bulut kubbesi; bina tabanı ve kat kornişi AO gölgelendirmesi; yağmurda dünya uzayı su birikintisi yansımaları; sinematik `ÖLDÜN/YAKALANDIN` desatürasyon shader'ı eklendi.
- **Yapraklı Botanik Ağaçlar, Türk Esnaf Tabelaları & Gölge LOD (`city.js`):** Çokgen ağaçlar yerine alfa-kanallı yaprak kümeli meşe/çınar ve çam/selvi ağaçları; ışıklı `ECZANE`, `FIRIN`, `KAFE`, `MARKET`, `BÜFE`, `OTOPARK`, `BERBER`, `KİTAPÇI` tabelaları; mavi Ankara bulvar yönlendirme kemerleri; EDS Hız Radarları ve mesafe bazlı gölge/detay LOD optimizasyonu eklendi.
- **GTA Ses & HUD Cilası (`audio_weather_missions.js`, `ui_hud_map.js`, `template.html`):** Nitro barı (`⚡`), radar flaşı & hız bonusu, boya/radar/görev tamamlama/ölüm müzik efektleri ve haritada Tamir/Boya + Radar + Taksi yolcu ikonları eklendi.

## v1.0.0 — Realistic 3D Open World Yükseltmesi

### Grafik Motoru & PBR (`src/modules/graphics.js`)
- WebGL2 PBR (`MeshStandardMaterial`) dokulu materyal sistemine geçildi.
- `PMREMGenerator` ile dinamik prosedürel HDR ortam haritası (gündüz, gün batımı, kapalı, gece) eklendi.
- 54 adet prosedürel PBR doku (albedo, Sobel normal, roughness, metalness, emissive) üretildi: 2/4 şeritli asfalt, Ankara kilit parke taşı kaldırım ve granit bordür, 6 mimari bina cephesi (`modern`, `apartman`, `historic`, `commercial`, `industrial`, `mosque`), kiremit/düz çatı, park çimi, step zemini ve hareketli su.
- Yağmurda asfalt ve kaldırım pürüzlülüğünün dinamik düşmesiyle gerçekçi ıslak yol yansımaları eklendi.
- 4 kademeli grafik kalitesi (`Düşük`, `Orta`, `Yüksek`, `Ultra`) ve donanım tabanlı otomatik varsayılan kalite seçimi eklendi.
- HDR MSAA `EffectComposer` + `UnrealBloomPass` + ACES Filmic post-processing iyileştirildi.

### Gerçekçi Ankara Şehir Modeli & Simge Yapılar (`src/modules/city.js`)
- 3D yükseltilmiş kilit parke kaldırımlar (`0.175 m`) ve kavşak kesimli dikey bordürler eklendi.
- Köprü/üst geçitler (`fl & 2`) rampalı tabliye ve beton ayaklarla 3D hale getirildi.
- Ana kavşaklara yaya geçidi çizgileri ve çalışan trafik ışıkları (`isRedLightAt`) eklendi.
- Binalar tek tip kutu görünümünden çıkarılıp parapet duvarları, balkon/korniş çıkıntıları, kiremit çatılar, çatı mekanik/HVAC üniteleri ve mahalle cami kubbe/minareleriyle zenginleştirildi.
- Çok parçalı yapraklı ve çam/selvi ağaçları, kavisli LED sokak lambaları, EGO otobüs durakları, park bankları, çöp kutuları, reklam panoları ve yakıt/tamir özellikli benzin istasyonları `InstancedMesh` ile eklendi.
- 11 Ankara simge yapısı çok parçalı PBR modellerle yenilendi: **Anıtkabir**, **Atakule**, **Kocatepe Camii**, **Ankara Kalesi**, **TBMM**, **Ankara Garı**, **Hacı Bayram Camii & Augustus Tapınağı**, **Güvenpark & Güvenlik Anıtı**, **Kızılay Meydanı**, **Ulus Zafer Anıtı**, **Gençlik Parkı Dönme Dolabı** ve **Etimesgut Havalimanı / Helipad**.

### Karakter & Çift Kamera Sistemi (`src/modules/character_camera.js`)
- Çok eklemli gerçekçi insan modelleri (dirsek, diz, yüz detayları, saç stilleri, karakter rol aksesuarları, polis üniforması/şapkası, yağmurda şemsiye) ve gelişmiş PBR **Zaman Robotu** eklendi.
- Akıcı animasyon sistemi (nefes alma, yürüme, koşma, sprint, zıplama, düşme/kalkma, yumruk/tekme komboları) ve dayanıklılık (stamina) mekaniği eklendi.
- `V` tuşuyla yumuşak geçişli çift kamera sistemi eklendi: duvar/bina çarpışmasını önleyen & fare tekerleğiyle yakınlaştırılabilen **3. Şahıs**, göz hizasında baş salınımlı **1. Şahıs**, ayrıca araçlar için **Takip / Yakın Takip / Kaput / 1. Şahıs Kokpit** (dönen 3D direksiyon, dijital hız göstergesi ve yağmur silecekleri).

### Araç Fiziği, Trafik & Polis Takibi (`src/modules/vehicles_traffic.js`)
- Mevcut 7 araç türü (`sedan`, `taxi`, `dolmus`, `bus`, `plane`, `heli`, `train`) korunarak 5 yeni araç türü eklendi: `hatchback`, `suv`, `sport`, `van`, `police`.
- `06 ANK` plakalı metalik PBR gövdeler, bağımsız dönen & direksiyonla dönen 5 kollu tekerlekler, dinamik fren lambaları ve polis çakarları eklendi.
- Süspansiyon yalpa/dalma fiziği, el freni drift dumanı, hasar dumanı, yakıt tüketimi ve benzin istasyonunda otomatik yakıt/tamir eklendi.
- Uçak/helikopterlerin OSM bina çokgenleriyle (`c.t === 2`) çarpışma hatası (`airHitFixed`) giderildi.
- Trafik araçlarının kırmızı trafik ışıklarında durması ve 2+ aranma yıldızında çakarlı **Polis Devriye Araçlarının** oyuncuyu takip etmesi eklendi.

### Ses, Hava Durumu, Görevler, Kayıt & AAA Arayüz (`audio_weather_missions.js`, `ui_hud_map.js`, `template.html`)
- 3D konumsal Web Audio motoru: araç sınıfına göre RPM motor sesi, lastik kayması, yüzey bazlı ayak sesleri, kapı/çarpışma/görev efektleri, şehir ambiyansı, gök gürültüsü, 3D polis sireni ve 5 radyo kanalı (`Ankara Oyun Havası FM`, `Pop FM`, `Anadolu Rock FM`, `Gece Chill FM`).
- 5 kademeli dinamik hava durumu: `Açık`, `Bulutlu`, `Yağmurlu`, `Sisli`, `Karlı` (GPU kar parçacıkları ve fırtına şimşekleri).
- Mevcut 9 karakter ve 23 hikâye görevi eksiksiz korunarak 8 yeni Ankara serbest görevi eklendi.
- `SaveManager` (`localStorage`) ile konum, karakter, para, tamamlanan görevler, keşfedilen bölgeler, araç, saat, hava durumu, ayarlar ve özel tuş atamaları kalıcı hale getirildi.
- Modern karanlık AAA sekmeli ana menü (Oyna/Devam Et, Karakter, Garaj, Görevler, Harita, Ayarlar, Kontroller), yenilenmiş HUD ve Ankara yol ağı üzerinde A* GPS rota hesaplamalı büyük harita (`M`) eklendi.
- Tüm 31 `window.__ankara` test API anahtarı ve mevcut HTML öğe kimlikleri geriye dönük tam uyumlu korundu.
