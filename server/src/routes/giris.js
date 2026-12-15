// Giriş: telefon + SMS kodu. Kayıt ekranı yoktur; kullanıcıyı İK/hekim ekler.
const router = require('express').Router();
const crypto = require('crypto');
const db = require('../db');
const { tokenUret, girisGerekli, islemKaydet } = require('../yetki');
const { sifreDogrula } = require('../sifre');

// 1) Telefon numarası gelir, 6 haneli kod üretilir.
// Çalışan: telefon + SMS kodu. Web paneli kullananlar (hekim, İK, yönetici): şifre + SMS kodu
// (iki adımlı doğrulama: bildiği şey = şifre, sahip olduğu şey = telefon).
router.post('/kod-iste', async (req, res) => {
  const telefon = String(req.body.telefon || '').replace(/\D/g, ''); // sadece rakamlar
  const { rows } = await db.query(
    'SELECT id, rol, sifre_hash FROM kullanicilar WHERE telefon = $1 AND aktif', [telefon]
  );
  // Güvenlik: numara kayıtlı olmasa / şifre yanlış olsa da aynı cevabı veririz (bilgi sızmasın)
  const cevap = { mesaj: 'Bilgiler doğruysa SMS kodu gönderildi' };
  if (rows.length === 0) return res.json(cevap);
  if (rows[0].rol !== 'calisan' && !sifreDogrula(req.body.sifre, rows[0].sifre_hash)) return res.json(cevap);

  const kod = String(crypto.randomInt(100000, 1000000));
  await db.query(
    `INSERT INTO sms_kodlari (telefon, kod, son_gecerlilik)
     VALUES ($1, $2, now() + interval '5 minutes')
     ON CONFLICT (telefon) DO UPDATE SET kod = $2, son_gecerlilik = now() + interval '5 minutes'`,
    [telefon, kod]
  );

  if (process.env.SMS_DENEME_MODU === 'true') {
    cevap.deneme_kodu = kod; // Geliştirme: SMS sağlayıcı bağlanana kadar kodu yanıtta göster
  } else {
    // TODO: SMS sağlayıcı API'si ile gönder
  }
  res.json(cevap);
});

// 2) Kod doğrulanır, token verilir. Rol veritabanından gelir; kullanıcı seçmez.
router.post('/dogrula', async (req, res) => {
  const telefon = String(req.body.telefon || '').replace(/\D/g, '');
  const kod = String(req.body.kod || '');

  const { rows } = await db.query(
    `SELECT 1 FROM sms_kodlari
      WHERE telefon = $1 AND kod = $2 AND son_gecerlilik > now()`,
    [telefon, kod]
  );
  if (rows.length === 0) return res.status(401).json({ hata: 'Kod hatalı veya süresi dolmuş' });

  await db.query('DELETE FROM sms_kodlari WHERE telefon = $1', [telefon]); // tek kullanımlık
  const { rows: [k] } = await db.query(
    'SELECT * FROM kullanicilar WHERE telefon = $1 AND aktif', [telefon]
  );
  await islemKaydet(k.id, 'giris');

  res.json({
    token: tokenUret(k),
    kullanici: { ad_soyad: k.ad_soyad, rol: k.rol, birim: k.birim, unvan: k.unvan },
    kvkk_onayi_gerekli: !k.kvkk_onay_zamani, // ilk girişte KVKK ekranı açılır
  });
});

// 3) İlk girişte KVKK açık rıza
router.post('/kvkk-onay', girisGerekli, async (req, res) => {
  await db.query('UPDATE kullanicilar SET kvkk_onay_zamani = now() WHERE id = $1', [req.kullanici.id]);
  await islemKaydet(req.kullanici.id, 'kvkk_onay');
  res.json({ mesaj: 'Onay kaydedildi' });
});

module.exports = router;
