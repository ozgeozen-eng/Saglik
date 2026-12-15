// Kimlik ve yetki: giriş yapmış kullanıcıyı tanır, rolüne göre izin verir.
const jwt = require('jsonwebtoken');
const db = require('./db');

// Giriş başarılı olunca kullanıcıya verilen "bilet" (token). 8 saat geçerli.
function tokenUret(kullanici) {
  return jwt.sign(
    { id: kullanici.id, rol: kullanici.rol, hastane_id: kullanici.hastane_id },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  );
}

// Her korumalı istekte çalışır: "Authorization: Bearer <token>" başlığını kontrol eder.
function girisGerekli(req, res, next) {
  const baslik = req.headers.authorization || '';
  const token = baslik.startsWith('Bearer ') ? baslik.slice(7) : null;
  if (!token) return res.status(401).json({ hata: 'Giriş yapmalısınız' });
  try {
    req.kullanici = jwt.verify(token, process.env.JWT_SECRET); // { id, rol, hastane_id }
    next();
  } catch {
    return res.status(401).json({ hata: 'Oturum süresi doldu, tekrar giriş yapın' });
  }
}

// Sadece belirtilen rollerin girebileceği yerler için. Örnek: rolGerekli('hekim')
function rolGerekli(...roller) {
  return (req, res, next) => {
    if (!roller.includes(req.kullanici.rol)) {
      return res.status(403).json({ hata: 'Bu işlem için yetkiniz yok' });
    }
    next();
  };
}

// KVKK işlem kaydı: kim ne yaptı?
async function islemKaydet(kullaniciId, islem, detay = null) {
  await db.query(
    'INSERT INTO islem_kaydi (kullanici_id, islem, detay) VALUES ($1, $2, $3)',
    [kullaniciId, islem, detay]
  );
}

module.exports = { tokenUret, girisGerekli, rolGerekli, islemKaydet };
