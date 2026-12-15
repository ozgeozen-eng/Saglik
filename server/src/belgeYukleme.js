// Aşı kartı / antikor sonucu fotoğraflarını sunucuya kaydeder.
// Dosyalar "server/yuklemeler" klasörüne rastgele bir adla konur (GitHub'a yüklenmez).
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

const KLASOR = path.join(__dirname, '..', 'yuklemeler');
fs.mkdirSync(KLASOR, { recursive: true });

const IZINLI = { 'image/jpeg': '.jpg', 'image/png': '.png', 'application/pdf': '.pdf' };

const yukle = multer({
  storage: multer.diskStorage({
    destination: KLASOR,
    // Gerçek dosya adını kullanmayız (içinde isim/TC olabilir); rastgele ad veririz
    filename: (req, dosya, cb) => cb(null, crypto.randomUUID() + IZINLI[dosya.mimetype]),
  }),
  limits: { fileSize: 5 * 1024 * 1024 }, // en fazla 5 MB
  fileFilter: (req, dosya, cb) => cb(null, Boolean(IZINLI[dosya.mimetype])), // sadece jpg, png, pdf
});

module.exports = { yukle, KLASOR };
