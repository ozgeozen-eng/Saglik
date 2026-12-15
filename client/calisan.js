// =============================================================
// ÇALIŞAN EKRANLARI (mobil): alt menü, sağlık kartı, riskli temas bildirimi,
// bağışıklık, takip, bildirim, profil
// =============================================================
const temas = {}; // bildirim sırasında doldurulan bilgiler

const MUAYENE_DURUM = { gecikmis: ['Gecikmiş', 'acil'], yaklasiyor: ['Yaklaşıyor', 'eksik'], guncel: ['Güncel', 'bagisik'], kayit_yok: ['Kayıt yok', 'acil'] };

// Çizgi simgeler (Tabler Icons, MIT lisansı). İnternet olmadan da görünsün diye dosyanın içinde.
const IKON = {
  ev: 'M5 12l-2 0l9 -9l9 9l-2 0 M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7 M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6',
  kalkan: 'M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3 M9 12l2 2l4 -4',
  takvim: 'M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z M16 3v4 M8 3v4 M4 11h16 M9 16l2 2l4 -4',
  zil: 'M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6 M9 17v1a3 3 0 0 0 6 0v-1',
  kisi: 'M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0 M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2',
  uyari: 'M12 9v4 M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0z M12 16h.01',
};

// SVG simge oluşturur: ikon('zil')
function ikon(ad) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'ikon');
  const yol = document.createElementNS(ns, 'path');
  yol.setAttribute('d', IKON[ad]);
  svg.append(yol);
  return svg;
}

// Alt menü: tasarımdaki 5 sekme. "aktif" olan sekme renkli görünür.
function altMenu(aktif) {
  const sekmeler = [
    ['kart', 'ev', 'Ana sayfa', kartEkrani], ['bagisiklik', 'kalkan', 'Bağışıklık', bagisiklikEkrani],
    ['takip', 'takvim', 'Takip', takipEkrani], ['bildirim', 'zil', 'Bildirim', bildirimEkrani], ['profil', 'kisi', 'Profil', profilEkrani],
  ];
  const nav = el('nav', { class: 'altmenu' },
    sekmeler.map(([ad, simge, yazi, ekranFn]) =>
      el('button', { class: ad === aktif ? 'aktif' : '', 'data-sekme': ad, onclick: () => ekranFn() }, ikon(simge), yazi)));
  // Okunmamış bildirim varsa zilin üstüne küçük sayı rozeti koy
  if (aktif !== 'bildirim') {
    api('GET', '/bildirimler').then(r => {
      if (r.okunmamis) nav.querySelector('[data-sekme="bildirim"]').append(el('span', { class: 'rozet' }, String(r.okunmamis)));
    }).catch(() => {});
  }
  return nav;
}

async function kartEkrani() {
  const k = await api('GET', '/calisan/saglik-kartim');
  const b = await api('GET', '/calisan/bagisiklik');
  ciz(
    el('h1', {}, 'Merhaba ' + k.ben.ad_soyad.split(' ')[0]),
    el('p', { class: 'soluk' }, `${k.ben.birim || ''} · ${k.ben.unvan || ''}`),
    el('button', { class: 'tehlike', onclick: temasTuruEkrani }, ikon('uyari'), 'Riskli temas bildir'),
    el('h2', {}, 'Bağışıklık durumum'),
    k.bagisiklik.length
      ? k.bagisiklik.map(b => el('div', { class: 'satir' }, HASTALIK[b.hastalik],
          el('span', { class: 'etiket ' + b.durum }, DURUM[b.durum])))
      : el('p', { class: 'soluk' }, 'Henüz kayıt yok'),
    el('h2', {}, 'Yaklaşan'),
    k.yaklasan.map(a => el('div', { class: 'kart' }, a.yapilacak, el('br'),
      el('span', { class: 'soluk' }, tarihYaz(a.planlanan_tarih)))),
    k.muayene.sonraki
      ? el('div', { class: 'kart' }, el('div', { class: 'ust' }, 'Periyodik muayene', etiket(MUAYENE_DURUM[k.muayene.durum])),
          el('span', { class: 'soluk' }, tarihYaz(k.muayene.sonraki)))
      : el('div', { class: 'kart' }, 'Periyodik muayene kaydınız yok. İş yeri hekimliğine başvurun.'),
    k.takipler.some(t => t.durum === 'plan_onayi_bekliyor')
      ? el('p', { class: 'not' }, 'Bildiriminiz hekim onayı bekliyor. Onaylanınca test takviminiz burada görünecek.')
      : null,
    b.oneriler.length
      ? el('div', { class: 'kart oneri', onclick: bagisiklikEkrani },
          el('b', {}, `Hekiminizden ${b.oneriler.length} aşı önerisi var`), el('br'),
          el('span', { class: 'soluk' }, 'Görmek için dokunun'))
      : null,
    altMenu('kart'),
  );
}

