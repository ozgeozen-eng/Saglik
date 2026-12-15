# Dijital Nabız

**Sağlık çalışanları için riskli temas ve bağışıklama takip sistemi**

Web tabanlıdır: telefon, tablet ve bilgisayarda tarayıcıdan açılır, kurulum gerektirmez.

> İlk çalışan sürüm: dört arayüz (çalışan, hekim, İK, yönetim), sunucu ve 47 senaryoluk otomatik test bu depodadır. Proje geliştirilmeye devam etmektedir.
> Turkcell Yarının Teknoloji Liderleri yarışması · Sağlık, Eğitim ve Erişilebilir Yaşam Teknolojileri teması

---

## Problem

Hastane çalışanları iş sırasında kan ve vücut sıvılarıyla (iğne batması, kesici alet yaralanması, göze ve mukozaya sıçrama) ve solunum yoluyla bulaşan hastalıklarla (kızamık, kızamıkçık, suçiçeği) temas etmektedir. Bu temaslar çoğu zaman bildirilmemekte; temas sonrası Hepatit B, Hepatit C ve HIV takibi ile bağışıklama süreçleri kâğıt formlar ve dağınık kayıtlarla yürütüldüğü için aksamaktadır.

## Çözüm

Dijital Nabız, çalışanın riskli temasını dakikalar içinde bildirmesini, iş yeri hekiminin takibi tek ekrandan yönetmesini ve test, aşı ve muayene tarihlerinin otomatik hatırlatılmasını sağlar.

**Temel özellikler**

- **Riskli temas bildirimi:** Temas türü seçimi (iğne batması, sıçrama, yaralı deri, solunum yolu), türe göre ilk yardım adımları, hekime anında bildirim
- **Temas sonrası takip:** Hekim onaylı test takvimi ve hatırlatmalar
- **Bağışıklama takibi:** Hepatit B, kızamık, kızamıkçık, kabakulak, suçiçeği; aşı kartı ve antikor sonucu yükleme, hekim onayı
- **Akıllı aşı önerisi:** Sistem eksik bağışıklığı tespit eder, hekim onaylamadan çalışana gönderilmez
- **Periyodik muayene takibi:** Tehlike sınıfına göre hatırlatma
- **Kural tablosu:** Tıbbi kurallar koda gömülmez; iş yeri hekimi düzenler
- **Anonim analiz ve denetim raporu:** Yönetim için kimliksiz istatistikler

## Kullanıcılar ve paneller

| Rol | Arayüz | Görebildiği veri |
|---|---|---|
| Çalışan | Telefona uyumlu web ekranı | Kendi sağlık kartı, temas takibi, hatırlatmalar |
| İş yeri hekimi | Web paneli | Çalışanların sağlık verisi, onaylar, kural tablosu |
| İnsan kaynakları | Web paneli | Yalnızca kimlik ve görev bilgisi (sağlık verisi yok) |
| Hastane yönetimi | Web paneli | Yalnızca anonim istatistik (5 kişiden küçük gruplar gizli) |

Kullanıcı kendi rolünü seçmez. Rolü kullanıcıyı oluşturan İK (veya hekim) atar, sistem girişte role göre doğru ekranı açar.

## Sistem mimarisi

![Sistem mimarisi](docs/mimari.png)

## Ekran tasarımları

**Çalışan ekranı (telefona uyumlu)**

![Çalışan ekranları](docs/ekranlar_mobil.png)

**Hekim, İK ve yönetim panelleri**

![Web panelleri](docs/ekranlar_web.png)

## Teknolojiler

| Katman | Teknoloji |
|---|---|
| Sunucu | Node.js, Express (REST API) |
| Veritabanı | PostgreSQL |
| Arayüz | HTML, CSS, JavaScript (telefona uyumlu web; uygulama mağazası gerekmez) |
| Bildirim | Web Push, SMS sağlayıcı API |
| Güvenlik | TLS, şifreli veri saklama, iki adımlı doğrulama, işlem kaydı |

## Veri güvenliği ve KVKK

