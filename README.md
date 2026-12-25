<p align="center">
  <img src="src-tauri/icons/icon.png" width="112" height="112" alt="Buildscope uygulama ikonu">
</p>

<h1 align="center">Buildscope</h1>

<p align="center">
  <strong>macOS için Xcode derleme analizi</strong><br>
  En yavaş Swift dosyalarını bul, derlemeleri karşılaştır ve bir değişikliğin hangi target’ları etkileyebileceğini gör.
</p>

<p align="center">
  <a href="#kurulum">Kurulum</a> ·
  <a href="#derleme-analizi">Derleme analizi</a> ·
  <a href="#etki-analizi">Etki analizi</a> ·
  <a href="#raporlar">Raporlar</a> ·
  <a href="#geliştirme">Geliştirme</a>
</p>

![Buildscope genel bakışı, Atlas projesinin 12 derlemesini, en uzun görevleri ve önceki derlemeye göre süre farklarını gösteriyor.](docs/images/overview.png)

<p align="center"><sub>Atlas, bu rehberdeki ekran görüntüleri için oluşturulmuş örnek bir projedir. Tüm ölçümler temsilidir.</sub></p>

Buildscope, Xcode’un oluşturduğu `.xcactivitylog` dosyalarını Mac’inde işler. Projene betik eklemeden veya derleyici ayarlarını değiştirmeden mevcut derlemelerini inceleyebilirsin.

## Kurulum

