// İş yeri hekimi (web paneli) uç noktaları
const router = require('express').Router();
const db = require('../db');
const { girisGerekli, rolGerekli, islemKaydet } = require('../yetki');
const path = require('path');
const { KLASOR } = require('../belgeYukleme');
const { bildirimGonder } = require('../bildirim');
const { sonrakiMuayene, muayeneDurumu } = require('../muayene');

const HASTALIK_AD = { hepatit_b: 'Hepatit B', kizamik: 'Kızamık', kizamikcik: 'Kızamıkçık', kabakulak: 'Kabakulak', sucicegi: 'Suçiçeği' };

// Bildirimin sahibi çalışanın id'si
async function bildirimSahibi(bildirimId) {
  const { rows: [b] } = await db.query('SELECT calisan_id FROM temas_bildirimleri WHERE id = $1', [bildirimId]);
  return b.calisan_id;
}

router.use(girisGerekli, rolGerekli('hekim'));

// Bildirim listesi. Varsayılan: onay bekleyenler, acil olanlar en üstte.
router.get('/bildirimler', async (req, res) => {
  const durum = req.query.durum || 'plan_onayi_bekliyor';
  const { rows } = await db.query(
    `SELECT b.id, b.temas_turu, b.hastalik, b.olay_zamani, b.durum, b.acil,
            b.birim, b.ne_yaparken, k.ad_soyad, k.unvan
       FROM temas_bildirimleri b JOIN kullanicilar k ON k.id = b.calisan_id
      WHERE k.hastane_id = $1 AND b.durum = $2
      ORDER BY b.acil DESC, b.olay_zamani DESC`,
    [req.kullanici.hastane_id, durum]
  );
  res.json(rows);
});

// Tek bildirimin detayı + önerilen plan + çalışanın bağışıklığı
router.get('/bildirimler/:id', async (req, res) => {
  const { rows: [b] } = await db.query(
    `SELECT b.*, k.ad_soyad, k.unvan, k.hastane_id
       FROM temas_bildirimleri b JOIN kullanicilar k ON k.id = b.calisan_id
      WHERE b.id = $1`, [req.params.id]
  );
  // Başka hastanenin verisi görülemez
  if (!b || b.hastane_id !== req.kullanici.hastane_id) {
    return res.status(404).json({ hata: 'Bildirim bulunamadı' });
  }
  const { rows: adimlar } = await db.query(
    'SELECT * FROM takip_adimlari WHERE bildirim_id = $1 ORDER BY planlanan_tarih', [b.id]
  );
  const { rows: bagisiklik } = await db.query(
    'SELECT hastalik, durum, antikor_degeri FROM bagisiklik WHERE calisan_id = $1', [b.calisan_id]
  );
  await islemKaydet(req.kullanici.id, 'bildirim_goruntuleme', `bildirim #${b.id}`);
  res.json({ bildirim: b, adimlar, bagisiklik });
});

// Ortak yardımcı: bildirim bu hekimin hastanesine ait ve karar bekliyor mu?
async function bekleyenBildirim(id, hastaneId) {
  const { rows: [b] } = await db.query(
    `SELECT b.id FROM temas_bildirimleri b JOIN kullanicilar k ON k.id = b.calisan_id
      WHERE b.id = $1 AND k.hastane_id = $2 AND b.durum = 'plan_onayi_bekliyor'`,
    [id, hastaneId]
  );
  return b;
}

// Planı onayla -> takip başlar, adımlar çalışana görünür olur
router.post('/bildirimler/:id/onayla', async (req, res) => {
  if (!(await bekleyenBildirim(req.params.id, req.kullanici.hastane_id))) {
    return res.status(404).json({ hata: 'Onay bekleyen bildirim bulunamadı' });
  }
  await db.query(
    `UPDATE temas_bildirimleri
        SET durum = 'takipte', hekim_id = $1, karar_zamani = now()
      WHERE id = $2`,
    [req.kullanici.id, req.params.id]
  );
  await islemKaydet(req.kullanici.id, 'plan_onay', `bildirim #${req.params.id}`);
  await bildirimGonder({
    kullaniciId: await bildirimSahibi(req.params.id), baslik: 'Takip planınız onaylandı', sms: true,
    metin: 'Test tarihleriniz sağlık kartınıza eklendi. Her testten önce hatırlatma gelecek.',
  });
  res.json({ mesaj: 'Plan onaylandı, çalışana gönderildi' });
});

