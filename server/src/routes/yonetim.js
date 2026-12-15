// Hastane yönetimi: SADECE ANONİM istatistik. Hiçbir yanıtta kişi adı, telefon veya kişiye ait satır yoktur.
const router = require('express').Router();
const db = require('../db');
const { girisGerekli, rolGerekli, islemKaydet } = require('../yetki');
const { sonrakiMuayene, muayeneDurumu } = require('../muayene');

router.use(girisGerekli, rolGerekli('yonetici'));

// 5'ten az kişi/olay içeren gruplar ayrı gösterilmez ("Diğer birimler"de toplanır),
// böylece küçük bir birimde kimin temas yaşadığı tahmin edilemez.
const EN_AZ_GRUP = 5;

async function istatistikHesapla(h) {
  const tek = async (sql) => (await db.query(sql, [h])).rows[0];
  const son12Ay = "b.olay_zamani > now() - interval '12 months'";

  const genel = await tek(
    `SELECT count(*)::int AS toplam_temas,
            count(*) FILTER (WHERE b.durum = 'takipte' OR b.durum = 'plan_onayi_bekliyor')::int AS devam_eden,
            count(*) FILTER (WHERE b.durum = 'tamamlandi')::int AS tamamlanan,
            round(avg(EXTRACT(EPOCH FROM (b.karar_zamani - b.olusturma)) / 3600)
                  FILTER (WHERE b.karar_zamani IS NOT NULL)::numeric, 1)::float AS ort_hekim_karar_saat,
            count(*) FILTER (WHERE b.eldiven_vardi)::int AS eldivenli
       FROM temas_bildirimleri b JOIN kullanicilar k ON k.id = b.calisan_id
      WHERE k.hastane_id = $1 AND ${son12Ay}`
  );

  // Zamanında yapılan testler: tarihi geçmiş adımların kaçı yapılmış?
  const testler = await tek(
    `SELECT count(*)::int AS tarihi_gelen,
            count(*) FILTER (WHERE a.tamamlandi)::int AS yapilan
       FROM takip_adimlari a JOIN temas_bildirimleri b ON b.id = a.bildirim_id
       JOIN kullanicilar k ON k.id = b.calisan_id
      WHERE k.hastane_id = $1 AND a.planlanan_tarih < current_date AND b.durum <> 'reddedildi'`
  );

  const { rows: birimHam } = await db.query(
    `SELECT k.birim, count(*)::int AS sayi FROM temas_bildirimleri b JOIN kullanicilar k ON k.id = b.calisan_id
      WHERE k.hastane_id = $1 AND ${son12Ay} GROUP BY k.birim ORDER BY sayi DESC`, [h]
  );
  const birimler = birimHam.filter(b => b.sayi >= EN_AZ_GRUP);
  const diger = birimHam.filter(b => b.sayi < EN_AZ_GRUP).reduce((t, b) => t + b.sayi, 0);
  if (diger > 0) birimler.push({ birim: 'Diğer birimler', sayi: diger });

  const { rows: turler } = await db.query(
    `SELECT b.temas_turu, count(*)::int AS sayi FROM temas_bildirimleri b JOIN kullanicilar k ON k.id = b.calisan_id
      WHERE k.hastane_id = $1 AND ${son12Ay} GROUP BY 1 ORDER BY 2 DESC`, [h]
  );

  const { rows: aylik } = await db.query(
    `SELECT to_char(ay, 'YYYY-MM') AS ay, COALESCE(sayi, 0)::int AS sayi
       FROM generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') ay
       LEFT JOIN (SELECT date_trunc('month', b.olay_zamani) AS a, count(*) AS sayi
                    FROM temas_bildirimleri b JOIN kullanicilar k ON k.id = b.calisan_id
                   WHERE k.hastane_id = $1 GROUP BY 1) t ON t.a = ay
      ORDER BY ay`, [h]
  );

  // Bağışıklık oranı: aktif çalışanların yüzde kaçı bağışık (kaydı olmayan = bağışık değil)
  const { rows: bagisiklik } = await db.query(
    `SELECT x.hastalik, count(*)::int AS calisan,
            count(*) FILTER (WHERE b.durum = 'bagisik')::int AS bagisik
       FROM kullanicilar k
      CROSS JOIN unnest(ARRAY['hepatit_b','kizamik','kizamikcik','kabakulak','sucicegi']) WITH ORDINALITY x(hastalik, sira)
       LEFT JOIN bagisiklik b ON b.calisan_id = k.id AND b.hastalik = x.hastalik
      WHERE k.hastane_id = $1 AND k.rol = 'calisan' AND k.aktif
      GROUP BY x.hastalik, x.sira ORDER BY x.sira`, [h]
  );

  const { rows: muayeneHam } = await db.query(
    `SELECT max(m.tarih) AS son, hs.tehlike_sinifi FROM kullanicilar k
       JOIN hastaneler hs ON hs.id = k.hastane_id LEFT JOIN muayeneler m ON m.calisan_id = k.id
      WHERE k.hastane_id = $1 AND k.rol = 'calisan' AND k.aktif GROUP BY k.id, hs.tehlike_sinifi`, [h]
  );
  const muayeneGuncel = muayeneHam.filter(m =>
    ['guncel', 'yaklasiyor'].includes(muayeneDurumu(sonrakiMuayene(m.son, m.tehlike_sinifi)))).length;

  return {
    genel, testler, birimler, turler, aylik,
    bagisiklik: bagisiklik.filter(b => b.calisan >= EN_AZ_GRUP),
    muayene: { calisan: muayeneHam.length, guncel: muayeneGuncel },
    en_az_grup: EN_AZ_GRUP,
  };
}

router.get('/istatistik', async (req, res) => {
  res.json(await istatistikHesapla(req.kullanici.hastane_id));
});

// Denetim raporu: aynı anonim veriler + hastane bilgisi (yazdırılabilir rapor için)
router.get('/rapor', async (req, res) => {
  const { rows: [hastane] } = await db.query('SELECT ad, tehlike_sinifi FROM hastaneler WHERE id = $1', [req.kullanici.hastane_id]);
  await islemKaydet(req.kullanici.id, 'denetim_raporu');
  res.json({ hastane, hazirlanma: new Date().toISOString(), ...(await istatistikHesapla(req.kullanici.hastane_id)) });
});

module.exports = router;
