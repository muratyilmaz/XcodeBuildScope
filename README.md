# XcodeBuildScope

Buildscope, Xcode’un oluşturduğu `.xcactivitylog` dosyalarını yerel olarak analiz eden bir macOS uygulamasıdır. En uzun süren derleme görevlerini bulabilir, benzer derlemeleri karşılaştırabilir ve bir target değiştiğinde hangi projelerin etkilenebileceğini inceleyebilirsin. Xcode projesine betik eklemek veya derleyici ayarlarını değiştirmek gerekmez.

## Hızlı başlangıç

Elinde **Buildscope.app** varsa Finder’dan açıp [ilk analiz](#ilk-analiz) adımına geçebilirsin. Kaynaktan çalıştırmak için macOS 13 veya üzeri, Xcode Command Line Tools, güncel Rust stable, Node.js 22.12+ ve npm önerilir.

Depo kökünde çalıştır.

```sh
npm ci
npm run setup
npm run tauri -- dev
```

[Kurulum betiği](setup.sh) XCLogParser 0.2.50 arşivini indirir, SHA-256 değerini doğrular ve yardımcı programı Mac’in işlemci mimarisine uygun adla kurar. İlk kurulumda internet bağlantısı gerekir. `npm run dev` yalnızca Vite sunucusunu başlatır. Log okuma ve diğer macOS işlevleri için Tauri penceresini kullan.

## İlk analiz

1. Xcode’da bir derlemeyi tamamla. Buildscope ilk açılışta en yeni kaydın bulunduğu projeyi seçer. Sol üstten projeyi ve üst çubuktan inceleyeceğin derlemeyi kontrol et.
2. Özel DerivedData kullanıyorsan **Log klasörü seç** ile doğrudan `.xcactivitylog` dosyalarının bulunduğu `Logs/Build` klasörünü aç. Varsayılan konum `~/Library/Developer/Xcode/DerivedData/<proje>/Logs/Build/` altındadır.
3. **Logları tara** ile kayıtları elle yenile. Otomatik takip açıkken uygulama seçili klasördeki yeni kayıtları işler. Değişmeyen bir kayıt tekrar tarandığında geçmişte çoğalmaz.
4. **Genel bakış** ekranında en uzun görevleri ve önceki benzer derlemeye göre en çok yavaşlayanları incele. **Geçmiş** üzerinden eski bir derlemeyi açabilirsin.

Pencereyi kapattığında uygulama menü çubuğunda çalışmayı sürdürür. Buradan takibi durdurabilir veya **Çık** ile uygulamayı kapatabilirsin. Oturum açılışında başlatma ve bildirimler **Ayarlar** ekranından yönetilir.

## Sonuçları yorumlama

| Soru | Nereden bakılır? | Nasıl yorumlanır? |
| --- | --- | --- |
| Hangi Swift dosyası en uzun sürdü? | **Swift dosyaları → Tekil dosyalar** | Geçen süreye göre sırala. Satırı açarak kullanıcı ve sistem CPU sürelerini, tepe belleği ve önceki ölçümü incele. |
| Dosyam neden listede yok? | **Swift dosyaları → Grup derlemeleri** | Dosya adını ara. Xcode bir grup için tek süre verdiyse bu süre gruba aittir. |
| Hangi aşamalar paralel çalıştı? | **Zaman çizelgesi** | Mavi şerit ilk ve son görev arasındaki süreyi, yeşil şeritler Swift ve C ailesi derleme aralıklarını gösterir. Ayrıntılar için satırı aç. |
| Script veya link işlemi ne kadar sürdü? | **Derleme görevleri** | Görev türünü filtrele ve geçen süreye göre sırala. |
| Hangi sorunlar kaydedildi? | **Uyarılar ve hatalar** | Mesaj içinde ara. Sayılar benzersiz tanı mesajlarını gösterir. |

CPU süresi, kullanıcı ve sistem sürelerinin toplamıdır. Geçen süreyle arasındaki fark tek başına yavaşlığın nedenini açıklamaz. Paralel görevlerin süreleri çakışabildiği için toplam derleme süresi görevlerin toplamından farklı olabilir.

### Karşılaştırma

Aynı proje, scheme, işlem, yapılandırma, SDK, Xcode sürümü ve derleme sınıfına sahip başarılı kayıtlar karşılaştırılır. Eksik alanlar her iki kayıtta da boş olabilir. Görev farkı yalnızca bire bir eşleşmelerde gösterilir. Medyan ve P90 değerlerini kayıt sayısıyla birlikte değerlendir.

Derleme sınıfı logdaki derleme ve link görevlerinden tahmin edilir. **Tam aday** yalnızca yeni görevler, **Incremental** yeni ve önbellekten gelen görevler, **No-op** yalnızca önbellekten gelen görevler görüldüğünde kullanılır. Uygun görev bulunmadığında sınıf **Belirsiz** olur. Tam aday etiketi, Clean Build Folder işlemi yapıldığını kanıtlamaz.

### Bağımlılık grafiği ve etki analizi

**Projeler** görünümü genel yapıyı, **Target** görünümü tek tek bağlantıları gösterir. Arama ile bir düğümü ortala. Boş alandan sürükleyebilir, iki parmakla kaydırabilir, **⌘ + kaydırma** veya **+ / −** ile ölçeği değiştirebilirsin. **Grafiği sığdır** bütün ağı gösterir. **Geniş görünüm** modundan **Esc** ile çıkabilirsin.

- **A → B** bağlantısı A’nın B’ye bağımlı olduğu anlamına gelir. B’yi seçtiğinde etki paneli A’yı doğrudan etkilenenler arasında gösterir. Dolaylı etkiler için en kısa target zincirini açabilirsin.
- **Döngüler** bölümünden bir grup seçerek bağlantıları incele. Örneğin bir projedeki iki farklı target üzerinden karşılıklı proje bağımlılıkları oluşabilir. Target düzeyinde döngü olup olmadığını ayrıca kontrol et.
- Grafik seçili logda Xcode’un bildirdiği kapsamı gösterir. Başka bir scheme’e ait target’lar eksik olabilir. Etki analizi olası etkilenmeyi gösterir. Gerçek yeniden derleme sayısı değişebilir.

## Raporlar ve yerel veriler

**HTML** seçili derlemenin bağımsız raporunu kaydeder. Yazıcı düğmesi açık görünümü macOS yazdırma penceresine gönderir. Buradan PDF kaydedebilirsin.

Geçmiş `~/Library/Application Support/local.buildscope.desktop/history.sqlite` dosyasındadır. XCLogParser’ın ham JSON çıktısı geçici klasörde işlenir. Raporlarda dosya adları, proje yolları ve tanı mesajları bulunabilir. Dışarıya göndermeden önce içeriği gözden geçir.

## Geliştirme ve paketleme

| Komut | İşlev |
| --- | --- |
| `npm test` | TypeScript analiz ve rapor testlerini çalıştırır. |
| `npm run build` | Tipleri denetler ve arayüzü `dist/` altına derler. |
| `cargo test --locked --manifest-path src-tauri/Cargo.toml` | Rust ayrıştırıcı ve SQLite testlerini çalıştırır. |
| `npm run bundle` | macOS uygulamasını paketler, yerel olarak imzalar ve imzayı doğrular. |

Paketleme sonrası uygulamayı açmak için aşağıdaki komutu kullan.

```sh
open src-tauri/target/release/bundle/macos/Buildscope.app
```

Bu paket yerel kullanım için ad hoc imzalanır. Apple Developer ID ile imzalama ve noter onayı ayrı dağıtım adımlarıdır.

Depoyu taşımadan önce uygulamadan çık. Kurulum ve derleme çıktılarını yeniden oluşturabilirsin. Mevcut uygulamayı korumak istiyorsan `src-tauri/target/` klasörünü temizlemeden önce `Buildscope.app` paketini kopyala. Aynı Mac’teki geçmiş depo klasöründen bağımsızdır.

Kodun yapısı, ölçüm kuralları ve gerçek arşivle regresyon testi için [AGENTS.md](AGENTS.md) dosyasına bak.
