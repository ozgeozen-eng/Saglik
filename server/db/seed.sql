-- =============================================================
-- Örnek (deneme) verisi. Kişiler ve telefonlar gerçek değildir.
-- Kural satırları ÖRNEKTİR; gerçek protokolü iş yeri hekimi belirler.
-- =============================================================

INSERT INTO hastaneler (ad) VALUES ('Örnek Devlet Hastanesi');

INSERT INTO kullanicilar (hastane_id, ad_soyad, telefon, unvan, birim, rol) VALUES
  (1, 'Ayşe Yılmaz',     '05320000017', 'Hemşire',        'Acil servis',   'calisan'),
  (1, 'Mehmet Kaya',     '05320000018', 'Hemşire',        'Çocuk servisi', 'calisan'),
  (1, 'Elif Demir',      '05410000003', 'Stajyer',        'Dahiliye',      'calisan'),
  (1, 'Dr. Örnek Hekim', '05050000001', 'İş yeri hekimi', 'İSG birimi',    'hekim'),
  (1, 'İK Sorumlusu',    '05050000002', 'İK uzmanı',      'İnsan kaynakları','ik'),
  (1, 'Başhekim Yrd.',   '05050000003', 'Yönetici',       'Yönetim',       'yonetici');

-- Ayşe: Hepatit B bağışık, kızamıkçık eksik, suçiçeği bilinmiyor
INSERT INTO bagisiklik (calisan_id, hastalik, durum, doz_sayisi, antikor_degeri) VALUES
  (1, 'hepatit_b',  'bagisik',    3, 245),
  (1, 'kizamik',    'bagisik',    2, NULL),
  (1, 'kizamikcik', 'eksik',      1, NULL),
  (1, 'kabakulak',  'bagisik',    2, NULL),
  (1, 'sucicegi',   'bilinmiyor', NULL, NULL),
-- Mehmet: Hepatit B bağışıklığı yok (antikor düşük)
  (2, 'hepatit_b',  'eksik',      3, 4),
  (2, 'kizamik',    'bagisik',    2, NULL);

-- KAN YOLUYLA TEMAS (iğne / kesici, sıçrama, yaralı deri)
INSERT INTO kurallar (hastane_id, temas_grubu, kosul, yapilacak, kac_gun_sonra, acil) VALUES
  (1, 'kan', 'her_durumda',             'Bazal kan testi: HBsAg, Anti-HBs, Anti-HCV, Anti-HIV', 0,   FALSE),
  (1, 'kan', 'hepatit_b_bagisik_degil', 'Hepatit B profilaksisi için hekim değerlendirmesi',     0,   TRUE),
  (1, 'kan', 'her_durumda',             '1. ay kontrol: Anti-HCV, Anti-HIV',                     30,  FALSE),
  (1, 'kan', 'her_durumda',             '3. ay kontrol: Anti-HCV, Anti-HIV',                     90,  FALSE),
  (1, 'kan', 'her_durumda',             '6. ay son kontrol: Anti-HCV, Anti-HIV',                 180, FALSE),
-- SOLUNUM YOLUYLA TEMAS (kızamık, kızamıkçık, suçiçeği)
  (1, 'solunum', 'bagisiklik_yok',      'Hekim acil değerlendirmesi: aşı ve görev düzenlemesi',  0,   TRUE),
  (1, 'solunum', 'her_durumda',         'Belirti izlemi: ateş veya döküntüde hekime bildir',     21,  FALSE);

-- =============================================================
-- Zengin deneme verisi (istatistik ve listeler dolu görünsün diye)
-- 34 çalışan daha, son 1 yıla yayılmış ~64 riskli temas, bağışıklık ve muayene kayıtları.
-- Rastgele ama her kurulumda aynı sonucu verir (setseed).
-- =============================================================
SELECT setseed(0.42);

INSERT INTO kullanicilar (hastane_id, ad_soyad, telefon, unvan, birim, rol, ise_giris, kvkk_onay_zamani)
SELECT 1,
  (ARRAY['Zeynep','Fatma','Emine','Hatice','Merve','Büşra','Esra','Kübra','Seda','Gamze',
         'Ahmet','Mustafa','Ali','Hüseyin','Murat','Emre','Burak','Selin','Derya','Ebru'])[1 + (g * 7) % 20]
  || ' ' ||
  (ARRAY['Aydın','Çelik','Şahin','Yıldız','Öztürk','Arslan','Doğan','Kılıç','Aslan','Koç','Kurt','Özdemir'])[1 + (g * 5) % 12],
  '0532100' || lpad(g::text, 4, '0'),
  (ARRAY['Hemşire','Hemşire','Ebe','Temizlik personeli','Laborant','Stajyer','Uzman hekim'])[1 + g % 7],
  (ARRAY['Acil servis','Yoğun bakım','Ameliyathane','Dahiliye','Çocuk servisi','Laboratuvar','Genel cerrahi'])[1 + (g * 3) % 7],
  'calisan',
  current_date - (200 + g * 40),
  now()