// Reddet -> gerekçe zorunlu (yapay zekâ / kural iyileştirmesi için kayıt)
router.post('/bildirimler/:id/reddet', async (req, res) => {
  const gerekce = String(req.body.gerekce || '').trim();
  if (!gerekce) return res.status(400).json({ hata: 'Ret gerekçesi yazılmalı' });
  if (!(await bekleyenBildirim(req.params.id, req.kullanici.hastane_id))) {
    return res.status(404).json({ hata: 'Onay bekleyen bildirim bulunamadı' });
  }
  await db.query(
    `UPDATE temas_bildirimleri
        SET durum = 'reddedildi', hekim_id = $1, karar_zamani = now(), red_gerekcesi = $2
      WHERE id = $3`,
    [req.kullanici.id, gerekce, req.params.id]
  );
  await islemKaydet(req.kullanici.id, 'plan_red', `bildirim #${req.params.id}`);
  await bildirimGonder({
    kullaniciId: await bildirimSahibi(req.params.id), baslik: 'Bildiriminiz hekim tarafından kapatıldı',
    metin: 'Hekim notu: ' + gerekce,
  });
  res.json({ mesaj: 'Plan reddedildi' });
});

// ---------------- KURAL TABLOSU (hekim düzenler) ----------------
const KOSULLAR = ['her_durumda', 'hepatit_b_bagisik_degil', 'bagisiklik_yok'];

router.get('/kurallar', async (req, res) => {
  const { rows } = await db.query(
    'SELECT * FROM kurallar WHERE hastane_id = $1 ORDER BY temas_grubu, kac_gun_sonra, id',
    [req.kullanici.hastane_id]
  );
  res.json(rows);
});

function kuralKontrol(b) {
  if (!['kan', 'solunum'].includes(b.temas_grubu)) return 'Temas grubu seçilmeli';
  if (!KOSULLAR.includes(b.kosul)) return 'Koşul seçilmeli';
  if (!String(b.yapilacak || '').trim()) return 'Yapılacak işlem yazılmalı';
  const gun = Number(b.kac_gun_sonra);
  if (!Number.isInteger(gun) || gun < 0 || gun > 730) return 'Gün 0 ile 730 arasında olmalı';
  return null;
}

