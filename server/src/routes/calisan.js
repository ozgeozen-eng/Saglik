// Çalışan (mobil uygulama) uç noktaları
const router = require('express').Router();
const db = require('../db');
const { girisGerekli, rolGerekli, islemKaydet } = require('../yetki');
const { takipPlaniOner } = require('../kuralMotoru');
const { hekimlereBildir } = require('../bildirim');
const { sonrakiMuayene, muayeneDurumu } = require('../muayene');
const ilkYardim = require('../ilkYardim');
const path = require('path');
const { yukle, KLASOR } = require('../belgeYukleme');

router.use(girisGerekli, rolGerekli('calisan'));

// Periyodik muayene: son muayene + tehlike sınıfına göre sonraki tarih
async function muayeneBilgisi(calisanId) {
  const { rows: [m] } = await db.query(
    `SELECT max(m.tarih) AS son, h.tehlike_sinifi
       FROM kullanicilar k JOIN hastaneler h ON h.id = k.hastane_id
       LEFT JOIN muayeneler m ON m.calisan_id = k.id
      WHERE k.id = $1 GROUP BY h.tehlike_sinifi`, [calisanId]
  );
  const sonraki = sonrakiMuayene(m.son, m.tehlike_sinifi);
  return { son: m.son, sonraki, durum: muayeneDurumu(sonraki) };
}

const TEMAS_TURLERI = ['igne_kesici', 'sicrama', 'yarali_deri', 'solunum'];
const SOLUNUM_HASTALIKLARI = ['kizamik', 'kizamikcik', 'sucicegi'];
const HASTALIKLAR = ['hepatit_b', 'kizamik', 'kizamikcik', 'kabakulak', 'sucicegi'];

// Sağlık kartım: bağışıklık durumu + aktif takipler + yaklaşan adımlar
router.get('/saglik-kartim', async (req, res) => {
  const id = req.kullanici.id;

  const { rows: [ben] } = await db.query(
    'SELECT ad_soyad, unvan, birim FROM kullanicilar WHERE id = $1', [id]
  );
  const { rows: bagisiklik } = await db.query(
    `SELECT hastalik, durum, doz_sayisi, antikor_degeri
       FROM bagisiklik WHERE calisan_id = $1
      ORDER BY array_position(ARRAY['hepatit_b','kizamik','kizamikcik','kabakulak','sucicegi'], hastalik)`, [id]
  );
  const { rows: takipler } = await db.query(
    `SELECT id, temas_turu, hastalik, olay_zamani, durum
       FROM temas_bildirimleri
      WHERE calisan_id = $1 AND durum IN ('plan_onayi_bekliyor','takipte')
      ORDER BY olay_zamani DESC`, [id]
  );
  // Sadece hekimin onayladığı planların adımları çalışana görünür
  const { rows: yaklasan } = await db.query(
    `SELECT a.yapilacak, a.planlanan_tarih
       FROM takip_adimlari a JOIN temas_bildirimleri b ON b.id = a.bildirim_id
      WHERE b.calisan_id = $1 AND b.durum = 'takipte' AND NOT a.tamamlandi
      ORDER BY a.planlanan_tarih LIMIT 5`, [id]
  );

  const muayene = await muayeneBilgisi(id);
  res.json({ ben, bagisiklik, takipler, yaklasan, muayene });
});

// Temas türüne göre ilk yardım adımları (form doldurulmadan önce gösterilir)
router.get('/ilk-yardim/:tur', (req, res) => {
  const adimlar = ilkYardim[req.params.tur];
  if (!adimlar) return res.status(400).json({ hata: 'Geçersiz temas türü' });
  res.json({ adimlar });
});

// Riskli temas bildir
router.post('/temas', async (req, res) => {
  const b = req.body;
  if (!TEMAS_TURLERI.includes(b.temas_turu)) {
    return res.status(400).json({ hata: 'Temas türü seçilmeli' });
  }
  if (b.temas_turu === 'solunum' && !SOLUNUM_HASTALIKLARI.includes(b.hastalik)) {
    return res.status(400).json({ hata: 'Solunum temasında hastalık seçilmeli' });
  }
  const olayZamani = b.olay_zamani || new Date().toISOString();

  // Kural motoru önerilen planı hazırlar (hekim onayına kadar çalışan görmez)
  const plan = await takipPlaniOner({
    hastaneId: req.kullanici.hastane_id,
    calisanId: req.kullanici.id,
    temasTuru: b.temas_turu,
    hastalik: b.hastalik,
    olayZamani,
  });

  // Bildirim + plan adımlarını tek işlemde (transaction) kaydet: ya hepsi ya hiçbiri
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [bildirim] } = await client.query(
      `INSERT INTO temas_bildirimleri
         (calisan_id, temas_turu, hastalik, olay_zamani, birim, ne_yaparken,
          kaynak_hasta_biliniyor, eldiven_vardi, acil)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, durum, acil`,
      [req.kullanici.id, b.temas_turu, b.hastalik || null, olayZamani, b.birim || null,
       b.ne_yaparken || null, b.kaynak_hasta_biliniyor ?? null, b.eldiven_vardi ?? null, plan.acil]
    );
    for (const a of plan.adimlar) {
      await client.query(
        `INSERT INTO takip_adimlari (bildirim_id, yapilacak, planlanan_tarih, acil)
         VALUES ($1, $2, $3, $4)`,
        [bildirim.id, a.yapilacak, a.planlanan_tarih, a.acil]
      );
    }
    await client.query('COMMIT');
    await islemKaydet(req.kullanici.id, 'temas_bildirimi', `bildirim #${bildirim.id}`);

    // Bildirim servisi: hekime anında uygulama bildirimi + SMS
    const { rows: [ben] } = await db.query('SELECT ad_soyad FROM kullanicilar WHERE id = $1', [req.kullanici.id]);
    await hekimlereBildir(req.kullanici.hastane_id, {
      baslik: plan.acil ? 'ACİL riskli temas bildirimi' : 'Yeni riskli temas bildirimi',
      metin: `${ben.ad_soyad} · ${b.birim || ''} · takip planı onayınızı bekliyor`,
      acil: plan.acil, sms: true,
    });
    res.status(201).json({
      mesaj: 'Bildiriminiz hekime iletildi',
      bildirim_id: bildirim.id,
      durum: bildirim.durum,
    });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});

