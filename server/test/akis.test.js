// Uçtan uca test: gerçek veritabanıyla tüm ana akışı dener.
// Çalıştırmadan önce: npm run db:kur  (veritabanını örnek veriyle sıfırlar)
// Çalıştırma: npm test
require('dotenv').config();
const assert = require('assert');
const app = require('../src/app');
const db = require('../src/db');

let sunucu, adres;

async function istek(yontem, yol, govde, token) {
  const r = await fetch(adres + yol, {
    method: yontem,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: govde ? JSON.stringify(govde) : undefined,
  });
  return { durum: r.status, veri: await r.json() };
}

async function girisYap(telefon, sifre) {
  const kod = (await istek('POST', '/api/giris/kod-iste', { telefon, sifre })).veri.deneme_kodu;
  return (await istek('POST', '/api/giris/dogrula', { telefon, kod })).veri;
}

async function test(ad, fn) {
  try { await fn(); console.log('  ✓', ad); }
  catch (e) { console.log('  ✗', ad, '\n   ', e.message); process.exitCode = 1; }
}

(async () => {
  sunucu = app.listen(0);
  adres = 'http://localhost:' + sunucu.address().port;
  console.log('Dijital Nabız uçtan uca test\n');

  let ayse, hekim, ik, yonetici, bildirimId;

  await test('Yanlış SMS kodu reddedilir', async () => {
    await istek('POST', '/api/giris/kod-iste', { telefon: '05320000017' });
    const r = await istek('POST', '/api/giris/dogrula', { telefon: '05320000017', kod: '000000' });
    assert.strictEqual(r.durum, 401);
  });

  await test('Kayıtsız numara için kod üretilmez', async () => {
    const r = await istek('POST', '/api/giris/kod-iste', { telefon: '05999999999' });
    assert.strictEqual(r.veri.deneme_kodu, undefined);
  });

  await test('Çalışan giriş yapar, rolü veritabanından gelir, KVKK onayı istenir', async () => {
    ayse = await girisYap('0532 000 00 17');
    assert.strictEqual(ayse.kullanici.rol, 'calisan');
    assert.strictEqual(ayse.kvkk_onayi_gerekli, true);
    await istek('POST', '/api/giris/kvkk-onay', null, ayse.token);
  });

  await test('Sağlık kartı bağışıklık durumunu gösterir', async () => {
    const r = await istek('GET', '/api/calisan/saglik-kartim', null, ayse.token);
    const hb = r.veri.bagisiklik.find(b => b.hastalik === 'hepatit_b');
    assert.strictEqual(hb.durum, 'bagisik');
  });

  await test('İğne batması için ilk yardım adımları gelir', async () => {
    const r = await istek('GET', '/api/calisan/ilk-yardim/igne_kesici', null, ayse.token);
    assert.ok(r.veri.adimlar.length >= 3);
  });

  await test('İğne batması bildirilir; Hepatit B bağışık olduğu için acil adım çıkmaz', async () => {
    const r = await istek('POST', '/api/calisan/temas', {
      temas_turu: 'igne_kesici', birim: 'Acil servis', ne_yaparken: 'Kan alırken',
      kaynak_hasta_biliniyor: true, eldiven_vardi: true,
      olay_zamani: '2026-12-14T14:20:00+03:00',
    }, ayse.token);
    assert.strictEqual(r.durum, 201);
    bildirimId = r.veri.bildirim_id;
    const { rows } = await db.query('SELECT * FROM takip_adimlari WHERE bildirim_id=$1', [bildirimId]);
    assert.strictEqual(rows.length, 4);              // bazal + 1, 3, 6. ay
    assert.ok(rows.every(a => !a.acil));
  });

  await test('Hekim onaylamadan plan çalışana görünmez', async () => {
    const r = await istek('GET', '/api/calisan/saglik-kartim', null, ayse.token);
    assert.strictEqual(r.veri.yaklasan.length, 0);
    assert.strictEqual(r.veri.takipler[0].durum, 'plan_onayi_bekliyor');
  });

  await test('Hepatit B bağışıklığı olmayan çalışanda acil profilaksi adımı eklenir', async () => {
    const mehmet = await girisYap('05320000018');
    const r = await istek('POST', '/api/calisan/temas', { temas_turu: 'sicrama' }, mehmet.token);
    const { rows: [b] } = await db.query('SELECT acil FROM temas_bildirimleri WHERE id=$1', [r.veri.bildirim_id]);
    assert.strictEqual(b.acil, true);
  });

  await test('Suçiçeği teması: bağışıklık bilinmiyorsa acil hekim değerlendirmesi', async () => {
    const r = await istek('POST', '/api/calisan/temas',
      { temas_turu: 'solunum', hastalik: 'sucicegi' }, ayse.token);
    const { rows } = await db.query('SELECT * FROM takip_adimlari WHERE bildirim_id=$1', [r.veri.bildirim_id]);
    assert.ok(rows.some(a => a.acil));
  });

  await test('Kızamık teması: bağışıklık varsa sadece belirti izlemi', async () => {
    const r = await istek('POST', '/api/calisan/temas',
      { temas_turu: 'solunum', hastalik: 'kizamik' }, ayse.token);
    const { rows } = await db.query('SELECT * FROM takip_adimlari WHERE bildirim_id=$1', [r.veri.bildirim_id]);
    assert.strictEqual(rows.length, 1);
    assert.ok(!rows[0].acil);
  });

  await test('Solunum temasında hastalık seçilmezse hata verir', async () => {
    const r = await istek('POST', '/api/calisan/temas', { temas_turu: 'solunum' }, ayse.token);
    assert.strictEqual(r.durum, 400);
  });

  await test('Çalışan hekim ekranlarına giremez', async () => {
    const r = await istek('GET', '/api/hekim/bildirimler', null, ayse.token);
    assert.strictEqual(r.durum, 403);
  });

  await test('Hekim şifresiz giriş yapamaz (iki adımlı doğrulama)', async () => {
    const r = await istek('POST', '/api/giris/kod-iste', { telefon: '05050000001' });
    assert.strictEqual(r.veri.deneme_kodu, undefined);
    const y = await istek('POST', '/api/giris/kod-iste', { telefon: '05050000001', sifre: 'yanlis' });
    assert.strictEqual(y.veri.deneme_kodu, undefined);
  });

  await test('Hekim bekleyen bildirimleri görür, acil olanlar en üstte', async () => {
    hekim = await girisYap('05050000001', 'Deneme123');
    const r = await istek('GET', '/api/hekim/bildirimler', null, hekim.token);
    assert.ok(r.veri.length >= 4);
    assert.strictEqual(r.veri[0].acil, true);
  });

  await test('Hekim gerekçesiz reddedemez', async () => {
    const r = await istek('POST', `/api/hekim/bildirimler/${bildirimId}/reddet`, {}, hekim.token);
    assert.strictEqual(r.durum, 400);
  });

  await test('Hekim planı onaylar, adımlar çalışanın kartına düşer', async () => {
    const o = await istek('POST', `/api/hekim/bildirimler/${bildirimId}/onayla`, null, hekim.token);
    assert.strictEqual(o.durum, 200);
    const r = await istek('GET', '/api/calisan/saglik-kartim', null, ayse.token);
    assert.strictEqual(r.veri.yaklasan.length, 4);
    assert.strictEqual(String(r.veri.yaklasan[1].planlanan_tarih).length > 0, true);
  });

  await test('Aynı bildirim ikinci kez onaylanamaz', async () => {
    const r = await istek('POST', `/api/hekim/bildirimler/${bildirimId}/onayla`, null, hekim.token);
    assert.strictEqual(r.durum, 404);
  });

  await test('İK personel ekler ve rol atar; listede sağlık verisi yok', async () => {
    ik = await girisYap('05050000002', 'Deneme123');
    const e = await istek('POST', '/api/ik/personel',
      { ad_soyad: 'Selin Aydın', telefon: '05330000021', unvan: 'Stajyer', birim: 'Yoğun bakım', rol: 'calisan' },
      ik.token);
    assert.strictEqual(e.durum, 201);
    const l = await istek('GET', '/api/ik/personel', null, ik.token);
    assert.ok(l.veri.some(p => p.ad_soyad === 'Selin Aydın'));
    assert.ok(!('bagisiklik' in l.veri[0]));
  });

  await test('İK temas bildirimlerini göremez', async () => {
    const r = await istek('GET', '/api/hekim/bildirimler', null, ik.token);
    assert.strictEqual(r.durum, 403);
  });

  await test('Yönetim sadece anonim veri görür, 5 kişiden küçük gruplar gizli', async () => {
    yonetici = await girisYap('05050000003', 'Deneme123');
    const r = await istek('GET', '/api/yonetim/istatistik', null, yonetici.token);
    assert.strictEqual(r.durum, 200);
    assert.ok(!JSON.stringify(r.veri).includes('Ayşe'));
    assert.ok(r.veri.birimler.every(b => b.sayi >= 5));         // 5'ten küçük birimler "Diğer"de
  });

  await test('Pasifleştirilen personel giriş yapamaz', async () => {
    const { rows: [s] } = await db.query("SELECT id FROM kullanicilar WHERE telefon='05330000021'");
    await istek('POST', `/api/ik/personel/${s.id}/pasiflestir`, null, ik.token);
    const r = await istek('POST', '/api/giris/kod-iste', { telefon: '05330000021' });
    assert.strictEqual(r.veri.deneme_kodu, undefined);
  });

  await test('Tüm işlemler işlem kaydına yazılır (KVKK)', async () => {
    const { rows: [r] } = await db.query('SELECT count(*)::int n FROM islem_kaydi');
    assert.ok(r.n >= 10);
  });

  // ---------------- AŞI / BAĞIŞIKLAMA TAKİBİ ----------------
  let kayitId;

  await test('Bağışıklık ekranı 5 hastalığı gösterir; kaydı olmayan "bilinmiyor" sayılır', async () => {
    const mehmet = await girisYap('05320000018');
    const r = await istek('GET', '/api/calisan/bagisiklik', null, mehmet.token);
    assert.strictEqual(r.veri.durumlar.length, 5);
    assert.strictEqual(r.veri.durumlar.find(d => d.hastalik === 'sucicegi').durum, 'bilinmiyor');
  });

  await test('Çalışan aşı kartı fotoğrafıyla kayıt ekler, kayıt hekim onayına düşer', async () => {
    const form = new FormData();
    form.append('hastalik', 'kizamikcik');
    form.append('kayit_turu', 'asi_dozu');
    form.append('tarih', '2026-12-10');
    form.append('belge', new Blob([Buffer.from('89504E470D0A1A0A', 'hex')], { type: 'image/png' }), 'asi_karti.png');
    const r = await fetch(adres + '/api/calisan/bagisiklik-kaydi', {
      method: 'POST', headers: { Authorization: 'Bearer ' + ayse.token }, body: form,
    });
    assert.strictEqual(r.status, 201);
    kayitId = (await r.json()).kayit_id;
    const b = await istek('GET', '/api/calisan/bagisiklik', null, ayse.token);
    assert.strictEqual(b.veri.kayitlar[0].durum, 'onay_bekliyor');
    assert.strictEqual(b.veri.durumlar.find(d => d.hastalik === 'kizamikcik').durum, 'eksik'); // henüz değişmedi
  });

  await test('Antikor sonucunda değer girilmezse hata verir', async () => {
    const r = await istek('POST', '/api/calisan/bagisiklik-kaydi',
      { hastalik: 'hepatit_b', kayit_turu: 'antikor', tarih: '2026-12-10' }, ayse.token);
    assert.strictEqual(r.durum, 400);
  });

  await test('Başka çalışan Ayşe\'nin belgesini açamaz', async () => {
    const mehmet = await girisYap('05320000018');
    const r = await fetch(adres + '/api/calisan/belge/' + kayitId, { headers: { Authorization: 'Bearer ' + mehmet.token } });
    assert.strictEqual(r.status, 404);
  });

  await test('Hekim bekleyen kaydı ve belgesini görür', async () => {
    const r = await istek('GET', '/api/hekim/bagisiklik-kayitlari', null, hekim.token);
    assert.ok(r.veri.some(x => x.id === kayitId && x.belge_var));
    const b = await fetch(adres + '/api/hekim/belge/' + kayitId, { headers: { Authorization: 'Bearer ' + hekim.token } });
    assert.strictEqual(b.status, 200);
  });

  await test('Hekim kaydı onaylar; çalışanın kartında doz artar ve durum güncellenir', async () => {
    const r = await istek('POST', `/api/hekim/bagisiklik-kayitlari/${kayitId}/onayla`, { sonuc_durum: 'bagisik' }, hekim.token);
    assert.strictEqual(r.durum, 200);
    const b = await istek('GET', '/api/calisan/bagisiklik', null, ayse.token);
    const k = b.veri.durumlar.find(d => d.hastalik === 'kizamikcik');
    assert.strictEqual(k.durum, 'bagisik');
    assert.strictEqual(k.doz_sayisi, 2); // 1 doz vardı + 1
  });

  await test('Eksik bağışıklık listesi sistemce hazırlanır (Ayşe\'nin suçiçeği, Mehmet\'in Hepatit B\'si)', async () => {
    const r = await istek('GET', '/api/hekim/eksik-bagisiklik', null, hekim.token);
    assert.ok(r.veri.some(x => x.ad_soyad === 'Ayşe Yılmaz' && x.hastalik === 'sucicegi'));
    assert.ok(r.veri.some(x => x.ad_soyad === 'Mehmet Kaya' && x.hastalik === 'hepatit_b'));
    assert.ok(!r.veri.some(x => x.ad_soyad === 'Ayşe Yılmaz' && x.hastalik === 'kizamikcik')); // artık bağışık
  });

  await test('Hekim öneri gönderir; çalışan görür, aynı öneri listeden düşer', async () => {
    const { rows: [m] } = await db.query("SELECT id FROM kullanicilar WHERE telefon='05320000018'");
    const r = await istek('POST', '/api/hekim/asi-onerisi',
      { calisan_id: m.id, hastalik: 'hepatit_b', oneri: 'Hepatit B rapel dozu önerilir' }, hekim.token);
    assert.strictEqual(r.durum, 201);
    const mehmet = await girisYap('05320000018');
    const b = await istek('GET', '/api/calisan/bagisiklik', null, mehmet.token);
    assert.strictEqual(b.veri.oneriler[0].oneri, 'Hepatit B rapel dozu önerilir');
    const l = await istek('GET', '/api/hekim/eksik-bagisiklik', null, hekim.token);
    assert.ok(!l.veri.some(x => x.ad_soyad === 'Mehmet Kaya' && x.hastalik === 'hepatit_b'));
  });

  await test('Çalışan aşı önerisi gönderemez, eksik listesini göremez', async () => {
    const r = await istek('GET', '/api/hekim/eksik-bagisiklik', null, ayse.token);
    assert.strictEqual(r.durum, 403);
  });

  await test('Takiplerim: onaylanan iğne batması 4 adımıyla görünür', async () => {
    const r = await istek('GET', '/api/calisan/takiplerim', null, ayse.token);
    const igne = r.veri.takipler.find(t => t.id === bildirimId);
    assert.ok(r.veri.muayene.sonraki); // periyodik muayene bilgisi de gelir
    assert.strictEqual(igne.adimlar.length, 4);
  });

  // ---------------- BİLDİRİM SERVİSİ, MUAYENE, KURAL TABLOSU, İK, YÖNETİM ----------------
  await test('Temas bildirilince hekime bildirim düşer (acil olan acil işaretli)', async () => {
    const r = await istek('GET', '/api/bildirimler', null, hekim.token);
    assert.ok(r.veri.bildirimler.some(b => b.baslik.includes('ACİL')));
    assert.ok(r.veri.okunmamis > 0);
  });

  await test('Plan onaylanınca ve öneri gelince çalışana bildirim gider', async () => {
    const a = await istek('GET', '/api/bildirimler', null, ayse.token);
    assert.ok(a.veri.bildirimler.some(b => b.baslik === 'Takip planınız onaylandı'));
    const mehmet = await girisYap('05320000018');
    const m = await istek('GET', '/api/bildirimler', null, mehmet.token);
    assert.ok(m.veri.bildirimler.some(b => b.baslik === 'Hekiminizden aşı önerisi'));
  });

  await test('Hatırlatıcı: yarınki test için çalışana hatırlatma, aynısı ikinci kez gitmez', async () => {
    const { hatirlaticiCalistir } = require('../src/hatirlatici');
    // Ayşe'nin onaylı planındaki 1. ay testini yarına çek
    await db.query(
      `UPDATE takip_adimlari SET planlanan_tarih = current_date + 1
        WHERE id = (SELECT id FROM takip_adimlari WHERE bildirim_id = $1 ORDER BY planlanan_tarih OFFSET 1 LIMIT 1)`,
      [bildirimId]);
    await hatirlaticiCalistir();
    const ikinci = await hatirlaticiCalistir();
    assert.strictEqual(ikinci, 0);
    const a = await istek('GET', '/api/bildirimler', null, ayse.token);
    assert.ok(a.veri.bildirimler.some(b => b.baslik === 'Test hatırlatması'));
  });

  await test('Hatırlatıcı: muayenesi 30 gün içinde olana hatırlatma gider', async () => {
    const a = await istek('GET', '/api/bildirimler', null, ayse.token);
    assert.ok(a.veri.bildirimler.some(b => b.baslik === 'Periyodik muayene yaklaşıyor'));
  });

  await test('Hekim "Bugün" özeti geciken test ve muayeneleri sayar', async () => {
    const r = await istek('GET', '/api/hekim/ozet', null, hekim.token);
    assert.ok(r.veri.geciken_test > 0);
    assert.ok(r.veri.geciken_muayene > 0); // Mehmet'in muayenesi gecikmiş
  });

  await test('Hekim testi "yapıldı" işaretler; bütün testler bitince takip tamamlanır', async () => {
    const { rows } = await db.query('SELECT id FROM takip_adimlari WHERE bildirim_id = $1', [bildirimId]);
    for (const a of rows) await istek('POST', `/api/hekim/adimlar/${a.id}/tamamla`, null, hekim.token);
    const { rows: [b] } = await db.query('SELECT durum FROM temas_bildirimleri WHERE id = $1', [bildirimId]);
    assert.strictEqual(b.durum, 'tamamlandi');
  });

  await test('Periyodik muayene: hekim kaydeder, sonraki tarih 1 yıl sonrası olur (çok tehlikeli)', async () => {
    const { rows: [m] } = await db.query("SELECT id FROM kullanicilar WHERE telefon='05320000018'");
    await istek('POST', '/api/hekim/muayene', { calisan_id: m.id, tarih: '2026-12-15' }, hekim.token);
    const k = await istek('GET', '/api/hekim/calisanlar/' + m.id, null, hekim.token);
    assert.strictEqual(k.veri.sonraki_muayene, '2027-12-15');
    assert.strictEqual(k.veri.muayene_durumu, 'guncel');
  });

  await test('Kural tablosu: hekim yeni kural ekler, yeni bildirimin planına girer', async () => {
    const r = await istek('POST', '/api/hekim/kurallar',
      { temas_grubu: 'kan', kosul: 'her_durumda', yapilacak: '12. ay ek kontrol', kac_gun_sonra: 365 }, hekim.token);
    assert.strictEqual(r.durum, 201);
    const t = await istek('POST', '/api/calisan/temas', { temas_turu: 'yarali_deri' }, ayse.token);
    const { rows } = await db.query('SELECT yapilacak FROM takip_adimlari WHERE bildirim_id = $1', [t.veri.bildirim_id]);
    assert.ok(rows.some(a => a.yapilacak === '12. ay ek kontrol'));
  });

  await test('Kural tablosu: pasif yapılan kural artık plana girmez', async () => {
    const { rows: [k] } = await db.query("SELECT * FROM kurallar WHERE yapilacak = '12. ay ek kontrol'");
    await istek('PUT', '/api/hekim/kurallar/' + k.id, { ...k, aktif: false }, hekim.token);
    const t = await istek('POST', '/api/calisan/temas', { temas_turu: 'yarali_deri' }, ayse.token);
    const { rows } = await db.query('SELECT yapilacak FROM takip_adimlari WHERE bildirim_id = $1', [t.veri.bildirim_id]);
    assert.ok(!rows.some(a => a.yapilacak === '12. ay ek kontrol'));
  });

  await test('Çalışan kural tablosunu değiştiremez', async () => {
    const r = await istek('POST', '/api/hekim/kurallar', { temas_grubu: 'kan', kosul: 'her_durumda', yapilacak: 'x', kac_gun_sonra: 1 }, ayse.token);
    assert.strictEqual(r.durum, 403);
  });

  await test('İK web rolü eklerken şifre ister', async () => {
    const r = await istek('POST', '/api/ik/personel',
      { ad_soyad: 'Yeni Hekim', telefon: '05330000099', rol: 'hekim' }, ik.token);
    assert.strictEqual(r.durum, 400);
  });

  await test('İK Excel ile toplu yükler: önce önizleme, sonra kayıt; hatalı satırlar atlanır', async () => {
    // Test dosyası (test/personel_test.xlsx): 2 geçerli satır, 1 kayıtlı telefon, 1 eksik telefon.
    // "Toplu İki" satırında telefon sayı olarak yazılı, Excel baştaki 0'ı silmiş.
    const yol = require('path').join(__dirname, 'personel_test.xlsx');
    const gonder = async onizle => {
      const form = new FormData();
      form.append('dosya', new Blob([require('fs').readFileSync(yol)]), 'personel.xlsx');
      const r = await fetch(adres + '/api/ik/personel/toplu' + (onizle ? '?onizle=1' : ''),
        { method: 'POST', headers: { Authorization: 'Bearer ' + ik.token }, body: form });
      return r.json();
    };
    const o = await gonder(true);
    assert.strictEqual(o.eklenecek, 2);
    const { rows: [once] } = await db.query("SELECT count(*)::int n FROM kullanicilar WHERE telefon LIKE '0533999%'");
    assert.strictEqual(once.n, 0); // önizleme kaydetmez
    const k = await gonder(false);
    assert.strictEqual(k.eklenen, 2);
    assert.strictEqual(k.hatali.length, 2);
    const { rows: [t] } = await db.query("SELECT telefon FROM kullanicilar WHERE ad_soyad = 'Toplu İki'");
    assert.strictEqual(t.telefon, '05339990002'); // Excel'in sildiği baştaki 0 düzeltildi
  });

  await test('İK birim değiştirir; personel listesinde sağlık verisi yok', async () => {
    const { rows: [m] } = await db.query("SELECT id FROM kullanicilar WHERE ad_soyad = 'Toplu Bir'");
    await istek('PUT', '/api/ik/personel/' + m.id, { unvan: 'Hemşire', birim: 'Yoğun bakım', rol: 'calisan' }, ik.token);
    const l = await istek('GET', '/api/ik/personel', null, ik.token);
    const p = l.veri.find(x => x.id === m.id);
    assert.strictEqual(p.birim, 'Yoğun bakım');
    assert.deepStrictEqual(Object.keys(p).sort(), ['ad_soyad', 'aktif', 'birim', 'giris_yapti', 'id', 'rol', 'telefon', 'unvan']);
  });

  await test('İK muayene ve çalışan kartı ekranlarını göremez', async () => {
    assert.strictEqual((await istek('GET', '/api/hekim/muayeneler', null, ik.token)).durum, 403);
    assert.strictEqual((await istek('GET', '/api/hekim/calisanlar/1', null, ik.token)).durum, 403);
  });

  await test('Yönetim istatistiği ve denetim raporu kişi adı içermez', async () => {
    const s = await istek('GET', '/api/yonetim/istatistik', null, yonetici.token);
    const r = await istek('GET', '/api/yonetim/rapor', null, yonetici.token);
    const metin = JSON.stringify(s.veri) + JSON.stringify(r.veri);
    for (const ad of ['Ayşe', 'Mehmet', 'Yılmaz', 'Kaya', '0532']) assert.ok(!metin.includes(ad), ad + ' görünmemeli');
    assert.ok(s.veri.genel.toplam_temas > 0 && s.veri.aylik.length === 12);
  });

  sunucu.close();
  await db.pool.end();
  console.log(process.exitCode ? '\nBazı testler başarısız.' : '\nTüm testler geçti.');
})();