- Sağlık verisi KVKK kapsamında özel nitelikli kişisel veridir; ilk girişte aydınlatma metni ve açık rıza alınır.
- Veriler iletimde TLS ile, veritabanında şifreli saklanır; sunucular Türkiye'de barındırılır.
- Her hastanenin verisi ayrı tutulur.
- Tüm erişimler işlem kaydına yazılır; çalışan verisine kimin baktığını görebilir.

## Yapay zekâ (ileri aşama)

İlk sürümde kullanılmaz. İleride aşı belgelerinden bilgi okuma ve birim bazlı risk tahmini planlanmaktadır. Model yalnızca öneri üretir; her öneri hekim onayından geçer, reddedilen öneriler gerekçesiyle kaydedilir.

## Çalışan ilk sürüm (MVP)

Aşağıdaki görüntüler tasarım değil, çalışan uygulamadan alınmıştır: çalışan iğne batmasını bildirir, hekim planı onaylar, test takvimi çalışanın kartına düşer.

![Çalışan akışı](docs/calisan_akisi_ekran_goruntusu.png)

![Hekim onayı](docs/hekim_onay_ekran_goruntusu.png)

**Aşı takibi:** Çalışan aşı kartı fotoğrafını yükler, hekim onaylar, kart güncellenir. Sistem bağışıklığı eksik olanları listeler, hekim öneriyi gönderir.

![Aşı takibi](docs/asi_takibi_ekran_goruntusu.png)

![Eksik bağışıklık](docs/hekim_eksik_bagisiklik_ekran_goruntusu.png)

**Hekim paneli · Bugün ekranı**

![Hekim Bugün](docs/hekim_bugun_ekran_goruntusu.png)

**Yönetim paneli (anonim, açıklamalı)**

![Yönetim](docs/yonetim_ekran_goruntusu.png)

**İK · Excel ile toplu yükleme**

![İK Excel](docs/ik_excel_ekran_goruntusu.png)

### Çalışan özellikler

| Arayüz | Özellikler |
|---|---|
| Çalışan (telefon) | SMS kodu ile giriş, KVKK onayı, alt menü (Ana sayfa, Bağışıklık, Takip, Bildirim, Profil), riskli temas bildirimi (4 tür), türe göre ilk yardım, aşı kartı / antikor sonucu yükleme, test ve muayene takvimi, bildirimler, internet yokken taslak saklama |
| İş yeri hekimi (web) | Şifre + SMS ile giriş, Bugün özeti, temas bildirimi ve takip planı onayı / gerekçeli ret, takip testlerini "yapıldı" işaretleme, geciken testler, aşı/sonuç belgesi onayı, eksik bağışıklık listesi ve aşı önerisi, çalışan kartı, periyodik muayene (tehlike sınıfına göre otomatik tarih), birim analizi, kural tablosunu düzenleme, kullanıcı ekleme, bildirimler |
| İK (web) | Personel listesi (sağlık verisi yok), tek kişi ekleme ve rol atama, Excel ile toplu yükleme (önizleme + hata kontrolü), birim/unvan değişikliği, pasifleştirme |
| Yönetim (web) | Sadece anonim istatistik: özet göstergeler, birim ve temas türü dağılımı, aşı ile korunma oranı, aylık eğilim, her grafiğin altında açıklama, yazdırılabilir denetim raporu |
| Sunucu | Kural motoru, bildirim servisi (uygulama içi + SMS), saatlik hatırlatıcı (test 2 gün kala, muayene 30 gün kala, geciken test hekime), işlem kaydı, rol bazlı erişim |

