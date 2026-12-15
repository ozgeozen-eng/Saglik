// =============================================================
// Dijital Nabız arayüzü (PWA) - ORTAK PARÇALAR
// Yardımcılar, giriş, KVKK onayı ve role göre doğru ekranı açma.
// Rol ekranları ayrı dosyalarda: calisan.js, hekim.js, ik.js, yonetim.js
// =============================================================

const ekran = document.getElementById('ekran');
const oturum = { token: null, kullanici: null };

// Oturumu tarayıcıda hatırla (sayfa yenilenince tekrar giriş istemesin)
try { Object.assign(oturum, JSON.parse(localStorage.getItem('oturum')) || {}); } catch {}
function oturumKaydet() { try { localStorage.setItem('oturum', JSON.stringify(oturum)); } catch {} }

// ---------- Yardımcılar ----------

// Güvenli eleman oluşturma: kullanıcı verisini innerHTML'e koymayız (XSS'e karşı)
// Örnek: el('button', { onclick: f, class: 'ikincil' }, 'Gönder')
function el(etiket, ozellik = {}, ...cocuklar) {
  const e = document.createElement(etiket);
  for (const [k, v] of Object.entries(ozellik)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v);
  }
  for (const c of cocuklar.flat(Infinity)) if (c != null) e.append(c); // iç içe listeleri de aç
  return e;
}

function ciz(...ogeler) {
  ekran.className = '';
  ekran.replaceChildren(...ogeler.flat(Infinity).filter(o => o != null)); // boş (null) öğeleri atla
  window.scrollTo(0, 0);
}

async function api(yontem, yol, govde) {
  const dosyali = govde instanceof FormData; // fotoğraf yüklerken FormData gönderilir
  const r = await fetch('/api' + yol, {
    method: yontem,
    headers: {
      ...(dosyali ? {} : { 'Content-Type': 'application/json' }),
      ...(oturum.token ? { Authorization: 'Bearer ' + oturum.token } : {}),
    },
    body: govde ? (dosyali ? govde : JSON.stringify(govde)) : undefined,
  });
  const veri = await r.json();
  if (r.status === 401 && oturum.token) { cikisYap(); throw new Error(veri.hata); }
  if (!r.ok) throw new Error(veri.hata || 'Bir hata oluştu');
  return veri;
}

const HASTALIK = { hepatit_b: 'Hepatit B', kizamik: 'Kızamık', kizamikcik: 'Kızamıkçık', kabakulak: 'Kabakulak', sucicegi: 'Suçiçeği' };
const DURUM = { bagisik: 'Bağışık', eksik: 'Eksik', bilinmiyor: 'Bilinmiyor' };
const TEMAS = {
  igne_kesici: 'İğne batması / kesici-delici alet yaralanması',
  sicrama: 'Göze, ağza veya buruna kan / vücut sıvısı sıçraması',
  yarali_deri: 'Yaralı deriye kan / vücut sıvısı teması',
  solunum: 'Kızamık, kızamıkçık veya suçiçeği hastasıyla korunmasız temas',
};
const KAYIT_TURU = { asi_dozu: 'Aşı dozu', antikor: 'Antikor sonucu' };
const KAYIT_DURUM = { onay_bekliyor: ['Onay bekliyor', 'eksik'], onaylandi: ['Onaylandı', 'bagisik'], reddedildi: ['Reddedildi', 'acil'] };
const BILDIRIM_DURUM = { plan_onayi_bekliyor: ['Hekim onayı bekliyor', 'eksik'], takipte: ['Takipte', 'bilinmiyor'], tamamlandi: ['Tamamlandı', 'bagisik'], reddedildi: ['Hekim kapattı', 'bilinmiyor'] };
const etiket = ([yazi, sinif]) => el('span', { class: 'etiket ' + sinif }, yazi);
const bugun = () => new Date().toISOString().slice(0, 10);

// Korumalı dosyayı (belge fotoğrafı) token ile indirip yeni sekmede aç
async function belgeAc(yol) {
  const r = await fetch('/api' + yol, { headers: { Authorization: 'Bearer ' + oturum.token } });
  if (!r.ok) return;
  window.open(URL.createObjectURL(await r.blob()), '_blank');
}

const tarihYaz = t => new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

function cikisYap() {
  oturum.token = null; oturum.kullanici = null; oturumKaydet(); girisEkrani();
}

// ---------- Giriş ----------

function girisEkrani() {
  const telefon = el('input', { type: 'tel', placeholder: '05__ ___ __ __' });
  const sifre = el('input', { type: 'password', placeholder: 'Şifre' });
  const sifreKutu = el('div', { style: 'display:none' }, el('p', { class: 'soluk' }, 'Şifre'), sifre);
  const hata = el('p', { class: 'hata' });
  const personelLink = el('a', { class: 'cikis ortala', onclick: () => {
    sifreKutu.style.display = ''; personelLink.style.display = 'none';
  } }, 'Hekim / İK / yönetici girişi (şifreli) →');
  ciz(
    el('div', { class: 'logo' }, 'Dijital Nabız'),
    el('p', { class: 'soluk ortala' }, 'Sağlık çalışanı takip sistemi'),
    el('p', { class: 'soluk', style: 'margin-top:30px' }, 'Telefon numaranız'),
    telefon, sifreKutu,
    el('button', { onclick: async () => {
      try {
        const r = await api('POST', '/giris/kod-iste', { telefon: telefon.value, sifre: sifre.value });
        kodEkrani(telefon.value, r.deneme_kodu);
      } catch (e) { hata.textContent = e.message; }
    } }, 'SMS kodu gönder'),
    hata,
    personelLink,
    el('p', { class: 'soluk ortala' }, 'Hesabınızı hastanenizin İK birimi açar.'),
  );
}

