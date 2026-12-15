// Periyodik muayene aralığı İSG mevzuatındaki tehlike sınıfına göre:
// çok tehlikeli: yılda bir, tehlikeli: 3 yılda bir, az tehlikeli: 5 yılda bir.
// Hastaneler (NACE 86.10) "çok tehlikeli" sınıftadır.
const ARALIK_YIL = { cok_tehlikeli: 1, tehlikeli: 3, az_tehlikeli: 5 };

// sonrakiMuayene('2026-01-14', 'cok_tehlikeli') -> '2027-01-14'
function sonrakiMuayene(sonTarih, tehlikeSinifi) {
  if (!sonTarih) return null; // hiç muayene kaydı yoksa: hemen yapılmalı
  const d = new Date(String(sonTarih).slice(0, 10) + 'T00:00:00Z');
  d.setUTCFullYear(d.getUTCFullYear() + ARALIK_YIL[tehlikeSinifi]);
  return d.toISOString().slice(0, 10);
}

// 'gecikmis' | 'yaklasiyor' (30 gün içinde) | 'guncel' | 'kayit_yok'
function muayeneDurumu(sonraki, bugun = new Date().toISOString().slice(0, 10)) {
  if (!sonraki) return 'kayit_yok';
  if (sonraki < bugun) return 'gecikmis';
  const otuzGunSonra = new Date(bugun + 'T00:00:00Z');
  otuzGunSonra.setUTCDate(otuzGunSonra.getUTCDate() + 30);
  return sonraki <= otuzGunSonra.toISOString().slice(0, 10) ? 'yaklasiyor' : 'guncel';
}

module.exports = { ARALIK_YIL, sonrakiMuayene, muayeneDurumu };