router.post('/kurallar', async (req, res) => {
  const hata = kuralKontrol(req.body);
  if (hata) return res.status(400).json({ hata });
  const b = req.body;
  const { rows: [k] } = await db.query(
    `INSERT INTO kurallar (hastane_id, temas_grubu, kosul, yapilacak, kac_gun_sonra, acil)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [req.kullanici.hastane_id, b.temas_grubu, b.kosul, b.yapilacak.trim(), Number(b.kac_gun_sonra), Boolean(b.acil)]
  );
  await islemKaydet(req.kullanici.id, 'kural_ekle', `kural #${k.id}`);
  res.status(201).json(k);
});

// Güncelle. Değişiklik sadece YENİ bildirimleri etkiler; onaylanmış planlar değişmez.
router.put('/kurallar/:id', async (req, res) => {
  const hata = kuralKontrol(req.body);
  if (hata) return res.status(400).json({ hata });
  const b = req.body;
  const { rows: [k] } = await db.query(
    `UPDATE kurallar SET temas_grubu=$1, kosul=$2, yapilacak=$3, kac_gun_sonra=$4, acil=$5, aktif=$6
      WHERE id = $7 AND hastane_id = $8 RETURNING *`,
    [b.temas_grubu, b.kosul, b.yapilacak.trim(), Number(b.kac_gun_sonra), Boolean(b.acil),
     b.aktif !== false, req.params.id, req.kullanici.hastane_id]
  );
  if (!k) return res.status(404).json({ hata: 'Kural bulunamadı' });
  await islemKaydet(req.kullanici.id, 'kural_guncelle', `kural #${k.id}`);
  res.json(k);
});

// ---------------- BUGÜN (ana ekran özeti) ----------------
router.get('/ozet', async (req, res) => {
  const h = req.kullanici.hastane_id;
  const say = async (sql) => (await db.query(sql, [h])).rows[0].n;
  const ozet = {
    yeni_temas: await say(`SELECT count(*)::int n FROM temas_bildirimleri b JOIN kullanicilar k ON k.id=b.calisan_id
                            WHERE k.hastane_id=$1 AND b.durum='plan_onayi_bekliyor'`),
    bekleyen_kayit: await say(`SELECT count(*)::int n FROM bagisiklik_kayitlari r JOIN kullanicilar k ON k.id=r.calisan_id
                                WHERE k.hastane_id=$1 AND r.durum='onay_bekliyor'`),
    bu_hafta_test: await say(`SELECT count(*)::int n FROM takip_adimlari a JOIN temas_bildirimleri b ON b.id=a.bildirim_id
                               JOIN kullanicilar k ON k.id=b.calisan_id
                              WHERE k.hastane_id=$1 AND b.durum='takipte' AND NOT a.tamamlandi
                                AND a.planlanan_tarih BETWEEN current_date AND current_date + 7`),
    geciken_test: await say(`SELECT count(*)::int n FROM takip_adimlari a JOIN temas_bildirimleri b ON b.id=a.bildirim_id
                              JOIN kullanicilar k ON k.id=b.calisan_id
                             WHERE k.hastane_id=$1 AND b.durum='takipte' AND NOT a.tamamlandi
                               AND a.planlanan_tarih < current_date`),
  };
  const muayeneler = await muayeneListesi(h);
  ozet.geciken_muayene = muayeneler.filter(m => ['gecikmis', 'kayit_yok'].includes(m.durum)).length;
  res.json(ozet);
});

// Takip adımları: geciken ve bu hafta yapılacak testler (hekim "yapıldı" işaretler)
router.get('/adimlar', async (req, res) => {
  const { rows } = await db.query(
    `SELECT a.id, a.yapilacak, a.planlanan_tarih, a.bildirim_id, b.temas_turu, k.id AS calisan_id, k.ad_soyad, k.birim,
            a.planlanan_tarih < current_date AS geciken
       FROM takip_adimlari a JOIN temas_bildirimleri b ON b.id = a.bildirim_id
       JOIN kullanicilar k ON k.id = b.calisan_id
      WHERE k.hastane_id = $1 AND b.durum = 'takipte' AND NOT a.tamamlandi
        AND a.planlanan_tarih <= current_date + 7
      ORDER BY a.planlanan_tarih`,
    [req.kullanici.hastane_id]
  );
  res.json(rows);
});

router.post('/adimlar/:id/tamamla', async (req, res) => {
  const { rows: [a] } = await db.query(
    `UPDATE takip_adimlari a SET tamamlandi = TRUE
       FROM temas_bildirimleri b, kullanicilar k
      WHERE a.id = $1 AND b.id = a.bildirim_id AND k.id = b.calisan_id AND k.hastane_id = $2
      RETURNING a.bildirim_id`,
    [req.params.id, req.kullanici.hastane_id]
  );
  if (!a) return res.status(404).json({ hata: 'Adım bulunamadı' });
  // Bütün adımlar bittiyse takip tamamlanır
  await db.query(
    `UPDATE temas_bildirimleri SET durum = 'tamamlandi'
      WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM takip_adimlari WHERE bildirim_id = $1 AND NOT tamamlandi)`,
    [a.bildirim_id]
  );
  await islemKaydet(req.kullanici.id, 'adim_tamamla', `adim #${req.params.id}`);
  res.json({ mesaj: 'Test yapıldı olarak işaretlendi' });
});

// ---------------- ÇALIŞANLAR ve ÇALIŞAN KARTI ----------------
router.get('/calisanlar', async (req, res) => {
  const ara = `%${String(req.query.ara || '').trim()}%`;
  const { rows } = await db.query(
    `SELECT k.id, k.ad_soyad, k.unvan, k.birim,
            (SELECT count(*)::int FROM unnest(ARRAY['hepatit_b','kizamik','kizamikcik','kabakulak','sucicegi']) h(x)
              WHERE NOT EXISTS (SELECT 1 FROM bagisiklik b WHERE b.calisan_id = k.id AND b.hastalik = h.x AND b.durum = 'bagisik')
            ) AS eksik_bagisiklik,
            (SELECT count(*)::int FROM temas_bildirimleri t WHERE t.calisan_id = k.id AND t.durum IN ('plan_onayi_bekliyor','takipte')) AS aktif_takip
       FROM kullanicilar k
      WHERE k.hastane_id = $1 AND k.rol = 'calisan' AND k.aktif AND (k.ad_soyad ILIKE $2 OR k.birim ILIKE $2)
      ORDER BY k.ad_soyad`,
    [req.kullanici.hastane_id, ara]
  );
  res.json(rows);
});

router.get('/calisanlar/:id', async (req, res) => {
  const { rows: [c] } = await db.query(
    `SELECT k.id, k.ad_soyad, k.unvan, k.birim, k.ise_giris, h.tehlike_sinifi
       FROM kullanicilar k JOIN hastaneler h ON h.id = k.hastane_id
      WHERE k.id = $1 AND k.hastane_id = $2 AND k.rol = 'calisan'`,
    [req.params.id, req.kullanici.hastane_id]
  );
  if (!c) return res.status(404).json({ hata: 'Çalışan bulunamadı' });
  const { rows: bagisiklik } = await db.query(
    `SELECT h.hastalik, COALESCE(b.durum,'bilinmiyor') AS durum, b.doz_sayisi, b.antikor_degeri
       FROM unnest(ARRAY['hepatit_b','kizamik','kizamikcik','kabakulak','sucicegi']) WITH ORDINALITY AS h(hastalik, sira)
       LEFT JOIN bagisiklik b ON b.calisan_id = $1 AND b.hastalik = h.hastalik ORDER BY h.sira`, [c.id]
  );
  const { rows: temaslar } = await db.query(
    `SELECT id, temas_turu, hastalik, olay_zamani, durum FROM temas_bildirimleri
      WHERE calisan_id = $1 ORDER BY olay_zamani DESC`, [c.id]
  );
  const { rows: muayeneler } = await db.query(
    'SELECT tarih, notlar FROM muayeneler WHERE calisan_id = $1 ORDER BY tarih DESC', [c.id]
  );
  const sonraki = sonrakiMuayene(muayeneler[0]?.tarih, c.tehlike_sinifi);
  await islemKaydet(req.kullanici.id, 'calisan_karti_goruntuleme', `kullanici #${c.id}`);
  res.json({ calisan: c, bagisiklik, temaslar, muayeneler, sonraki_muayene: sonraki, muayene_durumu: muayeneDurumu(sonraki) });
});

// ---------------- PERİYODİK MUAYENE ----------------
async function muayeneListesi(hastaneId) {
  const { rows } = await db.query(
    `SELECT k.id AS calisan_id, k.ad_soyad, k.birim, h.tehlike_sinifi, max(m.tarih) AS son
       FROM kullanicilar k JOIN hastaneler h ON h.id = k.hastane_id
       LEFT JOIN muayeneler m ON m.calisan_id = k.id
      WHERE k.hastane_id = $1 AND k.rol = 'calisan' AND k.aktif
      GROUP BY k.id, k.ad_soyad, k.birim, h.tehlike_sinifi`, [hastaneId]
  );
  const sira = { kayit_yok: 0, gecikmis: 1, yaklasiyor: 2, guncel: 3 };
  return rows.map(r => {
    const sonraki = sonrakiMuayene(r.son, r.tehlike_sinifi);
    return { ...r, sonraki, durum: muayeneDurumu(sonraki) };
  }).sort((a, b) => sira[a.durum] - sira[b.durum] || String(a.sonraki).localeCompare(String(b.sonraki)));
}

router.get('/muayeneler', async (req, res) => {
  res.json(await muayeneListesi(req.kullanici.hastane_id));
});

router.post('/muayene', async (req, res) => {
  const { calisan_id, tarih, notlar } = req.body;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih || '')) return res.status(400).json({ hata: 'Muayene tarihi girilmeli' });
  const { rows: [k] } = await db.query(
    "SELECT id FROM kullanicilar WHERE id = $1 AND hastane_id = $2 AND rol = 'calisan'",
    [calisan_id, req.kullanici.hastane_id]
  );
  if (!k) return res.status(404).json({ hata: 'Çalışan bulunamadı' });
  await db.query(
    'INSERT INTO muayeneler (calisan_id, tarih, hekim_id, notlar) VALUES ($1,$2,$3,$4)',
    [calisan_id, tarih, req.kullanici.id, notlar || null]
  );
  await islemKaydet(req.kullanici.id, 'muayene_kaydi', `kullanici #${calisan_id}`);
  res.status(201).json({ mesaj: 'Muayene kaydedildi' });
});

