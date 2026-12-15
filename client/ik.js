// =============================================================
// İNSAN KAYNAKLARI PANELİ (web)
// Personel listesi · Personel ekle · Excel ile toplu yükleme
// İK SAĞLIK VERİSİ GÖRMEZ: bu ekranlarda aşı, temas, muayene bilgisi yoktur.
// =============================================================

const ROL_AD = { calisan: 'Çalışan', hekim: 'İş yeri hekimi', ik: 'İK', yonetici: 'Yönetici' };

const IK_MENU = () => [
  ['liste', 'Personel listesi', ikListe],
  ['ekle', 'Personel ekle', ikEkle],
  ['excel', 'Excel ile toplu yükleme', ikExcel],
];
const ikPanel = (aktif, ...icerik) => panel('İnsan kaynakları', IK_MENU(), aktif, ...icerik);

// Tek kişi ekleme formu (İK ve hekim panelinde ortak)
function personelFormu(bitince, aciklama) {
  const ad = el('input', { placeholder: 'Ad soyad' });
  const tel = el('input', { type: 'tel', placeholder: '05__ ___ __ __' });
  const unvan = el('input', { placeholder: 'Ör. Hemşire, Stajyer, Temizlik personeli' });
  const birim = el('input', { placeholder: 'Ör. Acil servis' });
  const rol = el('select', {}, Object.entries(ROL_AD).map(([k, v]) => el('option', { value: k }, v)));
  const sifre = el('input', { type: 'password', placeholder: 'En az 8 karakter' });
  const sifreKutu = el('div', { style: 'display:none' }, el('p', { class: 'soluk' }, 'Geçici şifre (web paneli girişi için)'), sifre);
  rol.addEventListener('change', () => { sifreKutu.style.display = rol.value === 'calisan' ? 'none' : ''; });
  const hata = el('p', { class: 'hata' });
  const tamam = el('p', { class: 'basari', style: 'display:none' });
  return [
    el('h1', {}, 'Personel ekle'),
    el('p', { class: 'not' }, aciklama),
    el('div', { class: 'form' },
      el('div', {}, el('p', { class: 'soluk' }, 'Ad soyad'), ad),
      el('div', {}, el('p', { class: 'soluk' }, 'Telefon'), tel),
      el('div', {}, el('p', { class: 'soluk' }, 'Unvan'), unvan),
      el('div', {}, el('p', { class: 'soluk' }, 'Birim'), birim),
      el('div', {}, el('p', { class: 'soluk' }, 'Rol (hangi ekranı göreceği)'), rol),
      sifreKutu),
    el('p', { class: 'soluk' }, 'Rolü kişi seçmez; siz belirlersiniz. Çalışan → mobil uygulama · Hekim, İK, Yönetici → web paneli (şifre + SMS kodu).'),
    el('button', { onclick: async () => {
      hata.textContent = '';
      try {
        const r = await api('POST', '/ik/personel', { ad_soyad: ad.value, telefon: tel.value, unvan: unvan.value, birim: birim.value, rol: rol.value, sifre: sifre.value });
        tamam.textContent = `✓ ${r.ad_soyad} eklendi, SMS daveti gönderildi.`;
        tamam.style.display = '';
        [ad, tel, unvan, birim, sifre].forEach(i => { i.value = ''; });
      } catch (e) { hata.textContent = e.message; }
    } }, 'Kaydet ve SMS daveti gönder'),
    hata, tamam,
  ];
}

function ikEkle() {
  ikPanel('ekle', ...personelFormu(ikEkle, 'Tek kişi eklemek için bu formu kullanın. Çok kişiyi bir seferde eklemek için soldaki "Excel ile toplu yükleme"yi seçin.'));
}

// ---------- Personel listesi ----------
async function ikListe(ara = '') {
  const tum = await api('GET', '/ik/personel');
  const a = ara.toLocaleLowerCase('tr');
  const liste = tum.filter(p => !a || `${p.ad_soyad} ${p.birim || ''} ${p.unvan || ''}`.toLocaleLowerCase('tr').includes(a));
  const arama = el('input', { placeholder: 'İsim, birim veya unvan ara', value: ara });
  arama.addEventListener('keydown', e => { if (e.key === 'Enter') ikListe(arama.value); });
  const hata = el('p', { class: 'hata' });
  const aktifler = tum.filter(p => p.aktif);
  ikPanel('liste',
    el('div', { class: 'ust' }, el('h1', {}, 'Personel listesi'), el('button', { class: 'kucuk', onclick: ikEkle }, '+ Personel ekle')),
    el('div', { class: 'kutular' },
      kutu('Toplam personel', tum.length, 'Sistemde kayıtlı herkes'),
      kutu('Aktif hesap', aktifler.length, 'Şu an çalışanlar'),
      kutu('Henüz giriş yapmadı', aktifler.filter(p => !p.giris_yapti).length, 'Davet gönderildi, uygulamayı açmadı', 'sari'),
      kutu('Pasif (ayrıldı)', tum.length - aktifler.length, 'Sağlık kayıtları hekimde saklanır')),
    el('p', { class: 'not' }, 'İK sağlık verisi göremez: aşı, test, temas ve muayene bilgileri bu panelde yoktur.'),
    el('div', { class: 'ikili' }, arama, el('button', { class: 'kucuk', onclick: () => ikListe(arama.value) }, 'Ara')),
    hata,
    el('table', {},
      el('tr', {}, ['Ad soyad', 'Telefon', 'Unvan', 'Birim', 'Rol', 'Hesap', ''].map(b => el('th', {}, b))),
      liste.map(p => {
        const islem = async (yol, govde, yontem = 'POST') => {
          try { await api(yontem, yol, govde); ikListe(arama.value); } catch (e) { hata.textContent = e.message; }
        };
        return el('tr', { class: p.aktif ? '' : 'pasif' },
          el('td', {}, p.ad_soyad), el('td', {}, p.telefon), el('td', {}, p.unvan || '-'), el('td', {}, p.birim || '-'),
          el('td', {}, ROL_AD[p.rol]),
          el('td', {}, !p.aktif ? etiket(['Pasif', 'bilinmiyor']) : p.giris_yapti ? etiket(['Aktif', 'bagisik']) : etiket(['Davet gönderildi', 'eksik'])),
          el('td', {},
            el('button', { class: 'kucuk ikincil', onclick: () => ikDuzenle(p) }, 'Düzenle'), ' ',
            p.aktif
              ? el('button', { class: 'kucuk ikincil', onclick: () => islem(`/ik/personel/${p.id}/pasiflestir`) }, 'Pasifleştir')
              : el('button', { class: 'kucuk ikincil', onclick: () => islem(`/ik/personel/${p.id}/aktiflestir`) }, 'Aktifleştir')));
      })),
  );
}

