# OdakKalkanı — Akıllı Ders Odaklanma Takipçisi

OdakKalkanı; bilgisayar kameranızdan, **USB kablo ile bağlı telefonunuzdan** veya yerel ağdaki telefon kameranızdan sizi gerçek zamanlı izleyen, aynı zamanda bilgisayar ekranınızı da denetleyerek dersten koptuğunuzda sesli siren ve tüm ekranı kaplayan kırmızı uyarı veren yerel yapay zeka masaüstü uygulamasıdır.

---

## Öne Çıkan Özellikler (v1.4.1)

- **Tek Tıkla Başlatma (`OdakKalkanı.exe`) & Tam Otomatik Hazırlık:**
  - Açılış ekranı yerel kamera sunucusunu başlatır; bilgisayarda **Ollama kurulu değilse otomatik olarak indirip sessizce kurar** (yönetici şifresi gerektirmez), ardından Ollama servisini ve GPU vizyon modelini (`qwen2.5vl:3b`) indirip uygulamayı açar. İstenirse açılışta **"Atla"** denerek doğrudan dahili MediaPipe AI ile devam edilebilir veya daha sonra Ayarlar'dan tek tıkla **"Ollama'yı İndir ve Kur"** butonundan kurulabilir.
- **3 Katmanlı Yan Profil Yüz Takibi & Otomatik Kalibrasyon:**
  - Tam kare `FaceLandmarker`, yakınlaştırmalı baş tarama (`320x320`) ve dik yan profiller için `PoseLandmarker` kulak-göz-burun geometrisi birlikte çalışır. Kamera yandan bakıyorsa oturum başlatıldığında yan profil açısı otomatik kalibre edilir.
- **Yandan / Masa Açısındaki Kitapları Algılama:**
  - Yakınlaştırmalı masa bölgesi tarayıcısı (`bookZoomDetector`) ve `2500 ms` geçici süreklilik ile masa üstünde düz ya da yandan görünen kitap/defterleri kaçırmaz ve sahte telefon alarmlarını engeller.
- **Duruş ve Hareketsizlik Tabanlı Uyuma Sensörü:**
  - Masaya baş koyma, başın geriye ya da yana düşmesi gibi gerçek uyuma pozisyonlarını hareketsizlikle birlikte tespit eder. Gözlerin kameradan görünmediği yan açılarda veya kitap okurken yanlış alarm vermez. Süresi (`3–15 sn`) arayüzden ayarlanabilir.
- **Elinde Ders Dışı Herhangi Bir Nesne Yakalama:**
  - MediaPipe + yerel Ollama Vision AI (`640px`) ile telefonun yanı sıra **slime, anahtarlık, oyuncak, kumanda veya ders dışı herhangi bir nesneyi** elinize aldığınızda alarm verir. Kalem, kitap, defter, silgi, klavye/fare serbesttir.
- **Nazik Hatırlatıcılar (Minik Bip-Bip):**
  - Tırnak yeme ve kamburluk/duruş bozukluğu için kapatılıp açılabilen sakin "minik bip-bip" hatırlatıcısı içerir.
- **Kitap / Ekran Moduna Göre Bakış & Monitör Denetimi:**
  - *Defter / Kitap Modu:* Başınızı kitaptan kaldırıp başka yöne veya yukarı baktığınızda uyarır.
  - *Bilgisayar / Ekran* & *Hibrit Mod:* Aktif pencereyi ve ekran görüntüsünü yerel AI ile denetler. Oyunları (`Valorant`, `CS2`, `LoL` vb.), sosyal medyayı ve ders dışı eğlence videolarını yakalar; ders anlatımları, PDF, notlar ve IDE'lere izin verir.
- **Gerçek 60 FPS Yerel Android APK + USB/WebRTC Telefon Kamerası:**
  - Çoğu Android telefon (Xiaomi/Redmi dahil) Chrome tarayıcısına kamerayı 30 FPS ile kilitlerken, kurulum paketinin içine gömülü gelen **`OdakKalkani-Kamera.apk`** doğrudan Android **Camera2 High-Speed (60 FPS)** ve donanım **MediaCodec H.264** akışı kullanır; masaüstünde **WebCodecs GPU çözücü** ile gerçek 60 FPS görüntü verir. PC uygulamasındaki **60 FPS APK Kur ve Aç** butonuyla USB üzerinden tek tıkla telefona kurulup açılır; APK ayrıca GitHub Releases sayfasında da ayrı dosya olarak paylaşılır.
  - APK kurmak istemeyenler için doğrudan tarayıcı üzerinden **`iceServers: []` %100 yerel WebRTC** ve `OffscreenCanvas` JPEG akışı da hazır çalışır.
