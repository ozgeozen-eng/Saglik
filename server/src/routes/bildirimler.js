// Her rolün kendi bildirimleri (zil simgesi / Bildirim sekmesi)
const router = require('express').Router();
const db = require('../db');
const { girisGerekli } = require('../yetki');

router.use(girisGerekli);

router.get('/', async (req, res) => {
  const { rows } = await db.query(
    `SELECT id, baslik, metin, acil, okundu, olusturma FROM bildirimler
      WHERE kullanici_id = $1 ORDER BY olusturma DESC LIMIT 50`, [req.kullanici.id]
  );
  res.json({ okunmamis: rows.filter(b => !b.okundu).length, bildirimler: rows });
});

router.post('/okundu', async (req, res) => {
  await db.query('UPDATE bildirimler SET okundu = TRUE WHERE kullanici_id = $1', [req.kullanici.id]);
  res.json({ mesaj: 'Tümü okundu' });
});

module.exports = router;