// ----- Bağışıklık sekmesi -----
async function bagisiklikEkrani() {
  const b = await api('GET', '/calisan/bagisiklik');
  ciz(
    el('h1', {}, 'Bağışıklama kartım'),
    b.oneriler.map(o => el('div', { class: 'kart oneri' },
      el('b', {}, `${HASTALIK[o.hastalik]}: hekiminizden öneri`), el('br'), o.oneri, el('br'),
      el('span', { class: 'soluk' }, `${o.hekim} · ${tarihYaz(o.olusturma)}`))),
    b.durumlar.map(d => el('div', { class: 'kart' },
      el('div', { class: 'ust' }, el('b', {}, HASTALIK[d.hastalik]), etiket([DURUM[d.durum], d.durum])),
      el('span', { class: 'soluk' },
        [d.doz_sayisi ? `${d.doz_sayisi} doz kaydı` : 'Doz kaydı yok',
         d.antikor_degeri != null ? `Antikor: ${d.antikor_degeri}` : null].filter(Boolean).join(' · ')))),
    el('button', { class: 'ikincil', onclick: kayitEkleEkrani }, '+ Aşı kartı / sonuç ekle'),
    b.kayitlar.length ? el('h2', {}, 'Gönderdiklerim') : null,
    b.kayitlar.map(r => el('div', { class: 'kart' },
      el('div', { class: 'ust' }, el('b', {}, `${HASTALIK[r.hastalik]} · ${KAYIT_TURU[r.kayit_turu]}`), etiket(KAYIT_DURUM[r.durum])),
      el('span', { class: 'soluk' }, tarihYaz(r.tarih) + (r.antikor_degeri != null ? ` · Değer: ${r.antikor_degeri}` : '')),
      r.belge_var ? el('a', { class: 'cikis', onclick: () => belgeAc('/calisan/belge/' + r.id) }, ' · Belgeyi gör') : null,
      r.red_gerekcesi ? el('p', { class: 'hata' }, 'Hekim notu: ' + r.red_gerekcesi) : null)),
    altMenu('bagisiklik'),
  );
}

function kayitEkleEkrani() {
  const hastalik = el('select', {}, el('option', { value: '' }, 'Seçin'),
    Object.entries(HASTALIK).map(([k, v]) => el('option', { value: k }, v)));
  let tur = null;
  const deger = el('input', { type: 'number', step: 'any', placeholder: 'Örn. Anti-HBs 120' });
  const degerKutu = el('div', { style: 'display:none' }, el('p', { class: 'soluk' }, 'Sonuç değeri (mIU/mL)'), deger);
  const asi = el('button', { class: 'secenek' }, 'Aşı dozu');
  const antikor = el('button', { class: 'secenek' }, 'Antikor sonucu');
  const turSec = (t, a, d) => () => { tur = t; a.classList.add('secili'); d.classList.remove('secili'); degerKutu.style.display = t === 'antikor' ? '' : 'none'; };
  asi.addEventListener('click', turSec('asi_dozu', asi, antikor));
  antikor.addEventListener('click', turSec('antikor', antikor, asi));
  const tarih = el('input', { type: 'date', max: bugun() });
  const belge = el('input', { type: 'file', accept: 'image/*,application/pdf' });
  const hata = el('p', { class: 'hata' });
  const gonder = el('button', { onclick: async () => {
    if (!hastalik.value) return (hata.textContent = 'Hastalığı seçin');
    if (!tur) return (hata.textContent = 'Kayıt türünü seçin');
    if (!tarih.value) return (hata.textContent = 'Tarihi girin');
    if (tur === 'antikor' && deger.value === '') return (hata.textContent = 'Sonuç değerini girin');
    const form = new FormData();
    form.append('hastalik', hastalik.value);
    form.append('kayit_turu', tur);
    form.append('tarih', tarih.value);
    if (tur === 'antikor') form.append('antikor_degeri', deger.value);
    if (belge.files[0]) form.append('belge', belge.files[0]);
    gonder.disabled = true;
    try { await api('POST', '/calisan/bagisiklik-kaydi', form); bagisiklikEkrani(); }
    catch (e) { hata.textContent = e.message; gonder.disabled = false; }
  } }, 'Hekim onayına gönder');
  ciz(
    el('h1', {}, 'Aşı kartı / sonuç ekle'),
    el('p', { class: 'soluk' }, 'Hangi hastalık?'), hastalik,
    el('p', { class: 'soluk' }, 'Ne ekliyorsunuz?'), el('div', { class: 'ikili' }, asi, antikor),
    degerKutu,
    el('p', { class: 'soluk' }, 'Tarih'), tarih,
    el('p', { class: 'soluk' }, 'Belge fotoğrafı (aşı kartı veya tahlil sonucu)'), belge,
    el('p', { class: 'not' }, 'Hekiminiz onaylayınca bağışıklama kartınıza işlenir.'),
    gonder, hata,
    el('button', { class: 'ikincil', onclick: bagisiklikEkrani }, 'Vazgeç'),
  );
}

