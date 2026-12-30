# 🏙️ ANKARA GTA — Gerçek Harita 3D Açık Dünya (v4.0.0 AAA Edition)

Gerçek **OpenStreetMap Ankara** coğrafi verileri (**1.866 karo**, ~143.500+ gerçek bina, 34.600+ gerçek yol, 15.700+ park/göl/alan, Esenboğa & Etimesgut Havalimanları, Mogan & Eymir Gölleri, Başkentray ve M2 Metro hattı) üzerine inşa edilmiş, sıfır kurulumla tarayıcıda çalışan **Three.js WebGL2 / PBR** tabanlı AAA 3D açık dünya oyunu.

## 🚀 Hızlı Başlatma

### Windows (Tek Tıkla — Sıfır Kurulum)
- Proje kökündeki **`OYUNU_BASLAT.bat`** dosyasına çift tıklayın (PowerShell yerel HTTP sunucusunu açar ve oyunu tarayıcıda başlatır).

### Komut Satırı (PowerShell)
```powershell
cd realistic-open-world/ankara-game
powershell -ExecutionPolicy Bypass -File build.ps1
powershell -ExecutionPolicy Bypass -File serve.ps1 -Port 8088
```
Tarayıcıda aç: `http://localhost:8088/ankara-oyun.html`

### Node.js / pnpm
```bash
cd realistic-open-world/ankara-game
pnpm install
pnpm build
pnpm dev
```

## ✨ Öne Çıkan Özellikler (v4.0.0)

- **Tam Ankara Gerçek Haritası & 3B Tepeler (DEM):** Kızılay, Ulus, Çankaya, Dikmen, Ankara Kalesi, Keçiören, Pursaklar, Sincan, Eryaman, Çayyolu, Gölbaşı (Mogan/Eymir) ve Esenboğa Havalimanı dahil **1.866 OSM karosu** + gerçek topografik yükselti (`groundHeight` / `surfaceHeight`) ve 3B köprü tabliyeleri.
- **AAA Görsel Motor (`graphics.js` & `city.js`):**
  - 64.745+ binada **GLSL 3B İç Mekân Parallax (derin odalar)**, Fresnel cam gökyüzü yansımaları ve sıcak ışıklı zemin kat esnaf vitrinleri.
  - `512×1024` granitik asfalt, `512×512` derin pahlı Ankara *kilit parke taşı*, sarı hissedilebilir görme engelli yürüyüş yolu, kavşak plakaları, dur çizgileri, yön okları, ASKİ rögar kapakları, yağmur ızgaraları, kaldırım babaları ve gece parlayan *kedi gözü* reflektörleri.
  - Hacimsel güneş halesi, altın saat sinematik tonlaması, yağmurda damlalı ayna su birikintileri, gece ıslak asfaltı aydınlatan dinamik far/fren/nitro ve kırmızı-mavi polis çakar `PointLight`ları.
- **Gerçekçi Karakterler, Yayalar & Yaşayan Ankara Yaban Hayatı (`character_camera.js`, `city.js`):**
  - 16 arketipli prosedürel PBR yüz dokuları, saç teli dokusu, katmanlı Ankara kıyafetleri (açık ceket, kapüşonlu, trençkot, başörtüsü/eşarp, bere, aksesuarlar) ve 9 oynanabilir karaktere özel görünümler.
  - Kızılay/Güvenpark/Ulus'ta gezen **Ankara sokak kedileri ve Anadolu sokak köpekleri**, yaklaşınca kanat çırpıp uçan **yer güvercinleri**, gökyüzünde süzülen kuş sürüleri ve rüzgârda savrulan yapraklar.
- **Gerçekçi GTA V Fizik Motoru (`vehicles_traffic.js`, `game.js`):**
  - 4 tekerlekli yer teması, gerçek yerçekimi/rampa zıplaması, yay-amortisör süspansiyon (frende burun dalışı, gazda şahlanma, virajda yatma), ıslak/karlı/kuru lastik tutuşu ve yokuş yerçekimi.
  - Otomotiv clearcoat metalik boya, çalışan turuncu sinyaller ve dörtlü flaşör (`Z`), hasar deformasyonu (kaput, far kırılması, patlak lastik), egzoz patlamaları (backfire), metalik kıvılcımlar, duvar sıyırma kayması, kütleli araç çarpışması & PIT manevrası.
  - **Katı ağaç çarpışması** (artırılmış ön hasar + ağaçtan dökülen yapraklar) ve **kırılıp savrulan GTA V direk/baba fiziği**, 3B balistik yaya savrulma fiziği.
