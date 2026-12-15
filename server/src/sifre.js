// Şifreler veritabanında açık yazılmaz; "scrypt" ile özetlenip (hash) saklanır.
const crypto = require('crypto');

function sifreOzetle(sifre) {
  const tuz = crypto.randomBytes(16).toString('hex');           // her şifreye farklı rastgele "tuz"
  const ozet = crypto.scryptSync(sifre, tuz, 64).toString('hex');
  return `${tuz}:${ozet}`;
}

function sifreDogrula(sifre, kayitli) {
  if (!kayitli || !sifre) return false;
  const [tuz, ozet] = kayitli.split(':');
  const deneme = crypto.scryptSync(String(sifre), tuz, 64);
  return crypto.timingSafeEqual(deneme, Buffer.from(ozet, 'hex'));
}

module.exports = { sifreOzetle, sifreDogrula };
