// İnsan kaynakları uç noktaları. İK SAĞLIK VERİSİ GÖREMEZ:
// buradaki hiçbir sorgu bagisiklik, temas_bildirimleri, takip_adimlari veya muayeneler tablosuna dokunmaz.
const router = require('express').Router();
const multer = require('multer');
const readXlsx = require('read-excel-file/node');
const db = require('../db');
const { girisGerekli, rolGerekli, islemKaydet } = require('../yetki');
const { sifreOzetle } = require('../sifre');
const { smsGonder } = require('../bildirim');

router.use(girisGerekli, rolGerekli('ik', 'hekim'));

const ROLLER = ['calisan', 'hekim', 'ik', 'yonetici'];
const excelYukle = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

// Telefonu 11 haneye çevir: "532 123 45 67" veya Excel'in sildiği baştaki 0 -> "05321234567"
function telefonDuzelt(deger) {
  let t = String(deger ?? '').replace(/\D/g, '');
  if (t.length === 10 && t.startsWith('5')) t = '0' + t;
  return t;
}

async function davetGonder(telefon) {
  await smsGonder(telefon, 'Dijital Nabız hesabınız açıldı. Telefon numaranızla giriş yapabilirsiniz.');
}

// Personel listesi (sadece kimlik ve görev bilgisi)
router.get('/personel', async (req, res) => {
  const { rows } = await db.query(
    `SELECT id, ad_soyad, telefon, unvan, birim, rol, aktif,
            kvkk_onay_zamani IS NOT NULL AS giris_yapti
       FROM kullanicilar WHERE hastane_id = $1 ORDER BY aktif DESC, ad_soyad`,
    [req.kullanici.hastane_id]
  );
  res.json(rows);
});

// Tek kişi ekle. Hekim / İK / yönetici için şifre zorunlu (web girişi şifre + SMS).
router.post('/personel', async (req, res) => {
  const { ad_soyad, unvan, birim, rol, sifre } = req.body;
  const telefon = telefonDuzelt(req.body.telefon);
  if (!String(ad_soyad || '').trim() || telefon.length !== 11) {
    return res.status(400).json({ hata: 'Ad soyad ve 11 haneli telefon zorunlu' });
  }
  if (!ROLLER.includes(rol)) return res.status(400).json({ hata: 'Geçersiz rol' });
  if (rol !== 'calisan' && String(sifre || '').length < 8) {
    return res.status(400).json({ hata: 'Web paneli kullanacak kişi için en az 8 karakterli şifre belirleyin' });
  }
  try {
    const { rows: [yeni] } = await db.query(
      `INSERT INTO kullanicilar (hastane_id, ad_soyad, telefon, unvan, birim, rol, sifre_hash, ise_giris)
       VALUES ($1,$2,$3,$4,$5,$6,$7,current_date) RETURNING id, ad_soyad, rol`,
      [req.kullanici.hastane_id, ad_soyad.trim(), telefon, unvan || null, birim || null, rol,
       rol === 'calisan' ? null : sifreOzetle(sifre)]
    );
    await islemKaydet(req.kullanici.id, 'personel_ekle', `kullanici #${yeni.id}`);
    await davetGonder(telefon);
    res.status(201).json(yeni);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ hata: 'Bu telefon zaten kayıtlı' });
    throw e;
  }
});