**Buildscope.app hazırsa** Finder’dan açıp [ilk derlemeni incelemeye](#derleme-analizi) başlayabilirsin. Uygulama macOS 13 ve üzerini destekler.

**Kaynaktan çalıştırmak için** Xcode Command Line Tools, güncel Rust stable, Node.js 22.12+ ve npm önerilir. XcodeBuildScope deposunun kökünde şu komutları çalıştır.

```sh
npm ci
npm run setup
npm run tauri -- dev
```

[Kurulum betiği](setup.sh) XCLogParser 0.2.50 arşivini indirir, SHA-256 değerini doğrular ve Mac’inin işlemci mimarisine uygun adla kurar. İlk kurulum için internet bağlantısı gerekir. `npm run dev` yalnızca Vite sunucusunu başlatır. Log okumak için Tauri penceresini kullan.

## Derleme analizi

1. Xcode’da bir derlemeyi tamamla. Buildscope ilk açılışta en yeni kaydın bulunduğu projeyi seçer. Sol üstten projeyi, üst çubuktan derlemeyi değiştirebilirsin.
2. **Genel bakış** ekranında **En uzun görevler** ve **En fazla yavaşlayanlar** listelerini karşılaştır. İlki seçilen derlemedeki süreleri, ikincisi önceki benzer derlemeye göre artışları gösterir.
3. **Swift dosyaları** ekranında dosya adını ara. Satırı açarak geçen süreyi, CPU süresini, tepe belleği ve önceki ölçümü incele.

Örneğin yukarıdaki Atlas derlemesinde en uzun görev, **42 dosyalık bir grubun** derlenmesi. Bu işlem **18,42 saniye** sürmüş. Tek başına en uzun süren dosya ise `PlaceDetailsView.swift`. Bu görev **7,84 saniye** sürmüş ve önceki ölçüme göre **2,65 saniye** yavaşlamış. Tek bir dosyayı incelemek istiyorsan buradan başlayabilirsin.

| İncelemek istediğin konu | Uygulamada izlenecek yol |
| --- | --- |
| Tekil listede görünmeyen bir dosya | **Swift dosyaları → Grup derlemeleri** içinde dosyayı ara. Xcode’un bildirdiği ortak süre grubun tamamına aittir. |
| Paralel çalışan görevler | **Zaman çizelgesi** satırını aç. Mavi şerit ilk ve son görev arasını, yeşil şeritler Swift ve C ailesi derleme aralıklarını gösterir. |
| Script ve link süreleri | **Derleme görevleri** bölümünde türü filtrele ve geçen süreye göre sırala. |
| Tekrarlanan uyarılar | **Uyarılar ve hatalar** bölümünde mesajı ara. Sayaç benzersiz tanı mesajlarını gösterir. |

<details>
<summary><strong>Log klasörü ve otomatik takip</strong></summary>

Varsayılan kayıt konumu `~/Library/Developer/Xcode/DerivedData/<proje>/Logs/Build/` klasörüdür. Özel DerivedData kullanıyorsan **Log klasörü seç** ile doğrudan `.xcactivitylog` dosyalarını içeren klasörü aç.

**Logları tara** kayıtları elle yeniler. Otomatik takip açıkken Buildscope seçili klasörü izler. Aynı kayıt değişmeden tekrar tarandığında geçmişte çoğalmaz.

Pencereyi kapattığında uygulama menü çubuğunda çalışmayı sürdürür. Buradan takibi durdurabilir veya **Çık** ile uygulamayı kapatabilirsin. Oturum açılışında başlatma ve bildirimler **Ayarlar** ekranından yönetilir.

</details>

<details>
<summary><strong>Karşılaştırma ve ölçüm kuralları</strong></summary>

**Geçmiş** ekranından eski bir derlemeyi açabilirsin. Karşılaştırmaya aynı proje, scheme, işlem, yapılandırma, SDK, Xcode sürümü ve derleme sınıfına sahip başarılı kayıtlar girer. Eksik alanlar her iki kayıtta da boş olabilir. Görev farkı yalnızca bire bir eşleşmelerde gösterilir. Medyan ve P90 değerlerini kayıt sayısıyla birlikte değerlendir.

CPU süresi kullanıcı ve sistem sürelerinin toplamıdır. Geçen süreyle arasındaki fark tek başına yavaşlığın nedenini açıklamaz. Paralel görevler çakışabileceği için görev sürelerini toplamak toplam derleme süresini vermez.

Buildscope, derleme sınıfını logdaki derleme ve link görevlerinden tahmin eder.

| Sınıf | Logda görülen görevler |
| --- | --- |
| Tam aday | Yalnızca yeni görevler |
| Incremental | Yeni ve önbellekten gelen görevler |
| No-op | Yalnızca önbellekten gelen görevler |
| Belirsiz | Sınıflandırmaya uygun görev yok |

**Tam aday** etiketi, Xcode’da Clean Build Folder işlemi yapıldığını kanıtlamaz.

</details>

## Etki analizi

**Bağımlılık grafiği** ekranında bir proje veya target seç. Oklar bağımlılığın yönünü gösterir. `A → B` bağlantısında A, B’ye bağımlıdır. B’yi seçtiğinde etki panelinde A’yı görürsün.

![Network seçildiğinde altı doğrudan bağımlı proje ve Atlas’a uzanan dolaylı bağlantı gösteriliyor.](docs/images/dependencies.png)

Örnekte **Network** değiştiğinde altı proje doğrudan, **Atlas** ise dolaylı olarak etkilenebilir. Sağ panelde Atlas satırını açtığında en kısa bağlantı yolunu görebilirsin.

`Atlas/Atlas → Favorites/FavoritesUI → Network/Client`

- **Gezinme** için düğüm adını ara, boş alandan sürükle veya iki parmakla kaydır. <kbd>⌘</kbd> ile kaydırarak ya da <kbd>+</kbd> ve <kbd>−</kbd> düğmeleriyle yakınlaştırıp uzaklaştırabilirsin. **Grafiği sığdır** tüm ağı gösterir. Geniş görünümden <kbd>Esc</kbd> ile çıkabilirsin.
- **Döngüler** bölümünden bir grup seçerek bağlantıları incele. Aynı projenin farklı target’ları üzerinden karşılıklı proje bağımlılıkları oluşabilir. Derleme düzeyinde bir döngü olup olmadığını **Target** görünümünde kontrol et.

Grafik, Xcode’un seçilen logda bildirdiği bağımlılıkları kapsar. Başka bir scheme’e ait target’lar eksik olabilir. Etki analizi olası etkilenmeyi gösterir. Gerçekte hangi görevlerin yeniden çalıştığını sonraki derleme kaydından kontrol edebilirsin.

## Raporlar

**HTML** düğmesi seçili derlemenin bağımsız raporunu kaydeder. PDF için yazıcı düğmesinden macOS yazdırma penceresini açıp **PDF olarak kaydet** seçeneğini kullan.

Buildscope geçmişi yerel SQLite veritabanında tutar. XCLogParser’ın ham JSON çıktısı geçici klasörde işlenir. Dışa aktarılan raporlarda dosya adları, proje yolları ve tanı mesajları bulunabilir. Paylaşmadan önce içeriği gözden geçir.

```text
~/Library/Application Support/local.buildscope.desktop/history.sqlite
```

## Geliştirme

Buildscope, Tauri 2 ve Rust üzerinde çalışır. Arayüz React ve TypeScript ile geliştirilmiştir. Derleme eğilimlerini ECharts çizer, bağımlılık grafiğindeki düğümleri Dagre yerleştirir.

| Komut | İşlev |
| --- | --- |
| `npm test` | Analiz ve rapor testlerini çalıştırır. |
| `npm run build` | TypeScript tiplerini denetler ve arayüzü `dist/` altına derler. |
| `cargo test --locked --manifest-path src-tauri/Cargo.toml` | Rust ayrıştırıcı ve SQLite testlerini çalıştırır. |
| `npm run bundle` | macOS uygulamasını paketler, yerel olarak imzalar ve imzayı doğrular. |

Paketleme sonrasında uygulamayı depo kökünden açabilirsin.

```sh
open src-tauri/target/release/bundle/macos/Buildscope.app
```

Paket yerel kullanım için ad hoc imzalanır. Apple Developer ID ile imzalama ve noter onayı ayrı dağıtım adımlarıdır.

Depoyu taşımadan önce uygulamadan çık. Mevcut paketi korumak istiyorsan `src-tauri/target/` klasörünü temizlemeden önce `Buildscope.app` dosyasını kopyala. Aynı Mac’teki geçmiş depo klasöründen bağımsızdır.

[Kod haritası ve test rehberi](AGENTS.md) · [XCLogParser lisansı](src-tauri/XCLogParser-LICENSE)