// ---------------- ANALİZ (birim bazlı temas) ----------------
router.get('/analiz', async (req, res) => {
  const { rows } = await db.query(
    `SELECT k.birim,
            count(*)::int AS toplam,
            count(*) FILTER (WHERE b.temas_turu = 'igne_kesici')::int AS igne_kesici,
            count(*) FILTER (WHERE b.temas_turu = 'sicrama')::int AS sicrama,
            count(*) FILTER (WHERE b.temas_turu = 'yarali_deri')::int AS yarali_deri,
            count(*) FILTER (WHERE b.temas_turu = 'solunum')::int AS solunum,
            count(*) FILTER (WHERE b.eldiven_vardi = FALSE)::int AS eldivensiz
       FROM temas_bildirimleri b JOIN kullanicilar k ON k.id = b.calisan_id
      WHERE k.hastane_id = $1 AND b.olay_zamani > now() - interval '12 months'
      GROUP BY k.birim ORDER BY toplam DESC`,
    [req.kullanici.hastane_id]
  );
  const { rows: neYaparken } = await db.query(
    `SELECT COALESCE(NULLIF(b.ne_yaparken,''),'Belirtilmemiş') AS ne_yaparken, count(*)::int AS sayi
       FROM temas_bildirimleri b JOIN kullanicilar k ON k.id = b.calisan_id
      WHERE k.hastane_id = $1 AND b.temas_turu <> 'solunum' AND b.olay_zamani > now() - interval '12 months'
      GROUP BY 1 ORDER BY 2 DESC`,
    [req.kullanici.hastane_id]
  );
  res.json({ birimler: rows, ne_yaparken: neYaparken });
});