function kodEkrani(telefon, denemeKodu) {
  const kod = el('input', { inputmode: 'numeric', maxlength: '6', placeholder: '6 haneli kod' });
  const hata = el('p', { class: 'hata' });
  ciz(
    el('h1', {}, 'Doğrulama kodu'),
    el('p', { class: 'soluk' }, 'Telefonunuza gönderilen 6 haneli kodu girin.'),
    denemeKodu ? el('p', { class: 'not' }, 'Deneme modu (SMS bağlı değil). Kod: ' + denemeKodu)
               : el('p', { class: 'not' }, 'Kod gelmediyse numaranızı (ve personel girişinde şifrenizi) kontrol edin.'),
    kod,
    el('button', { onclick: async () => {
      try {
        const r = await api('POST', '/giris/dogrula', { telefon, kod: kod.value });
        oturum.token = r.token; oturum.kullanici = r.kullanici; oturumKaydet();
        r.kvkk_onayi_gerekli ? kvkkEkrani() : rolEkraniAc();
      } catch (e) { hata.textContent = e.message; }
    } }, 'Doğrula'),
    hata,
    el('button', { class: 'ikincil', onclick: girisEkrani }, 'Geri'),
  );
}

function kvkkEkrani() {
  const onay = el('input', { type: 'checkbox', style: 'width:auto' });
  const hata = el('p', { class: 'hata' });
  ciz(
    el('h1', {}, 'Kişisel verileriniz'),
    el('div', { class: 'kart soluk' },
      'Sağlık verileriniz özel nitelikli kişisel veridir. Bu verileri yalnızca iş yeri hekiminiz görür. ' +
      'İnsan kaynakları yalnızca kimlik ve görev bilginizi, hastane yönetimi yalnızca kimliksiz istatistikleri görebilir. ' +
      'Verileriniz Türkiye\'deki sunucularda şifreli saklanır ve her erişim kayıt altına alınır.'),
    el('label', { class: 'satir' }, onay, ' Aydınlatma metnini okudum, açık rıza veriyorum'),
    el('button', { onclick: async () => {
      if (!onay.checked) { hata.textContent = 'Devam etmek için onay kutusunu işaretleyin'; return; }
      await api('POST', '/giris/kvkk-onay');
      rolEkraniAc();
    } }, 'Onayla ve devam et'),
    hata,
  );
}

// Rolü kullanıcı seçmez: sunucudan gelen role göre doğru ekran açılır
async function rolEkraniAc() {
  const rol = oturum.kullanici?.rol;
  if (rol === 'calisan') { await taslaklariGonder(); return kartEkrani(); }
  if (rol === 'hekim') return hekimBugun();
  if (rol === 'ik') return ikListe();
  if (rol === 'yonetici') return yonetimGenel();
  girisEkrani();
}


// ---------- Web paneli düzeni (hekim, İK, yönetim) ----------
// menu: [[anahtar, 'Yazı', ekranFonksiyonu], ...]  aktif: o anki anahtar
function panel(rolAdi, menu, aktif, ...icerik) {
  ciz(el('div', { class: 'panel' },
    el('aside', {},
      el('div', { class: 'logo-k' }, 'Dijital Nabız'),
      el('div', { class: 'rol' }, `${oturum.kullanici?.ad_soyad || ''} · ${rolAdi}`),
      menu.map(([ad, yazi, fn]) => el('button', { class: ad === aktif ? 'aktif' : '', onclick: () => fn() }, yazi)),
      el('button', { class: 'cikis-b', onclick: cikisYap }, 'Çıkış')),
    el('section', {}, icerik)));
  ekran.className = 'genis-tam';
}

// Özet kutusu: büyük sayı + ne anlama geldiğini söyleyen kısa açıklama
function kutu(baslik, deger, aciklama, sinif = '') {
  return el('div', { class: 'kutu ' + sinif }, el('span', { class: 'soluk' }, baslik), el('b', {}, String(deger)),
    aciklama ? el('span', { class: 'aciklama' }, aciklama) : null);
}

// Yatay çubuk: etiket ──────── değer
function cubuk(etiket, deger, enBuyuk, ek = '', renk = '') {
  const yuzde = enBuyuk ? Math.round((deger / enBuyuk) * 100) : 0;
  return el('div', { class: 'cubuk' }, el('span', { class: 'etk' }, etiket),
    el('div', { class: 'ray' }, el('div', { class: 'dolu ' + renk, style: `width:${yuzde}%` })),
    el('span', { class: 'deger' }, String(deger) + ek));
}

const yuzdeHesapla = (pay, payda) => (payda ? Math.round((pay / payda) * 100) : 0);

// Web panelleri için bildirim listesi
async function bildirimListesiEkrani(rolAdi, menu) {
  const { bildirimler } = await api('GET', '/bildirimler');
  await api('POST', '/bildirimler/okundu');
  panel(rolAdi, menu, 'bildirim',
    el('h1', {}, 'Bildirimler'),
    bildirimler.length === 0 ? el('p', { class: 'soluk' }, 'Bildirim yok') :
    bildirimler.map(b => el('div', { class: 'kart' + (b.okundu ? '' : ' yeni') },
      el('div', { class: 'ust' }, el('b', {}, b.baslik), b.acil ? etiket(['ACİL', 'acil']) : null),
      el('span', {}, b.metin), el('br'), el('span', { class: 'soluk' }, new Date(b.olusturma).toLocaleString('tr-TR')))),
  );
}

// ---------- Başlat ----------
function baslat() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (typeof taslaklariGonder === 'function') {
    window.addEventListener('online', taslaklariGonder); // internet gelince bekleyen bildirimleri gönder
  }
  oturum.token ? rolEkraniAc() : girisEkrani();
}