- **Fare & Monitör Yakınlığı Düzeltmesi:**
  - *Hibrit* ve *Bilgisayar / Ekran* modlarında elinizdeki fare veya monitöre dokunma durumu yanlışlıkla "ekran tuttu" diye alarm vermez; monitörün önündeki telefon ve ders dışı nesneler yakalanmaya devam eder.

---

## Başka Bilgisayara Kurulum Rehberi

OdakKalkanı'nı başka bir Windows bilgisayara kurmanın **iki yolu** vardır:

### Yol 1: En Kolay Yol — `Setup.exe` ile Kurulum (`npm` / Node.js GEREKMEZ)

Bu yöntemde **Node.js, npm, Git, ADB, Ollama veya MediaPipe modellerini tek tek elle indirip kurmanız gerekmez**; uygulama ilk açılışta eksikleri kendisi tamamlar.

1. **[GitHub Releases sayfasından](https://github.com/Deniz1357911/odak-kalkani/releases/latest)** en güncel `OdakKalkani-Setup-*.exe` *(isteğe bağlı olarak `OdakKalkani-Kamera.apk` dosyasını da — kurulum paketinin içinde zaten gömülüdür)* indirin ve kurun.
2. OdakKalkanı'nı açın:
   - Bilgisayarınızda Ollama yoksa açılış ekranı otomatik olarak `OllamaSetup.exe` dosyasını indirip sessizce kurar, ardından `qwen2.5vl:3b` vizyon modelini (~3.2 GB) indirir.
   - İstemezseniz açılışta **"Atla (Hızlı Başlat)"** butonuna basarak yalnızca dahili MediaPipe AI (telefon, nesne, duruş, bakış, tırnak yeme, uyuma sensörü ve pencere engellemesi) ile doğrudan kullanabilirsiniz; sonradan Ayarlar sekmesindeki **"Ollama'yı İndir ve Kur"** butonuyla tek tıkla kurulum yapabilirsiniz.

---

### Yol 2: GitHub Kaynak Kodundan Kurulum (`npm` ile)

Uygulamayı doğrudan kaynak koddan çalıştırmak veya kendiniz `.exe` derlemek için şu adımları izleyin:

1. **Node.js (LTS) Kurun (`npm` bununla birlikte otomatik gelir):**
   - https://nodejs.org adresinden yeşil **LTS** sürümünü indirip kurun.
   - Yeni bir PowerShell / CMD açıp kontrol edin:
     ```bash
     node -v
     npm -v
     ```
2. **Git Kurun** *(veya GitHub'da **Code → Download ZIP** ile indirin)*:
   - https://git-scm.com/download/win
3. *(İsteğe bağlı — ilk açılışta uygulama da otomatik kurar)* **Ollama Kurun:**
   - https://ollama.com/download/windows
4. **Projeyi İndirip Çalıştırın:**
   ```bash
   git clone https://github.com/Deniz1357911/odak-kalkani.git
   cd odak-kalkani
   npm install
   npm run download-models
   npm run download-adb
   npm run download-android-sdk
   npm run build:apk
   npm start
   ```

Windows kurulum dosyası (`dist/OdakKalkani-Setup-1.4.1.exe`) ve taşınabilir `.exe` (`dist/win-unpacked/OdakKalkanı.exe`) üretmek için:

```bash
npm run build:win
```

---

## Telefon Kamerası & Donanım Notları

- **USB Kablo Telefon Kamerası (60 FPS APK veya Tarayıcı):** Android telefonda *Ayarlar → Telefon Hakkında → Derleme Numarası* üzerine 7 kez dokunup Geliştirici Seçeneklerini açın, **USB Hata Ayıklama (USB Debugging)** ayarını aktif edin (Xiaomi/Redmi cihazlarda APK kurulumu için varsa *USB üzerinden yükle* iznini de açın). USB'yi bağlayıp **60 FPS APK Kur ve Aç**'a basın veya APK'yı telefona `OdakKalkani-Kamera.apk` üzerinden elle kurun.
- **Wi-Fi Telefon Kamerası:** Telefon ve PC aynı Wi-Fi ağında olmalıdır. Windows Güvenlik Duvarı bağlantıyı engellerse yönetici PowerShell üzerinden güvenlik duvarı betiğini çalıştırın:
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts/allow-firewall.ps1
  ```
- **Donanım Önerisi:** Windows 10 / 11 (64-bit), en az 8 GB RAM. Yerel Ollama görsel yapay zekasının akıcı çalışması için 4–8 GB VRAM'li harici ekran kartı (NVIDIA / AMD) önerilir; harici ekran kartı olmayan sistemlerde ayarlardan Ollama kapatılarak düşük kaynak tüketimli modda çalıştırılabilir.

---

## Testler

```bash
npm test
```
