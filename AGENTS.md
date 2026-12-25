# XcodeBuildScope için çalışma rehberi

Bu dosya depo kökündeki Tauri 2 uygulamasını kapsar. Uygulamanın görünen adı Buildscope’tur. Kullanıcıya dönük metinleri ve proje belgelerini Türkçe yaz. Mevcut kodda kullanılan İngilizce tanımlayıcıları ve Xcode terimlerini koru.

## Çalışma alanı

- Komutları `package.json` ile `src-tauri/` klasörünün bulunduğu depo kökünden çalıştır. Başlamadan önce `git status --short` ile mevcut değişiklikleri kontrol et.
- Bu uygulama analiz ettiği iOS projelerinden bağımsızdır. Log analizi için başka depoların kaynaklarını, Xcode ayarlarını, build phase’lerini veya DerivedData içeriğini değiştirme.
- Kullanıcı açıkça istemedikçe commit veya push yapma. İlgisiz değişiklikleri geri alma.
- npm ve Cargo kilit dosyalarını koru. Bağımlılık değişikliklerinde ilgili kilit dosyasını da güncelle. Üretilen `node_modules/`, `dist/`, `src-tauri/target/`, `src-tauri/gen/` ve `src-tauri/binaries/` içeriklerini sürüm kontrolüne ekleme.

## Kod haritası

| Konum | Sorumluluk |
| --- | --- |
| [src-tauri/src/main.rs](src-tauri/src/main.rs) | Tauri komutları, klasör takibi, menü çubuğu, dosya diyalogları ve yazdırma |
| [src-tauri/src/store.rs](src-tauri/src/store.rs) | DerivedData keşfi, XCLogParser çağrısı, kayıt değişikliği kontrolü ve SQLite geçmişi |
| [src-tauri/src/lib.rs](src-tauri/src/lib.rs) | XCLogParser JSON dökümünden görev, tanı, süre ve target grafiği çıkarma |
| [src/main.tsx](src/main.tsx) | React uygulaması, Tauri çağrıları ve olayları, proje ve derleme seçimi |
| [src/analysis.ts](src/analysis.ts) | Rapor tipleri, karşılaştırılabilirlik, istatistikler, döngüler ve etki analizi |
| [src/report.ts](src/report.ts) | Zaman çizelgesi, görev farkları, öneriler ve HTML çıktısı |
| [src/Views.tsx](src/Views.tsx), [src/Trend.tsx](src/Trend.tsx), [src/Graph.tsx](src/Graph.tsx) | Analiz ekranları, ECharts eğilimi ve Dagre ile yerleştirilen etkileşimli SVG grafiği |
| [src/style.css](src/style.css) | Pencere, grafik, tablo ve yazdırma stilleri |

## Veri sözleşmesi ve ölçüm kuralları

- Rust tarafındaki `normalize` çıktısını değiştirirken TypeScript tarafındaki `Summary`, `Report` ve `Task` tiplerini, SQLite özetini ve HTML çıktısını birlikte kontrol et. Eski raporlar SQLite’ta kalabilir. Yeni alanlar için geriye uyumlu okuma veya veri geçişi planla.
- `date` Unix epoch milisaniyesidir. `start` derleme başlangıcından itibaren saniye, `seconds` ve `duration` saniye, `user`, `system` ve `cpu` milisaniye, `memory` MiB cinsindendir. Eksik metrikleri sıfıra dönüştürme.
- Önbellekten gelen ve kayıt aralığının dışındaki görevleri yeni derleme süresine katma. Bir Swift grubunun süresini dosyalara paylaştırma. Etkin derleme süresinde çakışan aralıkların birleşimini kullan.
- Karşılaştırmada `compatible` ile uygun derlemeleri seç. `changes` içinde görev türü, target, ad ve dosya kümesi eşleşmesini koru. Tekrarlanan veya belirsiz eşleşmelerde fark üretme.
- Düğüm kimliği `proje/target` biçimindedir. `A → B` için A, B’ye bağımlıdır. Etki analizini target grafiğinde ters yönde yap ve en kısa bağlantı yolunu koru. Proje görünümünde sonuçları sonradan grupla.
- Döngüleri proje ve target düzeylerinde ayrı hesapla. Güçlü bağlı bileşenleri ve tek düğümlü öz döngüleri kapsa. Proje gruplamasının oluşturduğu döngüyü target döngüsü olarak raporlama.

## Yerel veriler ve dışa aktarma

Ham logları, JSON dökümlerini, SQLite geçmişini ve kişisel dosya yollarını depoya ekleme. Testler için küçük, anonim örnekler kullan. Loglardan gelen metinleri HTML çıktısında kaçışlayarak göster. XCLogParser sürümü değişirse [setup.sh](setup.sh) içindeki indirme adresini ve SHA-256 değerini, paketlenen lisansı ve [README.md](README.md) içindeki sürümü birlikte doğrula.

## Kurulum ve doğrulama

İlk kurulumda `npm ci` ve `npm run setup` çalıştır. Yerel uygulamayı `npm run tauri -- dev` ile başlat. Yalnızca Vite çalışırken Tauri komutları kullanılamaz.

Değişikliğe uygun kontrolleri seç ve hangi kontrolleri çalıştırdığını sonuçta belirt.

| Değişiklik | Kontrol |
| --- | --- |
| TypeScript, React veya raporlama | `npm test` ve `npm run build` |
| Rust, ayrıştırma veya veri saklama | `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` ve `cargo test --locked --manifest-path src-tauri/Cargo.toml` |
| Tauri paketleme veya yardımcı program | `npm run bundle` ile üret, paketi aç ve örnek bir kaydı içe aktar. |
| Belgeler | Bağlantıları, yolları ve komutları güncel yapılandırmayla karşılaştır. Yeni dosyalarda da biçim ve boşluk kontrolü yap. |

Analiz kuralları için [tests/analysis.test.ts](tests/analysis.test.ts), raporlar için [tests/report.test.ts](tests/report.test.ts), Rust ayrıştırıcısı için [src-tauri/src/tests.rs](src-tauri/src/tests.rs) dosyasına regresyon testi ekle. SQLite testleri `store.rs` içinde yer alır.

### İsteğe bağlı gerçek arşiv testi

`real_archive_when_available` belirli bir referans arşivindeki sayıları ve metrikleri bekler. Bu arşivin XCLogParser `dump` JSON çıktısı varsa depo dışındaki yolunu ver.

```sh
BUILDSCOPE_TEST_DUMP="/tam/yol/referans.json" cargo test --locked --manifest-path src-tauri/Cargo.toml --lib tests::real_archive_when_available -- --exact
```

Değişken tanımsızsa test erken döner. Bu durumda gerçek log doğrulaması yapıldığını söyleme.

### Arayüz kontrolü

Grafik değiştiğinde proje ve target görünümünü, aramayı, boş alandan sürüklemeyi, kaydırmayı, yakınlaştırmayı, grafiği sığdırmayı ve geniş görünümden Esc ile çıkışı dene. Etki zincirlerini ve döngü bağlantılarını kontrol et. Pencereyi 840 × 590 boyutuna küçülterek araçlara erişilebildiğini doğrula.

İçe aktarma değiştiğinde aynı klasörü iki kez tara. Değişmeyen kaydın geçmişte bir kez bulunduğunu ve hatalı bir logun diğer kayıtların işlenmesini engellemediğini kontrol et.