// ----- Takip sekmesi -----
async function takipEkrani() {
  const { takipler, muayene } = await api('GET', '/calisan/takiplerim');
  ciz(
    el('h1', {}, 'Takiplerim'),
    el('h2', {}, 'Periyodik muayene'),
    el('div', { class: 'kart' },
      el('div', { class: 'ust' }, el('b', {}, 'Yıllık muayene'), etiket(MUAYENE_DURUM[muayene.durum])),
      el('span', { class: 'soluk' },
        (muayene.son ? `Son: ${tarihYaz(muayene.son)} · ` : '') + (muayene.sonraki ? `Sonraki: ${tarihYaz(muayene.sonraki)}` : 'Kayıt yok')),
      el('br'), el('span', { class: 'soluk' }, 'Hastaneler "çok tehlikeli" sınıfta olduğu için muayene yılda birdir.')),
    el('h2', {}, 'Temas takipleri'),
    takipler.length === 0 ? el('p', { class: 'soluk' }, 'Henüz temas bildiriminiz yok.') : null,
    takipler.map(t => el('div', { class: 'kart' },
      el('div', { class: 'ust' },
        el('b', {}, TEMAS[t.temas_turu].split(' /')[0].split(',')[0] + (t.hastalik ? ` (${HASTALIK[t.hastalik]})` : '')),
        etiket(BILDIRIM_DURUM[t.durum])),
      el('span', { class: 'soluk' }, tarihYaz(t.olay_zamani)),
      t.adimlar.length ? el('div', { class: 'zaman' },
        t.adimlar.map(a => el('div', { class: a.tamamlandi ? 'yapildi' : '' },
          el('b', {}, (a.tamamlandi ? '✓ ' : '') + tarihYaz(a.planlanan_tarih)), el('br'), a.yapilacak))) : null)),
    altMenu('takip'),
  );
}

// ----- Bildirim sekmesi: bildirim servisinin gönderdikleri -----
async function bildirimEkrani() {
  const { bildirimler } = await api('GET', '/bildirimler');
  await api('POST', '/bildirimler/okundu');
  ciz(
    el('h1', {}, 'Bildirimler'),
    bildirimler.length === 0 ? el('p', { class: 'soluk' }, 'Bildiriminiz yok.') :
    bildirimler.map(b => el('div', { class: 'kart' + (b.okundu ? '' : ' yeni') },
      el('b', {}, b.baslik), el('br'), el('span', {}, b.metin), el('br'),
      el('span', { class: 'soluk' }, new Date(b.olusturma).toLocaleString('tr-TR')))),
    el('p', { class: 'soluk ortala' }, 'Önemli bildirimler SMS ile de gönderilir.'),
    altMenu('bildirim'),
  );
}

// ----- Profil sekmesi -----
async function profilEkrani() {
  const { ben } = await api('GET', '/calisan/saglik-kartim');
  ciz(
    el('h1', {}, ben.ad_soyad),
    el('p', { class: 'soluk' }, `${ben.unvan || ''} · ${ben.birim || ''}`),
    el('div', { class: 'kart soluk' },
      'Sağlık verilerinizi yalnızca iş yeri hekiminiz görür. İnsan kaynakları sadece kimlik ve görev bilginizi, ' +
      'hastane yönetimi yalnızca kimliksiz istatistikleri görebilir. Her erişim kayıt altına alınır.'),
    el('button', { class: 'ikincil', onclick: cikisYap }, 'Çıkış yap'),
    altMenu('profil'),
  );
}