FROM generate_series(1, 34) AS g;

-- Bağışıklık: çoğu bağışık, bir kısmı eksik, bir kısmının kaydı yok (= bilinmiyor).
-- Tıbben tutarlı: Hepatit B bağışık = 3 doz + Anti-HBs >= 10; eksik = Anti-HBs < 10.
-- KKK (kızamık, kızamıkçık, kabakulak) bağışık = 2 doz, eksik = 1 doz. Suçiçeği bağışık = 2 doz.
INSERT INTO bagisiklik (calisan_id, hastalik, durum, doz_sayisi, antikor_degeri)
SELECT k.id, h.hastalik,
       CASE WHEN r.bagisik THEN 'bagisik' ELSE 'eksik' END,
       CASE WHEN h.hastalik = 'hepatit_b' THEN 3
            WHEN h.hastalik = 'sucicegi' THEN CASE WHEN r.bagisik THEN 2 END
            ELSE CASE WHEN r.bagisik THEN 2 ELSE 1 END END,
       CASE WHEN h.hastalik = 'hepatit_b'
            THEN CASE WHEN r.bagisik THEN 10 + round((r.x * 390)::numeric) ELSE round((r.x * 9)::numeric) END END
  FROM kullanicilar k
 CROSS JOIN unnest(ARRAY['hepatit_b','kizamik','kizamikcik','kabakulak','sucicegi']) AS h(hastalik)
 CROSS JOIN LATERAL (
   SELECT q.x, q.var, q.x < (CASE h.hastalik WHEN 'sucicegi' THEN 0.55 WHEN 'hepatit_b' THEN 0.85 ELSE 0.75 END) AS bagisik
     FROM (SELECT random() + 0 * k.id AS x, random() + 0 * k.id AS var) q
 ) r
 WHERE k.id > 6 AND r.var < 0.88;

-- Riskli temas bildirimleri: son 340 güne yayılmış
INSERT INTO temas_bildirimleri (calisan_id, temas_turu, hastalik, olay_zamani, birim, ne_yaparken,
                                kaynak_hasta_biliniyor, eldiven_vardi, durum, hekim_id, karar_zamani, olusturma)
SELECT k.id, t.tur,
       CASE WHEN t.tur = 'solunum' THEN (ARRAY['kizamik','sucicegi','kizamikcik'])[1 + g % 3] END,
       t.z, k.birim,
       (ARRAY['Kan alırken','Damar yolu açarken','Atık toplarken','Sütur atarken','Enjeksiyon sonrası'])[1 + g % 5],
       random() < 0.7, random() < 0.9,
       'takipte', 4, t.z + (1 + random() * 20) * interval '1 hour', t.z
  FROM generate_series(1, 64) AS g
 CROSS JOIN LATERAL (SELECT id, birim FROM kullanicilar WHERE id > 6 ORDER BY random() + 0 * g LIMIT 1) k
 CROSS JOIN LATERAL (
   SELECT CASE WHEN r < 0.70 THEN 'igne_kesici' WHEN r < 0.85 THEN 'sicrama'
               WHEN r < 0.92 THEN 'yarali_deri' ELSE 'solunum' END AS tur,
          now() - (random() + 0 * g) * interval '340 days' AS z
     FROM (SELECT random() + 0 * g AS r) q
 ) t;

-- Takip adımları: kural tablosundaki "her durumda" kurallarından
INSERT INTO takip_adimlari (bildirim_id, yapilacak, planlanan_tarih, tamamlandi)
SELECT b.id, k.yapilacak, b.olay_zamani::date + k.kac_gun_sonra,
       (b.olay_zamani::date + k.kac_gun_sonra) < current_date - 3 AND random() < 0.96
  FROM temas_bildirimleri b
  JOIN kurallar k ON k.kosul = 'her_durumda'
                 AND k.temas_grubu = CASE WHEN b.temas_turu = 'solunum' THEN 'solunum' ELSE 'kan' END
 WHERE b.calisan_id > 6;

-- Bütün adımları biten takipler "tamamlandı"
UPDATE temas_bildirimleri b SET durum = 'tamamlandi'
 WHERE b.calisan_id > 6
   AND NOT EXISTS (SELECT 1 FROM takip_adimlari a WHERE a.bildirim_id = b.id AND NOT a.tamamlandi);

-- Periyodik muayene: çoğu son 1 yıl içinde, bir kısmı gecikmiş
INSERT INTO muayeneler (calisan_id, tarih, hekim_id)
SELECT id, current_date - (random() * 430)::int, 4 FROM kullanicilar WHERE id > 6;
INSERT INTO muayeneler (calisan_id, tarih, hekim_id) VALUES
  (1, current_date - 340, 4),   -- Ayşe: muayenesi 25 gün sonra (hatırlatma görünür)
  (2, current_date - 400, 4);   -- Mehmet: muayenesi gecikmiş
UPDATE kullanicilar SET ise_giris = DATE '2021-03-01' WHERE id <= 6;
