// =============================================================
// BİLDİRİM SERVİSİ
// Her bildirim uygulama içine kaydedilir; önemli olanlar SMS ile de gider.
// SMS sağlayıcısı bağlanana kadar (SMS_DENEME_MODU=true) SMS'ler sunucu
// penceresine yazılır. Gerçek sağlayıcı için sadece smsGonder() değişir.
// =============================================================
const db = require('./db');

async function smsGonder(telefon, metin) {
  if (process.env.SMS_DENEME_MODU === 'true') {
    if (process.env.NODE_ENV !== 'test') console.log(`[SMS deneme] ${telefon}: ${metin}`);
    return;
  }
  // TODO: SMS sağlayıcı API çağrısı (ör. Netgsm, İleti Merkezi)
}

// anahtar: aynı hatırlatmanın iki kez gitmesini engeller (ör. "adim-15-hatirlatma")
async function bildirimGonder({ kullaniciId, baslik, metin, acil = false, sms = false, anahtar = null }) {
  const { rowCount } = await db.query(
    `INSERT INTO bildirimler (kullanici_id, baslik, metin, acil, sms, anahtar)
     VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (anahtar) DO NOTHING`,
    [kullaniciId, baslik, metin, acil, sms, anahtar]
  );
  if (rowCount && sms) {
    const { rows: [k] } = await db.query('SELECT telefon FROM kullanicilar WHERE id = $1', [kullaniciId]);
    await smsGonder(k.telefon, `${baslik}: ${metin}`);
  }
  return rowCount > 0; // false: bu anahtarla daha önce gönderilmiş
}

// Hastanedeki tüm aktif iş yeri hekimlerine
async function hekimlereBildir(hastaneId, bilgi) {
  const { rows } = await db.query(
    "SELECT id FROM kullanicilar WHERE hastane_id = $1 AND rol = 'hekim' AND aktif", [hastaneId]
  );
  for (const h of rows) {
    await bildirimGonder({ ...bilgi, kullaniciId: h.id, anahtar: bilgi.anahtar ? `${bilgi.anahtar}-h${h.id}` : null });
  }
}

module.exports = { bildirimGonder, hekimlereBildir, smsGonder };
