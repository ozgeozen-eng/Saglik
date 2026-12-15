-- =============================================================
-- Dijital Nabız veritabanı şeması (PostgreSQL)
-- Çalıştırmak için: psql -d dijital_nabiz -f db/schema.sql
-- =============================================================

DROP TABLE IF EXISTS islem_kaydi, bildirimler, muayeneler, takip_adimlari, temas_bildirimleri,
  asi_onerileri, bagisiklik_kayitlari, bagisiklik, kurallar, sms_kodlari, kullanicilar, hastaneler CASCADE;

-- Her hastanenin verisi ayrı tutulur (hastane_id ile)
CREATE TABLE hastaneler (
  id             SERIAL PRIMARY KEY,
  ad             TEXT NOT NULL,
  -- İSG tehlike sınıfı: hastaneler (NACE 86.10) "çok tehlikeli" sınıftadır.
  -- Periyodik muayene aralığı buna göre hesaplanır (bkz. src/muayene.js)
  tehlike_sinifi TEXT NOT NULL DEFAULT 'cok_tehlikeli'
                   CHECK (tehlike_sinifi IN ('az_tehlikeli','tehlikeli','cok_tehlikeli'))
);

-- Tüm kullanıcılar tek tabloda. Rolü kullanıcı seçmez; İK veya hekim atar.
CREATE TABLE kullanicilar (
  id               SERIAL PRIMARY KEY,
  hastane_id       INT  NOT NULL REFERENCES hastaneler(id),
  ad_soyad         TEXT NOT NULL,
  telefon          TEXT NOT NULL UNIQUE,
  unvan            TEXT,
  birim            TEXT,
  rol              TEXT NOT NULL CHECK (rol IN ('calisan','hekim','ik','yonetici')),
  aktif            BOOLEAN NOT NULL DEFAULT TRUE,   -- işten ayrılınca FALSE olur
  sifre_hash       TEXT,     -- sadece web paneli kullananlar (hekim, İK, yönetici): şifre + SMS kodu
  ise_giris        DATE,
  kvkk_onay_zamani TIMESTAMPTZ                      -- NULL ise ilk girişte onay ekranı açılır
);

-- Girişte gönderilen tek kullanımlık SMS kodları
CREATE TABLE sms_kodlari (
  telefon        TEXT PRIMARY KEY,
  kod            TEXT NOT NULL,
  son_gecerlilik TIMESTAMPTZ NOT NULL
);

-- Çalışanın bağışıklık durumu: her hastalık için bir satır
CREATE TABLE bagisiklik (
  id                 SERIAL PRIMARY KEY,
  calisan_id         INT  NOT NULL REFERENCES kullanicilar(id),
  hastalik           TEXT NOT NULL CHECK (hastalik IN
                       ('hepatit_b','kizamik','kizamikcik','kabakulak','sucicegi')),
  durum              TEXT NOT NULL CHECK (durum IN ('bagisik','eksik','bilinmiyor')),
  doz_sayisi         INT,
  antikor_degeri     NUMERIC,          -- ör. Anti-HBs (mIU/mL)
  onaylayan_hekim_id INT REFERENCES kullanicilar(id),
  guncelleme         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (calisan_id, hastalik)
);