// Excel ile toplu yükleme. ?onizle=1 ise sadece kontrol edip sonucu gösterir, kaydetmez.
// Sütunlar: Ad Soyad | Telefon | Unvan | Birim  (Excel'den eklenen herkes "çalışan" rolündedir)
router.post('/personel/toplu', excelYukle.single('dosya'), async (req, res) => {
  if (!req.file) return res.status(400).json({ hata: 'Excel dosyası seçilmeli' });
  let satirlar;
  try {
    const sayfalar = await readXlsx(req.file.buffer);
    satirlar = sayfalar[0].data.slice(1); // ilk satır başlık
  } catch {
    return res.status(400).json({ hata: 'Dosya okunamadı. Şablondaki gibi .xlsx dosyası yükleyin' });
  }

  const { rows: kayitli } = await db.query('SELECT telefon FROM kullanicilar');
  const kayitliTel = new Set(kayitli.map(r => r.telefon));
  const dosyadaGorulen = new Set();

  const sonuc = satirlar
    .filter(s => s.some(h => h !== null && String(h).trim() !== '')) // boş satırları atla
    .map((s, i) => {
      const kisi = {
        satir: i + 2, ad_soyad: String(s[0] ?? '').trim(), telefon: telefonDuzelt(s[1]),
        unvan: String(s[2] ?? '').trim(), birim: String(s[3] ?? '').trim(),
      };
      if (!kisi.ad_soyad) kisi.hata = 'Ad soyad boş';
      else if (kisi.telefon.length !== 11) kisi.hata = 'Telefon 11 haneli değil';
      else if (kayitliTel.has(kisi.telefon)) kisi.hata = 'Bu telefon zaten kayıtlı';
      else if (dosyadaGorulen.has(kisi.telefon)) kisi.hata = 'Dosyada iki kez yazılmış';
      dosyadaGorulen.add(kisi.telefon);
      return kisi;
    });

  const gecerli = sonuc.filter(k => !k.hata);
  if (req.query.onizle) return res.json({ satirlar: sonuc, eklenecek: gecerli.length });

  for (const k of gecerli) {
    await db.query(
      `INSERT INTO kullanicilar (hastane_id, ad_soyad, telefon, unvan, birim, rol, ise_giris)
       VALUES ($1,$2,$3,$4,$5,'calisan',current_date)`,
      [req.kullanici.hastane_id, k.ad_soyad, k.telefon, k.unvan || null, k.birim || null]
    );
    await davetGonder(k.telefon);
  }
  await islemKaydet(req.kullanici.id, 'personel_toplu_ekle', `${gecerli.length} kişi`);
  res.status(201).json({ eklenen: gecerli.length, hatali: sonuc.filter(k => k.hata) });
});

// Görev bilgisi güncelle (birim değişikliği, unvan, rol)
router.put('/personel/:id', async (req, res) => {
  const { unvan, birim, rol } = req.body;
  if (!ROLLER.includes(rol)) return res.status(400).json({ hata: 'Geçersiz rol' });
  const { rows: [eski] } = await db.query(
    'SELECT rol, sifre_hash FROM kullanicilar WHERE id = $1 AND hastane_id = $2',
    [req.params.id, req.kullanici.hastane_id]
  );
  if (!eski) return res.status(404).json({ hata: 'Personel bulunamadı' });
  if (rol !== 'calisan' && !eski.sifre_hash) {
    return res.status(400).json({ hata: 'Web paneli rolü vermek için kişiyi şifresiyle yeniden ekleyin' });
  }
  await db.query(
    'UPDATE kullanicilar SET unvan = $1, birim = $2, rol = $3 WHERE id = $4',
    [unvan || null, birim || null, rol, req.params.id]
  );
  await islemKaydet(req.kullanici.id, 'personel_guncelle', `kullanici #${req.params.id}`);
  res.json({ mesaj: 'Bilgiler güncellendi' });
});

// İşten ayrılan personeli pasifleştir (sağlık kaydı silinmez, hekim tarafında saklanır)
async function aktiflikDegistir(req, res, aktif) {
  if (Number(req.params.id) === req.kullanici.id) return res.status(400).json({ hata: 'Kendi hesabınızı değiştiremezsiniz' });
  const { rowCount } = await db.query(
    'UPDATE kullanicilar SET aktif = $1 WHERE id = $2 AND hastane_id = $3',
    [aktif, req.params.id, req.kullanici.hastane_id]
  );
  if (!rowCount) return res.status(404).json({ hata: 'Personel bulunamadı' });
  await islemKaydet(req.kullanici.id, aktif ? 'personel_aktif' : 'personel_pasif', `kullanici #${req.params.id}`);
  res.json({ mesaj: aktif ? 'Hesap yeniden açıldı' : 'Hesap pasifleştirildi' });
}
router.post('/personel/:id/pasiflestir', (req, res) => aktiflikDegistir(req, res, false));
router.post('/personel/:id/aktiflestir', (req, res) => aktiflikDegistir(req, res, true));

module.exports = router;