// Takiplerim: tüm temas bildirimlerim ve her birinin adımları
router.get('/takiplerim', async (req, res) => {
  const { rows: bildirimler } = await db.query(
    `SELECT id, temas_turu, hastalik, olay_zamani, durum, red_gerekcesi
       FROM temas_bildirimleri WHERE calisan_id = $1 ORDER BY olay_zamani DESC`,
    [req.kullanici.id]
  );
  // Adımlar sadece hekim onayladıysa (takipte / tamamlandı) gösterilir
  const { rows: adimlar } = await db.query(
    `SELECT a.bildirim_id, a.yapilacak, a.planlanan_tarih, a.tamamlandi
       FROM takip_adimlari a JOIN temas_bildirimleri b ON b.id = a.bildirim_id
      WHERE b.calisan_id = $1 AND b.durum IN ('takipte','tamamlandi')
      ORDER BY a.planlanan_tarih`,
    [req.kullanici.id]
  );
  const muayene = await muayeneBilgisi(req.kullanici.id);
  res.json({
    takipler: bildirimler.map(b => ({ ...b, adimlar: adimlar.filter(a => a.bildirim_id === b.id) })),
    muayene,
  });
});

// ---------------- AŞI / BAĞIŞIKLAMA TAKİBİ ----------------

// Bağışıklama ekranı: 5 hastalığın durumu + gönderdiğim kayıtlar + hekimin önerileri
router.get('/bagisiklik', async (req, res) => {
  const id = req.kullanici.id;
  const { rows: mevcut } = await db.query(
    'SELECT hastalik, durum, doz_sayisi, antikor_degeri FROM bagisiklik WHERE calisan_id = $1', [id]
  );
  // Kaydı hiç olmayan hastalık "bilinmiyor" sayılır
  const durumlar = HASTALIKLAR.map(h =>
    mevcut.find(m => m.hastalik === h) || { hastalik: h, durum: 'bilinmiyor', doz_sayisi: null, antikor_degeri: null }
  );
  const { rows: kayitlar } = await db.query(
    `SELECT id, hastalik, kayit_turu, tarih, antikor_degeri, durum, red_gerekcesi,
            belge_dosyasi IS NOT NULL AS belge_var
       FROM bagisiklik_kayitlari WHERE calisan_id = $1 ORDER BY olusturma DESC`, [id]
  );
  const { rows: oneriler } = await db.query(
    `SELECT o.id, o.hastalik, o.oneri, o.olusturma, k.ad_soyad AS hekim
       FROM asi_onerileri o JOIN kullanicilar k ON k.id = o.hekim_id
      WHERE o.calisan_id = $1 AND o.durum = 'acik' ORDER BY o.olusturma DESC`, [id]
  );
  res.json({ durumlar, kayitlar, oneriler });
});

// Aşı dozu veya antikor sonucu ekle (fotoğraf isteğe bağlı). Hekim onayına gider.
router.post('/bagisiklik-kaydi', yukle.single('belge'), async (req, res) => {
  const { hastalik, kayit_turu, tarih, antikor_degeri } = req.body;
  if (!HASTALIKLAR.includes(hastalik)) return res.status(400).json({ hata: 'Hastalık seçilmeli' });
  if (!['asi_dozu', 'antikor'].includes(kayit_turu)) return res.status(400).json({ hata: 'Kayıt türü seçilmeli' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih || '')) return res.status(400).json({ hata: 'Tarih girilmeli' });
  if (kayit_turu === 'antikor' && (antikor_degeri === undefined || antikor_degeri === '')) {
    return res.status(400).json({ hata: 'Antikor sonucunda değer girilmeli' });
  }
  const { rows: [k] } = await db.query(
    `INSERT INTO bagisiklik_kayitlari (calisan_id, hastalik, kayit_turu, tarih, antikor_degeri, belge_dosyasi)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, durum`,
    [req.kullanici.id, hastalik, kayit_turu, tarih,
     kayit_turu === 'antikor' ? Number(antikor_degeri) : null, req.file ? req.file.filename : null]
  );
  await islemKaydet(req.kullanici.id, 'bagisiklik_kaydi_ekle', `kayit #${k.id}`);
  res.status(201).json({ mesaj: 'Kaydınız hekim onayına gönderildi', kayit_id: k.id, durum: k.durum });
});

// Kendi yüklediğim belgeyi görüntüle (başkasınınkini göremez)
router.get('/belge/:id', async (req, res) => {
  const { rows: [k] } = await db.query(
    'SELECT belge_dosyasi FROM bagisiklik_kayitlari WHERE id = $1 AND calisan_id = $2',
    [req.params.id, req.kullanici.id]
  );
  if (!k || !k.belge_dosyasi) return res.status(404).json({ hata: 'Belge bulunamadı' });
  res.sendFile(path.join(KLASOR, k.belge_dosyasi));
});

module.exports = router;