- **GTA V Arayüzü, Ağır Çekim Radyal Çark & Fotoğraf Modu (`ui_hud_map.js`, `template.html`):**
  - Alt-sol taktiksel dikdörtgen GPS radarı + entegre Can/Dayanıklılık/Nitro barları, sağ-üst aranma yıldızları ve animasyonlu `+₺/-₺` para akışı, sağ-alt SVG RPM kadranı, bölge geçiş başlıkları ve 155 Polis Telsizi anons altyazıları.
  - **`Q` Basılı Tut:** `0.22x` ağır çekim Radyo & Mekanik Aksiyon Çarkı.
  - **`P` Fotoğraf Modu:** Zamanı dondur, 360° serbest kamerayla 4 sinematik filtre (`Doğal`, `Altın Saat`, `Sinema`, `Noir`) uygula ve PNG indir.
  - **5 Modlu Kamera (`V`):** Takip, Yakın Takip, Kaput, Canlı Dikiz Aynalı Kokpit ve Hollywood **Sinematik** kamera.
- **Zengin Web Audio Ses Dünyası (`audio_weather_missions.js`):** Yükseklik/hava/hız duyarlı çok katmanlı rüzgâr, 5 radyo kanalı, motor RPM, turbo BOV, egzoz patlaması, güvercin/kedi/köpek/kuş sesleri, araç geçiş uğultusu, trafik kornaları, ağaç/direk çarpışma sesleri ve 155 polis telsizi cızırtısı.

## 🎮 Temel Kontroller

| Tuş | İşlev |
|---|---|
| `W A S D` | Hareket / Sürüş |
| `Shift` | Koşma / Araçta Nitro Boost |
| `Space` | Zıplama / Koşarken Kaçış Taklası / Araçta El Freni (Drift) |
| `E` | Araca bin-in / Metro / Kafe / Gardırop / Yol Yardımı |
| `Q` (Basılı Tut) | Ağır Çekim GTA V Radyo & Mekanik Aksiyon Çarkı |
| `V` | Kamera Değiştir (3. Şahıs / 1. Şahıs / Kaput / Kokpit / Sinematik) |
| `P` | GTA Fotoğraf Modu (Serbest Kamera, Filtreler & PNG İndir) |
| `Z` | Araçta Dörtlü Flaşör Aç/Kapa |
| `F` / `X` | Korna (Polis aracında çakar/siren) |
| `B` | Takside Sınırsız Yolcu Modu |
| `J` / `K` / Tık | 3 Vuruşlu Dövüş Kombosu |
| `M` | Büyük Ankara Haritası & A* GPS Rota |
| `T` / `Y` / `G` | Saat +3 / Hava Değiştir / Grafik Kalitesi |
| `H` / `Esc` | Kontroller Şeridi / Ana Menü |

## 📁 Klasör Yapısı

```text
ankara-gta/
├── OYUNU_BASLAT.bat                 # Tek tıkla yerel sunucu + tarayıcı başlatıcı
├── PROJE_DURUMU_VE_YOL_HARITASI.md  # Detaylı sürüm raporu ve yol haritası
├── README.md                        # Proje tanıtımı ve kullanım kılavuzu
├── original-backup/                 # Orijinal sürümün dokunulmamış yedeği
└── realistic-open-world/
    └── ankara-game/
        ├── ankara-oyun.html         # Derlenmiş, doğrudan oynanabilir tam sürüm (~2.05 MB)
        ├── build.ps1 / build.py     # Tek dosya derleme betikleri
        ├── serve.ps1                # Sıfır bağımlılıklı yerel HTTP sunucusu
        ├── src/                     # Kaynak kodlar (game.js, template.html, 8 modül)
        ├── data/tiles/              # 1.866 gerçek OpenStreetMap Ankara karosu
        ├── vendor/                  # Three.js r128 & post-processing kütüphaneleri
        └── tools/                   # OSM indirme/birleştirme ve otomatik test araçları
```

---
*Harita verisi © OpenStreetMap katkıcıları (ODbL). Tüm 3D varlıklar, PBR dokular ve Web Audio sesleri tarayıcı içinde prosedürel olarak üretilir.*
