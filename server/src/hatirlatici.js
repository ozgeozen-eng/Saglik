// =============================================================
// HATIRLATICI: Sunucu açıkken saatte bir çalışır, zamanı gelenleri bildirir.
//  - Testten 2 gün önce çalışana hatırlatma (SMS + uygulama)
//  - Tarihi geçmiş ama yapılmamış test -> hekime "geciken takip" uyarısı
//  - Periyodik muayeneye 30 gün kala çalışana hatırlatma
// Her hatırlatmanın bir "anahtar"ı var; aynı şey iki kez gönderilmez.
// =============================================================
const db = require('./db');
const { bildirimGonder } = require('./bildirim');
const { sonrakiMuayene, muayeneDurumu } = require('./muayene');

// '2027-01-09' -> '9 Ocak 2027'
const trTarih = t => new Date(String(t).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

async function hatirlaticiCalistir() {
  let gonderilen = 0;

  // 1) Yaklaşan test (2 gün içinde)
  const { rows: yaklasan } = await db.query(
    `SELECT a.id, a.yapilacak, a.planlanan_tarih, b.calisan_id
       FROM takip_adimlari a JOIN temas_bildirimleri b ON b.id = a.bildirim_id
      WHERE b.durum = 'takipte' AND NOT a.tamamlandi
        AND a.planlanan_tarih BETWEEN current_date AND current_date + 2`
  );
  for (const a of yaklasan) {
    if (await bildirimGonder({
      kullaniciId: a.calisan_id, baslik: 'Test hatırlatması', sms: true,
      metin: `${a.yapilacak} · ${trTarih(a.planlanan_tarih)}`, anahtar: `adim-${a.id}-hatirlatma`,
    })) gonderilen++;
  }

  // 2) Geciken test -> hekime
  const { rows: geciken } = await db.query(
    `SELECT a.id, a.yapilacak, a.planlanan_tarih, k.ad_soyad, k.hastane_id
       FROM takip_adimlari a JOIN temas_bildirimleri b ON b.id = a.bildirim_id
       JOIN kullanicilar k ON k.id = b.calisan_id
      WHERE b.durum = 'takipte' AND NOT a.tamamlandi AND a.planlanan_tarih < current_date`
  );
  const { rows: hekimler } = await db.query("SELECT id, hastane_id FROM kullanicilar WHERE rol = 'hekim' AND aktif");
  for (const a of geciken) {
    for (const h of hekimler.filter(x => x.hastane_id === a.hastane_id)) {
      if (await bildirimGonder({
        kullaniciId: h.id, baslik: 'Geciken takip', acil: true,
        metin: `${a.ad_soyad}: ${a.yapilacak} (${trTarih(a.planlanan_tarih)})`, anahtar: `adim-${a.id}-gecikme-h${h.id}`,
      })) gonderilen++;
    }
  }

  // 3) Periyodik muayene (30 gün kala)
  const { rows: calisanlar } = await db.query(
    `SELECT k.id, h.tehlike_sinifi, max(m.tarih) AS son
       FROM kullanicilar k JOIN hastaneler h ON h.id = k.hastane_id
       LEFT JOIN muayeneler m ON m.calisan_id = k.id
      WHERE k.rol = 'calisan' AND k.aktif GROUP BY k.id, h.tehlike_sinifi`
  );
  for (const c of calisanlar) {
    const sonraki = sonrakiMuayene(c.son, c.tehlike_sinifi);
    if (muayeneDurumu(sonraki) === 'yaklasiyor') {
      if (await bildirimGonder({
        kullaniciId: c.id, baslik: 'Periyodik muayene yaklaşıyor', sms: true,
        metin: `Muayene tarihiniz: ${trTarih(sonraki)}. İş yeri hekimliğinden randevu alın.`, anahtar: `muayene-${c.id}-${sonraki}`,
      })) gonderilen++;
    }
  }
  return gonderilen;
}

module.exports = { hatirlaticiCalistir };
