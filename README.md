# OdakKalkanı — Akıllı Ders Odaklanma Takipçisi

OdakKalkanı; bilgisayar kameranızdan, **USB kablo ile bağlı telefonunuzdan** veya yerel ağdaki telefon kameranızdan sizi gerçek zamanlı izleyen, aynı zamanda bilgisayar ekranınızı da denetleyerek dersten koptuğunuzda sesli siren ve tüm ekranı kaplayan kırmızı uyarı veren yerel yapay zeka masaüstü uygulamasıdır.

## Öne Çıkan Özellikler

- **Tek Tıkla Başlatma (`OdakKalkanı.exe`) & Otomatik Hazırlık:**
  - Açılış ekranı yerel kamera sunucusunu, Ollama servisini ve GPU vizyon modelini (`qwen2.5vl:3b`) otomatik başlatır (yeni bir PC'de eksikse otomatik indirir) ve ardından uygulamayı açar.
- **Elinde Ders Dışı Herhangi Bir Nesne Yakalama:**
  - MediaPipe + yerel Ollama Vision AI (`640px` yüksek netlik + el algılama hızlandırması) ile yalnızca telefon değil; **slime, anahtarlık, oyuncak, kumanda, stres topu veya ders dışı herhangi bir nesneyi** elinize aldığınızda alarm verir. Kalem, kitap, defter, silgi, klavye/fare serbesttir.
- **Kitap / Ekran Moduna Göre Sıkı Bakış Takibi:**
  - *Defter / Kitap Modu:* Başınızı kitaptan kaldırıp başka yöne veya yukarı baktığınızda uyarır.
  - *Bilgisayar / Ekran Modu:* Ekrandan uzaklaştığınızda veya aşağı/yana baktığınızda uyarır.
  - *Hibrit Mod:* Hem ekran hem defter açısına izin verir, ikisinden de koptuğunuzda uyarır.
- **Monitör Denetimi (Hibrit ve Ekran Modu):**
  - Aktif pencereyi ve ekran görüntüsünü yerel AI ile denetler. Oyunları (`Valorant`, `CS2`, `LoL` vb.), sosyal medyayı (`Instagram`, `TikTok`, `Twitch` vb.) ve ders dışı eğlence videolarını yakalayıp alarm verir; YouTube ders anlatımları, PDF, notlar ve IDE'lere izin verir. İsteğe bağlı izinli kelime listesi eklenebilir.
- **1080p · 60 FPS · %100 JPEG & USB Kablo Telefon Kamerası:**
  - Android telefonunuzu USB kablosuyla (`ADB` dahilidir) SSL uyarısı olmadan 1080p 60 FPS %100 JPEG kalitesinde kamera olarak kullanabilirsiniz.

## Kurulum ve Geliştirici Komutları

```bash
npm install
npm run download-models
npm run download-adb
npm start
```

Windows için kurulum dosyası (`OdakKalkani-Setup-1.0.0.exe`) ve taşınabilir `.exe` üretmek için:

```bash
npm run build:win
```

Çıktılar `dist/` klasöründe oluşturulur (`dist/OdakKalkani-Setup-1.0.0.exe` ve `dist/win-unpacked/OdakKalkanı.exe`).

## Testler

```bash
npm test
```