**Henüz yok:** Gerçek SMS sağlayıcısı bağlantısı (şu an deneme modunda SMS'ler sunucu penceresine yazılır), canlı sunucuya kurulum (HTTPS, şifreli disk, günlük yedek).

## Klasör yapısı

```
dijital-nabiz/
├── docs/                  # Mimari şema, ekran tasarımları, ekran görüntüleri
├── client/                # Web arayüzü: ortak.js, calisan.js, hekim.js, ik.js, yonetim.js
└── server/
    ├── db/
    │   ├── schema.sql     # Veritabanı tabloları
    │   └── seed.sql       # Örnek veri ve örnek kural tablosu
    ├── src/
    │   ├── app.js         # Sunucu giriş noktası
    │   ├── db.js          # PostgreSQL bağlantısı
    │   ├── yetki.js       # Giriş, rol kontrolü, işlem kaydı
    │   ├── kuralMotoru.js # Takip planı üreten kural motoru
    │   ├── ilkYardim.js   # Temas türüne göre ilk yardım adımları
    │   ├── belgeYukleme.js # Aşı kartı / tahlil fotoğrafı yükleme
    │   ├── bildirim.js    # Bildirim servisi (uygulama içi + SMS)
    │   ├── hatirlatici.js # Saatlik hatırlatıcı
    │   ├── muayene.js     # Tehlike sınıfına göre muayene aralığı
    │   ├── sifre.js       # Şifre özetleme (scrypt)
    │   └── routes/        # giris, calisan, hekim, ik, yonetim
    └── test/akis.test.js  # Uçtan uca test (47 senaryo)
```

## Kurulum

Gerekenler: [Node.js](https://nodejs.org) (18 veya üstü) ve [PostgreSQL](https://www.postgresql.org/download/).

```bash
cd server
npm install                  # 1) paketleri kur
copy .env.example .env       # 2) ayar dosyası (Mac/Linux: cp .env.example .env)
                             #    .env içinde SIFRENIZ yerine PostgreSQL şifrenizi yazın
npm run db:kur               # 3) veritabanını oluştur, örnek veriyi yükle
npm start                    # 4) çalıştır -> tarayıcıda http://localhost:3000
```

**Deneme kullanıcıları** (SMS deneme modunda kod ekranda görünür). Hekim, İK ve yönetici girişinde "Hekim / İK / yönetici girişi" bağlantısına basıp şifreyi de girin.

| Telefon | Rol | Şifre |
|---|---|---|
| 05320000017 | Çalışan (Ayşe, Hepatit B bağışık) | — |
| 05320000018 | Çalışan (Mehmet, Hepatit B bağışıklığı yok) | — |
| 05050000001 | İş yeri hekimi | Deneme123 |
| 05050000002 | İK | Deneme123 |
| 05050000003 | Yönetici | Deneme123 |

Deneme verisinde ayrıca 34 çalışan ve son bir yıla yayılmış 64 riskli temas vardır (istatistikler dolu görünsün diye).

**Testler:** `npm run db:kur && npm test`

> Kural tablosundaki satırlar ve ilk yardım metinleri örnektir; gerçek protokolü iş yeri hekimi belirler.

## Yol haritası

- [x] Problem analizi ve saha araştırması
- [x] Kullanıcı akışları ve ekran tasarımları
- [x] Sistem mimarisi
- [x] Veritabanı şeması ve API
- [x] Çalışan uygulaması: giriş, sağlık kartı, riskli temas bildirimi (MVP)
- [x] Hekim paneli: bildirim onayı (MVP)
- [x] Aşı takibi: belge yükleme, hekim onayı, eksik bağışıklık ve aşı önerisi
- [x] Periyodik muayene, kural tablosu düzenleme, birim analizi
- [x] İK paneli (Excel ile toplu yükleme) ve açıklamalı yönetim paneli
- [x] Bildirim servisi ve hatırlatıcı (SMS deneme modunda)
- [ ] Gerçek SMS sağlayıcısı
- [ ] Canlı sunucuya kurulum (HTTPS, şifreli disk, günlük yedek)
- [ ] Pilot kullanım ve geri bildirim
- [ ] HBYS ve İK yazılımı entegrasyonu
- [ ] Yapay zekâ destekli belge okuma

## Ekip

- **Zeynep Nur Kapcı** · Konya Teknik Üniversitesi, Bilgisayar Mühendisliği
- **Özge Özen** · KTO Karatay Üniversitesi, Bilgisayar Mühendisliği
- **Danışman:** Dr. Hande Nur Erölmez, İş Yeri Hekimi