-- Çalışanın yüklediği aşı / antikor kayıtları. Hekim onaylayınca "bagisiklik" tablosu güncellenir.
CREATE TABLE bagisiklik_kayitlari (
  id             SERIAL PRIMARY KEY,
  calisan_id     INT  NOT NULL REFERENCES kullanicilar(id),
  hastalik       TEXT NOT NULL CHECK (hastalik IN
                   ('hepatit_b','kizamik','kizamikcik','kabakulak','sucicegi')),
  kayit_turu     TEXT NOT NULL CHECK (kayit_turu IN ('asi_dozu','antikor')),
  tarih          DATE NOT NULL,
  antikor_degeri NUMERIC,                -- sadece antikor sonucunda
  belge_dosyasi  TEXT,                   -- yüklenen fotoğrafın sunucudaki adı
  durum          TEXT NOT NULL DEFAULT 'onay_bekliyor'
                   CHECK (durum IN ('onay_bekliyor','onaylandi','reddedildi')),
  hekim_id       INT REFERENCES kullanicilar(id),
  karar_zamani   TIMESTAMPTZ,
  red_gerekcesi  TEXT,
  olusturma      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Hekimin çalışana gönderdiği aşı önerileri (sistem eksikleri listeler, hekim seçip gönderir)
CREATE TABLE asi_onerileri (
  id          SERIAL PRIMARY KEY,
  calisan_id  INT  NOT NULL REFERENCES kullanicilar(id),
  hastalik    TEXT NOT NULL,
  oneri       TEXT NOT NULL,
  hekim_id    INT  NOT NULL REFERENCES kullanicilar(id),
  durum       TEXT NOT NULL DEFAULT 'acik' CHECK (durum IN ('acik','tamamlandi')),
  olusturma   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- KURAL TABLOSU: Tıbbi kurallar koda gömülmez, hekim buradan değiştirir.
-- temas_grubu: 'kan' (iğne, sıçrama, yaralı deri) veya 'solunum'
-- kosul: 'her_durumda' | 'hepatit_b_bagisik_degil' | 'bagisiklik_yok'
CREATE TABLE kurallar (
  id             SERIAL PRIMARY KEY,
  hastane_id     INT  NOT NULL REFERENCES hastaneler(id),
  temas_grubu    TEXT NOT NULL CHECK (temas_grubu IN ('kan','solunum')),
  kosul          TEXT NOT NULL,
  yapilacak      TEXT NOT NULL,
  kac_gun_sonra  INT  NOT NULL DEFAULT 0,   -- 0 = hemen
  acil           BOOLEAN NOT NULL DEFAULT FALSE,
  aktif          BOOLEAN NOT NULL DEFAULT TRUE
);

-- Riskli temas bildirimleri
CREATE TABLE temas_bildirimleri (
  id                     SERIAL PRIMARY KEY,
  calisan_id             INT  NOT NULL REFERENCES kullanicilar(id),
  temas_turu             TEXT NOT NULL CHECK (temas_turu IN
                           ('igne_kesici','sicrama','yarali_deri','solunum')),
  hastalik               TEXT,              -- sadece solunum temasında: kizamik, kizamikcik, sucicegi
  olay_zamani            TIMESTAMPTZ NOT NULL,
  birim                  TEXT,
  ne_yaparken            TEXT,
  kaynak_hasta_biliniyor BOOLEAN,
  eldiven_vardi          BOOLEAN,
  durum                  TEXT NOT NULL DEFAULT 'plan_onayi_bekliyor'
                           CHECK (durum IN ('plan_onayi_bekliyor','takipte','tamamlandi','reddedildi')),
  acil                   BOOLEAN NOT NULL DEFAULT FALSE,
  hekim_id               INT REFERENCES kullanicilar(id),
  karar_zamani           TIMESTAMPTZ,
  red_gerekcesi          TEXT,
  olusturma              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Bir bildirimin takip planındaki adımlar (testler, kontroller)
CREATE TABLE takip_adimlari (
  id              SERIAL PRIMARY KEY,
  bildirim_id     INT  NOT NULL REFERENCES temas_bildirimleri(id) ON DELETE CASCADE,
  yapilacak       TEXT NOT NULL,
  planlanan_tarih DATE NOT NULL,
  acil            BOOLEAN NOT NULL DEFAULT FALSE,
  tamamlandi      BOOLEAN NOT NULL DEFAULT FALSE
);

-- Periyodik muayene kayıtları (hekim girer). Sonraki tarih tehlike sınıfına göre hesaplanır.
CREATE TABLE muayeneler (
  id          SERIAL PRIMARY KEY,
  calisan_id  INT  NOT NULL REFERENCES kullanicilar(id),
  tarih       DATE NOT NULL,
  hekim_id    INT  REFERENCES kullanicilar(id),
  notlar      TEXT,
  olusturma   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Bildirim servisi: uygulama içi bildirimler (+ gerekiyorsa SMS).
-- "anahtar" aynı hatırlatmanın iki kez gönderilmesini engeller.
CREATE TABLE bildirimler (
  id            SERIAL PRIMARY KEY,
  kullanici_id  INT  NOT NULL REFERENCES kullanicilar(id),
  baslik        TEXT NOT NULL,
  metin         TEXT NOT NULL,
  acil          BOOLEAN NOT NULL DEFAULT FALSE,
  sms           BOOLEAN NOT NULL DEFAULT FALSE,
  okundu        BOOLEAN NOT NULL DEFAULT FALSE,
  anahtar       TEXT UNIQUE,
  olusturma     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- İşlem kaydı (KVKK): kim, ne zaman, neye erişti / ne yaptı
CREATE TABLE islem_kaydi (
  id           SERIAL PRIMARY KEY,
  kullanici_id INT REFERENCES kullanicilar(id),
  islem        TEXT NOT NULL,
  detay        TEXT,
  zaman        TIMESTAMPTZ NOT NULL DEFAULT now()
);