// ---------------- AŞI / BAĞIŞIKLAMA TAKİBİ ----------------

// Onay bekleyen aşı / antikor kayıtları
router.get('/bagisiklik-kayitlari', async (req, res) => {
  const { rows } = await db.query(
    `SELECT r.id, r.hastalik, r.kayit_turu, r.tarih, r.antikor_degeri, r.olusturma,
            r.belge_dosyasi IS NOT NULL AS belge_var, k.ad_soyad, k.birim
       FROM bagisiklik_kayitlari r JOIN kullanicilar k ON k.id = r.calisan_id
      WHERE k.hastane_id = $1 AND r.durum = 'onay_bekliyor'
      ORDER BY r.olusturma`,
    [req.kullanici.hastane_id]
  );
  res.json(rows);
});

// Kaydın belgesini (fotoğraf / PDF) aç
router.get('/belge/:id', async (req, res) => {
  const { rows: [r] } = await db.query(
    `SELECT r.belge_dosyasi FROM bagisiklik_kayitlari r JOIN kullanicilar k ON k.id = r.calisan_id
      WHERE r.id = $1 AND k.hastane_id = $2`,
    [req.params.id, req.kullanici.hastane_id]
  );
  if (!r || !r.belge_dosyasi) return res.status(404).json({ hata: 'Belge bulunamadı' });
  await islemKaydet(req.kullanici.id, 'belge_goruntuleme', `kayit #${req.params.id}`);
  res.sendFile(path.join(KLASOR, r.belge_dosyasi));
});