function temasTuruEkrani() {
  const hata = el('p', { class: 'hata' });
  const hastalik = el('select', { style: 'display:none' },
    el('option', { value: '' }, 'Hastalık seçin'),
    ['kizamik', 'kizamikcik', 'sucicegi'].map(h => el('option', { value: h }, HASTALIK[h])));
  const secenekler = Object.entries(TEMAS).map(([tur, yazi]) =>
    el('button', { class: 'secenek', onclick: e => {
      secenekler.forEach(s => s.classList.remove('secili'));
      e.currentTarget.classList.add('secili');
      temas.temas_turu = tur;
      hastalik.style.display = tur === 'solunum' ? '' : 'none';
    } }, yazi));
  ciz(
    el('h1', {}, 'Ne oldu?'),
    el('p', { class: 'soluk' }, 'Kan veya vücut sıvısı ile temas'), secenekler.slice(0, 3),
    el('p', { class: 'soluk' }, 'Solunum yoluyla temas'), secenekler[3], hastalik,
    el('button', { onclick: () => {
      if (!temas.temas_turu) { hata.textContent = 'Temas türünü seçin'; return; }
      if (temas.temas_turu === 'solunum' && !hastalik.value) { hata.textContent = 'Hastalığı seçin'; return; }
      temas.hastalik = temas.temas_turu === 'solunum' ? hastalik.value : null;
      ilkYardimEkrani();
    } }, 'Devam'),
    hata,
    el('button', { class: 'ikincil', onclick: kartEkrani }, 'Vazgeç'),
  );
}

async function ilkYardimEkrani() {
  const { adimlar } = await api('GET', '/calisan/ilk-yardim/' + temas.temas_turu);
  ciz(
    el('h1', {}, 'Hemen şunları yapın'),
    adimlar.map((a, i) => el('div', { class: 'adim' }, el('b', {}, `${i + 1}. `), a)),
    el('p', { class: 'not' }, 'Adımlar temas türüne göre değişir ve hekim tarafından belirlenir.'),
    el('button', { onclick: detayEkrani }, 'Yaptım, devam'),
  );
}

function evetHayir(alan) {
  const evet = el('button', { class: 'secenek' }, 'Evet');
  const hayir = el('button', { class: 'secenek' }, 'Hayır');
  const sec = (deger, b, d) => () => { temas[alan] = deger; b.classList.add('secili'); d.classList.remove('secili'); };
  evet.addEventListener('click', sec(true, evet, hayir));
  hayir.addEventListener('click', sec(false, hayir, evet));
  return el('div', { class: 'ikili' }, evet, hayir);
}

function detayEkrani() {
  const birim = el('input', { value: oturum.kullanici?.birim || '' });
  const neYaparken = el('input', { placeholder: 'Örn. kan alırken' });
  const hata = el('p', { class: 'hata' });
  const gonder = el('button', { onclick: async () => {
    gonder.disabled = true;
    const bilgi = { ...temas, birim: birim.value, ne_yaparken: neYaparken.value, olay_zamani: new Date().toISOString() };
    try {
      const r = await api('POST', '/calisan/temas', bilgi);
      for (const k in temas) delete temas[k];
      gonderildiEkrani(r.mesaj);
    } catch (e) {
      if (e instanceof TypeError || !navigator.onLine) { // internet yok: taslak olarak sakla
        taslakKaydet(bilgi);
        for (const k in temas) delete temas[k];
        gonderildiEkrani('İnternet yok. Bildiriminiz bu telefona kaydedildi; bağlantı gelince otomatik gönderilecek.');
      } else { hata.textContent = e.message; gonder.disabled = false; }
    }
  } }, 'Gönder');
  ciz(
    el('h1', {}, 'Kısa bilgi'),
    el('p', { class: 'soluk' }, 'Nerede oldu?'), birim,
    el('p', { class: 'soluk' }, 'Ne yaparken?'), neYaparken,
    el('p', { class: 'soluk' }, 'Kaynak hasta biliniyor mu?'), evetHayir('kaynak_hasta_biliniyor'),
    el('p', { class: 'soluk' }, 'Eldiven takılı mıydı?'), evetHayir('eldiven_vardi'),
    gonder, hata,
  );
}

function gonderildiEkrani(mesaj) {
  ciz(
    el('div', { class: 'basari', style: 'margin-top:40px' }, '✓ ' + mesaj),
    el('p', { class: 'soluk ortala' }, 'Hekiminiz takip planınızı onaylayınca test tarihleriniz sağlık kartınıza eklenecek ve size hatırlatılacak.'),
    el('button', { onclick: kartEkrani }, 'Sağlık kartıma dön'),
  );
}


// ----- Çevrimdışı taslak: internet yokken yapılan bildirim telefonda bekler -----
function taslaklar() { try { return JSON.parse(localStorage.getItem('taslaklar')) || []; } catch { return []; } }
function taslakKaydet(bilgi) { try { localStorage.setItem('taslaklar', JSON.stringify([...taslaklar(), bilgi])); } catch {} }

async function taslaklariGonder() {
  if (!oturum.token || oturum.kullanici?.rol !== 'calisan') return;
  const bekleyen = taslaklar();
  const kalan = [];
  for (const t of bekleyen) {
    try { await api('POST', '/calisan/temas', t); } catch { kalan.push(t); }
  }
  try { localStorage.setItem('taslaklar', JSON.stringify(kalan)); } catch {}
}
