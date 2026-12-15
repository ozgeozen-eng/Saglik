// =============================================================
// KURAL MOTORU
// Bir temas bildirimi geldiğinde, kural tablosuna ve çalışanın bağışıklık
// durumuna bakarak ÖNERİLEN takip planını üretir. Plan, hekim onaylayana
// kadar "öneri" olarak kalır; çalışana gönderilmez.
// =============================================================
const db = require('./db');

// İğne, sıçrama ve yaralı deri aynı takibe (kan yoluyla) gider.
function temasGrubu(temasTuru) {
  return temasTuru === 'solunum' ? 'solunum' : 'kan';
}

// Tarihe gün ekler: gunEkle('2026-12-14', 30) -> '2027-01-13'
function gunEkle(tarih, gun) {
  const d = new Date(tarih + 'T00:00:00Z'); // UTC kullan: saat dilimi kaymasın
  d.setUTCDate(d.getUTCDate() + gun);
  return d.toISOString().slice(0, 10);
}

// Bir kuralın koşulu bu çalışan için geçerli mi?
function kosulSaglaniyor(kosul, { bagisikliklar, hastalik }) {
  if (kosul === 'her_durumda') return true;

  if (kosul === 'hepatit_b_bagisik_degil') {
    return bagisikliklar.hepatit_b !== 'bagisik';
  }
  if (kosul === 'bagisiklik_yok') {
    // Solunum temasında: o hastalığa karşı bağışıklık kaydı yoksa veya bilinmiyorsa
    return bagisikliklar[hastalik] !== 'bagisik';
  }
  return false; // tanınmayan koşul: güvenli taraf, uygulanmaz
}

async function takipPlaniOner({ hastaneId, calisanId, temasTuru, hastalik, olayZamani }) {
  const grup = temasGrubu(temasTuru);

  const { rows: kurallar } = await db.query(
    `SELECT * FROM kurallar
      WHERE hastane_id = $1 AND temas_grubu = $2 AND aktif
      ORDER BY kac_gun_sonra, id`,
    [hastaneId, grup]
  );

  // Çalışanın bağışıklıklarını { hepatit_b: 'bagisik', kizamik: 'eksik', ... } yap
  const { rows } = await db.query(
    'SELECT hastalik, durum FROM bagisiklik WHERE calisan_id = $1',
    [calisanId]
  );
  const bagisikliklar = Object.fromEntries(rows.map(r => [r.hastalik, r.durum]));

  const baslangic = olayZamani.slice(0, 10);
  const adimlar = kurallar
    .filter(k => kosulSaglaniyor(k.kosul, { bagisikliklar, hastalik }))
    .map(k => ({
      yapilacak: k.yapilacak,
      planlanan_tarih: gunEkle(baslangic, k.kac_gun_sonra),
      acil: k.acil,
    }));

  return {
    adimlar,
    acil: adimlar.some(a => a.acil), // acil adım varsa bildirim hekimde en üstte görünür
  };
}

module.exports = { takipPlaniOner, temasGrubu, gunEkle, kosulSaglaniyor };