// Ortak yardımcı: kayıt bu hastaneye ait ve onay bekliyor mu?
async function bekleyenKayit(id, hastaneId) {
  const { rows: [r] } = await db.query(
    `SELECT r.* FROM bagisiklik_kayitlari r JOIN kullanicilar k ON k.id = r.calisan_id
      WHERE r.id = $1 AND k.hastane_id = $2 AND r.durum = 'onay_bekliyor'`,
    [id, hastaneId]
  );
  return r;
}

// Onayla: hekim, bu kayıttan sonra çalışanın o hastalığa karşı durumunu seçer.
// Örn. 3. doz Hepatit B + Anti-HBs 120 -> "bagisik"; 1 doz KKK -> "eksik"
router.post('/bagisiklik-kayitlari/:id/onayla', async (req, res) => {
  const yeniDurum = req.body.sonuc_durum;
  if (!['bagisik', 'eksik', 'bilinmiyor'].includes(yeniDurum)) {
    return res.status(400).json({ hata: 'Sonuç durumu seçilmeli' });
  }
  const r = await bekleyenKayit(req.params.id, req.kullanici.hastane_id);
  if (!r) return res.status(404).json({ hata: 'Onay bekleyen kayıt bulunamadı' });

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE bagisiklik_kayitlari SET durum = 'onaylandi', hekim_id = $1, karar_zamani = now() WHERE id = $2`,
      [req.kullanici.id, r.id]
    );
    // Çalışanın bağışıklık kartını güncelle (yoksa oluştur)
    await client.query(
      `INSERT INTO bagisiklik (calisan_id, hastalik, durum, doz_sayisi, antikor_degeri, onaylayan_hekim_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (calisan_id, hastalik) DO UPDATE SET
         durum = $3,
         doz_sayisi = CASE WHEN $7 = 'asi_dozu' THEN COALESCE(bagisiklik.doz_sayisi, 0) + 1 ELSE bagisiklik.doz_sayisi END,
         antikor_degeri = COALESCE($5, bagisiklik.antikor_degeri),
         onaylayan_hekim_id = $6, guncelleme = now()`,
      [r.calisan_id, r.hastalik, yeniDurum, r.kayit_turu === 'asi_dozu' ? 1 : null,
       r.antikor_degeri, req.kullanici.id, r.kayit_turu]
    );
    // Bu hastalık için açık bir aşı önerisi varsa ve artık bağışıksa öneriyi kapat
    if (yeniDurum === 'bagisik') {
      await client.query(
        `UPDATE asi_onerileri SET durum = 'tamamlandi'
          WHERE calisan_id = $1 AND hastalik = $2 AND durum = 'acik'`,
        [r.calisan_id, r.hastalik]
      );
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
  await islemKaydet(req.kullanici.id, 'bagisiklik_kaydi_onay', `kayit #${r.id}`);
  await bildirimGonder({
    kullaniciId: r.calisan_id, baslik: 'Kaydınız onaylandı',
    metin: `${HASTALIK_AD[r.hastalik]} kaydınız bağışıklama kartınıza işlendi.`,
  });
  res.json({ mesaj: 'Kayıt onaylandı, çalışanın kartı güncellendi' });
});

router.post('/bagisiklik-kayitlari/:id/reddet', async (req, res) => {
  const gerekce = String(req.body.gerekce || '').trim();
  if (!gerekce) return res.status(400).json({ hata: 'Ret gerekçesi yazılmalı' });
  const r = await bekleyenKayit(req.params.id, req.kullanici.hastane_id);
  if (!r) return res.status(404).json({ hata: 'Onay bekleyen kayıt bulunamadı' });
  await db.query(
    `UPDATE bagisiklik_kayitlari SET durum = 'reddedildi', hekim_id = $1, karar_zamani = now(), red_gerekcesi = $2
      WHERE id = $3`,
    [req.kullanici.id, gerekce, r.id]
  );
  await islemKaydet(req.kullanici.id, 'bagisiklik_kaydi_red', `kayit #${r.id}`);
  await bildirimGonder({
    kullaniciId: r.calisan_id, baslik: 'Kaydınız reddedildi',
    metin: `${HASTALIK_AD[r.hastalik]}: ${gerekce}`,
  });
  res.json({ mesaj: 'Kayıt reddedildi' });
});

// AKILLI ÖNERİ LİSTESİ: Sistem, bağışıklığı "bağışık" olmayan herkesi bulur.
// Hekim listeden seçip öneri gönderir; hekim onaylamadan çalışana hiçbir şey gitmez.
router.get('/eksik-bagisiklik', async (req, res) => {
  const { rows } = await db.query(
    `SELECT k.id AS calisan_id, k.ad_soyad, k.birim, h.hastalik,
            COALESCE(b.durum, 'bilinmiyor') AS durum, b.doz_sayisi, b.antikor_degeri
       FROM kullanicilar k
      CROSS JOIN unnest(ARRAY['hepatit_b','kizamik','kizamikcik','kabakulak','sucicegi']) AS h(hastalik)
       LEFT JOIN bagisiklik b ON b.calisan_id = k.id AND b.hastalik = h.hastalik
      WHERE k.hastane_id = $1 AND k.rol = 'calisan' AND k.aktif
        AND COALESCE(b.durum, 'bilinmiyor') <> 'bagisik'
        AND NOT EXISTS (SELECT 1 FROM asi_onerileri o
                         WHERE o.calisan_id = k.id AND o.hastalik = h.hastalik AND o.durum = 'acik')
      ORDER BY k.ad_soyad, h.hastalik`,
    [req.kullanici.hastane_id]
  );
  res.json(rows);
});

// Hekim aşı / antikor testi önerisini çalışana gönderir
router.post('/asi-onerisi', async (req, res) => {
  const { calisan_id, hastalik, oneri } = req.body;
  if (!oneri || !String(oneri).trim()) return res.status(400).json({ hata: 'Öneri metni yazılmalı' });
  const { rows: [k] } = await db.query(
    `SELECT id FROM kullanicilar WHERE id = $1 AND hastane_id = $2 AND rol = 'calisan'`,
    [calisan_id, req.kullanici.hastane_id]
  );
  if (!k) return res.status(404).json({ hata: 'Çalışan bulunamadı' });
  const { rows: [o] } = await db.query(
    `INSERT INTO asi_onerileri (calisan_id, hastalik, oneri, hekim_id) VALUES ($1,$2,$3,$4) RETURNING id`,
    [calisan_id, hastalik, String(oneri).trim(), req.kullanici.id]
  );
  await islemKaydet(req.kullanici.id, 'asi_onerisi', `oneri #${o.id}`);
  await bildirimGonder({
    kullaniciId: calisan_id, baslik: 'Hekiminizden aşı önerisi', sms: true,
    metin: `${HASTALIK_AD[hastalik] || hastalik}: ${String(oneri).trim()}`,
  });
  res.status(201).json({ mesaj: 'Öneri çalışana gönderildi', oneri_id: o.id });
});

module.exports = router;