// Birim / unvan / rol değişikliği
function ikDuzenle(p) {
  const unvan = el('input', { value: p.unvan || '' });
  const birim = el('input', { value: p.birim || '' });
  const rol = el('select', {}, Object.entries(ROL_AD).map(([k, v]) => { const o = el('option', { value: k }, v); if (k === p.rol) o.selected = true; return o; }));
  const hata = el('p', { class: 'hata' });
  ikPanel('liste',
    el('h1', {}, p.ad_soyad),
    el('p', { class: 'soluk' }, 'Görev bilgilerini güncelleyin (ör. birim değişikliği).'),
    el('div', { class: 'form' },
      el('div', {}, el('p', { class: 'soluk' }, 'Unvan'), unvan),
      el('div', {}, el('p', { class: 'soluk' }, 'Birim'), birim),
      el('div', {}, el('p', { class: 'soluk' }, 'Rol'), rol)),
    el('div', { class: 'ikili' },
      el('button', { onclick: async () => {
        try { await api('PUT', '/ik/personel/' + p.id, { unvan: unvan.value, birim: birim.value, rol: rol.value }); ikListe(); }
        catch (e) { hata.textContent = e.message; }
      } }, 'Kaydet'),
      el('button', { class: 'ikincil', onclick: () => ikListe() }, 'Vazgeç')),
    hata,
  );
}

// ---------- Excel ile toplu yükleme: önce önizleme, sonra kayıt ----------
function ikExcel() {
  const dosya = el('input', { type: 'file', accept: '.xlsx' });
  const hata = el('p', { class: 'hata' });
  const sonuc = el('div');
  const gonder = async onizle => {
    if (!dosya.files[0]) { hata.textContent = 'Önce Excel dosyasını seçin'; return; }
    hata.textContent = '';
    const form = new FormData(); form.append('dosya', dosya.files[0]);
    try {
      const r = await api('POST', '/ik/personel/toplu' + (onizle ? '?onizle=1' : ''), form);
      if (onizle) {
        sonuc.replaceChildren(
          el('h2', {}, 'Önizleme'),
          el('table', {},
            el('tr', {}, ['Satır', 'Ad soyad', 'Telefon', 'Unvan', 'Birim', 'Kontrol'].map(b => el('th', {}, b))),
            r.satirlar.map(s => el('tr', {}, el('td', {}, String(s.satir)), el('td', {}, s.ad_soyad), el('td', {}, s.telefon),
              el('td', {}, s.unvan || '-'), el('td', {}, s.birim || '-'),
              el('td', {}, s.hata ? etiket([s.hata, 'acil']) : etiket(['Hazır', 'bagisik']))))),
          el('p', { class: 'soluk' }, `${r.eklenecek} kişi eklenecek. Hatalı satırlar eklenmez; düzeltip dosyayı tekrar yükleyebilirsiniz.`),
          r.eklenecek ? el('button', { onclick: () => gonder(false) }, `${r.eklenecek} kişiyi ekle ve SMS daveti gönder`) : null);
      } else {
        sonuc.replaceChildren(el('p', { class: 'basari' }, `✓ ${r.eklenen} kişi eklendi, SMS davetleri gönderildi.`),
          r.hatali.length ? el('p', { class: 'soluk' }, `${r.hatali.length} satır eklenmedi (hatalı).`) : null,
          el('button', { class: 'ikincil', onclick: () => ikListe() }, 'Personel listesine git'));
      }
    } catch (e) { hata.textContent = e.message; }
  };
  ikPanel('excel',
    el('h1', {}, 'Excel ile toplu yükleme'),
    el('ol', { class: 'adimlar' },
      el('li', {}, 'Şablonu indirin: ', el('a', { href: 'personel_sablonu.xlsx', download: 'personel_sablonu.xlsx' }, 'personel_sablonu.xlsx')),
      el('li', {}, 'Sütunlar: Ad Soyad · Telefon · Unvan · Birim. Başlık satırını silmeyin.'),
      el('li', {}, 'Dosyayı seçip "Kontrol et"e basın; hangi satırların ekleneceğini görün.'),
      el('li', {}, 'Excel ile eklenenler "Çalışan" rolündedir. Hekim, İK ve yönetici şifre gerektirdiği için "Personel ekle"den eklenir.')),
    dosya,
    el('button', { onclick: () => gonder(true) }, 'Kontrol et'),
    hata, sonuc,
  );
}
