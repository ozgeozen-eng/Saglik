// =============================================================
// İŞ YERİ HEKİMİ PANELİ (web) - soldaki menü
// Bugün · Temas bildirimleri · Takip testleri · Aşı/sonuç onayları · Eksik bağışıklık
// Çalışanlar · Periyodik muayene · Birim analizi · Kural tablosu · Kullanıcı ekle · Bildirimler
// =============================================================

const HEKIM_MENU = () => [
  ['bugun', 'Bugün', hekimBugun],
  ['temas', 'Temas bildirimleri', hekimTemasListesi],
  ['adim', 'Takip testleri', hekimAdimlar],
  ['belge', 'Aşı / sonuç onayları', belgeOnayEkrani],
  ['eksik', 'Eksik bağışıklık', eksikBagisiklikEkrani],
  ['calisan', 'Çalışanlar', hekimCalisanlar],
  ['muayene', 'Periyodik muayene', hekimMuayeneler],
  ['analiz', 'Birim analizi', hekimAnaliz],
  ['kural', 'Kural tablosu', hekimKurallar],
  ['kullanici', 'Kullanıcı ekle', hekimKullaniciEkle],
  ['bildirim', 'Bildirimler', () => bildirimListesiEkrani('İş yeri hekimi', HEKIM_MENU())],
];
const hekimPanel = (aktif, ...icerik) => panel('İş yeri hekimi', HEKIM_MENU(), aktif, ...icerik);

// ---------- Bugün: tek bakışta yapılacaklar ----------
async function hekimBugun() {
  const o = await api('GET', '/hekim/ozet');
  const { okunmamis } = await api('GET', '/bildirimler');
  const git = fn => ({ onclick: () => fn(), style: 'cursor:pointer' });
  hekimPanel('bugun',
    el('h1', {}, 'Bugün'),
    el('p', { class: 'soluk' }, new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })),
    el('div', { class: 'kutular' },
      el('div', git(hekimTemasListesi), kutu('Yeni temas bildirimi', o.yeni_temas, 'Takip planı onayınızı bekliyor', o.yeni_temas ? 'kirmizi' : '')),
      el('div', git(hekimAdimlar), kutu('Geciken test', o.geciken_test, 'Tarihi geçti, yapılmadı', o.geciken_test ? 'kirmizi' : '')),
      el('div', git(hekimAdimlar), kutu('Bu hafta yapılacak test', o.bu_hafta_test, 'Önümüzdeki 7 gün')),
      el('div', git(belgeOnayEkrani), kutu('Onay bekleyen aşı/sonuç', o.bekleyen_kayit, 'Çalışanların yüklediği belgeler')),
      el('div', git(hekimMuayeneler), kutu('Muayenesi gecikmiş', o.geciken_muayene, 'Yıllık muayene zamanı geçti', o.geciken_muayene ? 'sari' : ''))),
    okunmamis ? el('p', { class: 'not' }, `${okunmamis} okunmamış bildiriminiz var. Soldaki "Bildirimler"den görebilirsiniz.`) : null,
    el('p', { class: 'soluk' }, 'Kutulara tıklayarak ilgili listeye gidebilirsiniz.'),
  );
}

// ---------- Temas bildirimleri (plan onayı) ----------
async function hekimTemasListesi() {
  const liste = await api('GET', '/hekim/bildirimler');
  hekimPanel('temas',
    el('h1', {}, 'Onay bekleyen temas bildirimleri'),
    liste.length === 0 ? el('p', { class: 'soluk' }, 'Bekleyen bildirim yok') :
    el('table', {},
      el('tr', {}, ['Tarih', 'Çalışan', 'Birim', 'Temas', ''].map(b => el('th', {}, b))),
      liste.map(b => el('tr', {},
        el('td', {}, tarihYaz(b.olay_zamani)),
        el('td', {}, b.ad_soyad),
        el('td', {}, b.birim || '-'),
        el('td', {}, b.acil ? el('span', { class: 'etiket acil' }, 'ACİL') : null, ' ', TEMAS[b.temas_turu].split(' /')[0]),
        el('td', {}, el('button', { class: 'kucuk', onclick: () => hekimDetay(b.id) }, 'Aç'))))),
  );
}

async function hekimDetay(id) {
  const { bildirim: b, adimlar, bagisiklik } = await api('GET', '/hekim/bildirimler/' + id);
  const gerekce = el('textarea', { placeholder: 'Ret gerekçesi (zorunlu)', rows: '2' });
  const hata = el('p', { class: 'hata' });
  const karar = async (yol, govde) => {
    try { await api('POST', `/hekim/bildirimler/${id}/${yol}`, govde); hekimTemasListesi(); }
    catch (e) { hata.textContent = e.message; }
  };
  hekimPanel('temas',
    el('h1', {}, `Bildirim #${b.id} · ${b.ad_soyad}`),
    el('p', { class: 'soluk' }, `${TEMAS[b.temas_turu]}${b.hastalik ? ' (' + HASTALIK[b.hastalik] + ')' : ''} · ${b.birim || ''} · ${b.ne_yaparken || ''}`),
    el('h2', {}, 'Çalışanın bağışıklığı'),
    bagisiklik.map(x => el('div', { class: 'satir' }, HASTALIK[x.hastalik],
      el('span', { class: 'etiket ' + x.durum }, DURUM[x.durum] + (x.antikor_degeri ? ` (${x.antikor_degeri})` : '')))),
    el('h2', {}, 'Önerilen takip planı (kural tablosundan)'),
    el('table', {}, el('tr', {}, el('th', {}, 'Tarih'), el('th', {}, 'Yapılacak')),
      adimlar.map(a => el('tr', {}, el('td', {}, tarihYaz(a.planlanan_tarih)),
        el('td', {}, a.acil ? el('span', { class: 'etiket acil' }, 'ACİL') : null, ' ', a.yapilacak)))),
    el('button', { onclick: () => karar('onayla') }, 'Planı onayla ve çalışana gönder'),
    gerekce,
    el('button', { class: 'ikincil', onclick: () => karar('reddet', { gerekce: gerekce.value }) }, 'Reddet'),
    hata,
  );
}

// ---------- Takip testleri: geciken ve bu hafta ----------
async function hekimAdimlar() {
  const liste = await api('GET', '/hekim/adimlar');
  const geciken = liste.filter(a => a.geciken);
  const yaklasan = liste.filter(a => !a.geciken);
  const tablo = rows => el('table', {},
    el('tr', {}, ['Planlanan', 'Çalışan', 'Yapılacak', ''].map(b => el('th', {}, b))),
    rows.map(a => el('tr', {},
      el('td', {}, tarihYaz(a.planlanan_tarih)),
      el('td', {}, el('a', { class: 'bag', onclick: () => hekimCalisanKarti(a.calisan_id) }, a.ad_soyad), el('br'), el('span', { class: 'soluk' }, a.birim || '')),
      el('td', {}, a.yapilacak),
      el('td', {}, el('button', { class: 'kucuk', onclick: async () => { await api('POST', `/hekim/adimlar/${a.id}/tamamla`); hekimAdimlar(); } }, 'Yapıldı')))));
  hekimPanel('adim',
    el('h1', {}, 'Takip testleri'),
    el('p', { class: 'soluk' }, 'Test yapıldığında "Yapıldı"ya basın. Bir takibin bütün testleri bitince takip kendiliğinden tamamlanır.'),
    el('h2', {}, `Geciken (${geciken.length})`),
    geciken.length ? tablo(geciken) : el('p', { class: 'soluk' }, 'Geciken test yok'),
    el('p', { class: 'soluk' }, 'Geciken her test için size ayrıca bildirim gönderilir.'),
    el('h2', {}, `Bu hafta (${yaklasan.length})`),
    yaklasan.length ? tablo(yaklasan) : el('p', { class: 'soluk' }, 'Bu hafta test yok'),
    el('p', { class: 'soluk' }, 'Çalışanlara testten 2 gün önce SMS ve uygulama bildirimi gider.'),
  );
}

// ---------- Aşı / sonuç onayları ----------
async function belgeOnayEkrani() {
  const liste = await api('GET', '/hekim/bagisiklik-kayitlari');
  const hata = el('p', { class: 'hata' });
  hekimPanel('belge',
    el('h1', {}, 'Onay bekleyen aşı / sonuç kayıtları'),
    el('p', { class: 'soluk' }, 'Belgeyi kontrol edin, onaylarken çalışanın bu hastalığa karşı güncel durumunu seçin.'),
    liste.length === 0 ? el('p', { class: 'soluk' }, 'Bekleyen kayıt yok') :
    el('table', {},
      el('tr', {}, ['Çalışan', 'Kayıt', 'Tarih', 'Belge', 'Karar'].map(b => el('th', {}, b))),
      liste.map(r => {
        const sonuc = el('select', {}, ['bagisik', 'eksik', 'bilinmiyor'].map(d => el('option', { value: d }, 'Sonuç: ' + DURUM[d])));
        const gerekce = el('input', { placeholder: 'Ret gerekçesi' });
        const karar = async (yol, govde) => {
          try { await api('POST', `/hekim/bagisiklik-kayitlari/${r.id}/${yol}`, govde); belgeOnayEkrani(); }
          catch (e) { hata.textContent = e.message; }
        };
        return el('tr', {},
          el('td', {}, r.ad_soyad, el('br'), el('span', { class: 'soluk' }, r.birim || '')),
          el('td', {}, `${HASTALIK[r.hastalik]} · ${KAYIT_TURU[r.kayit_turu]}`, r.antikor_degeri != null ? ` (${r.antikor_degeri})` : ''),
          el('td', {}, tarihYaz(r.tarih)),
          el('td', {}, r.belge_var ? el('button', { class: 'kucuk ikincil', onclick: () => belgeAc('/hekim/belge/' + r.id) }, 'Aç') : '—'),
          el('td', { class: 'karar' }, sonuc, el('button', { class: 'kucuk', onclick: () => karar('onayla', { sonuc_durum: sonuc.value }) }, 'Onayla'),
            gerekce, el('button', { class: 'kucuk ikincil', onclick: () => karar('reddet', { gerekce: gerekce.value }) }, 'Reddet')));
      })),
    hata,
  );
}

// ---------- Eksik bağışıklık + akıllı aşı önerisi ----------
const VARSAYILAN_ONERI = {
  hepatit_b: 'Hepatit B aşınızın tamamlanması / Anti-HBs testi önerilir. İş yeri hekimliğine başvurun.',
  kizamik: 'KKK aşısı veya kızamık antikor testi önerilir. İş yeri hekimliğine başvurun.',
  kizamikcik: 'KKK aşısı (eksik doz) önerilir. İş yeri hekimliğine başvurun.',
  kabakulak: 'KKK aşısı veya kabakulak antikor testi önerilir. İş yeri hekimliğine başvurun.',
  sucicegi: 'Suçiçeği antikor testi, gerekirse aşı önerilir. İş yeri hekimliğine başvurun.',
};

async function eksikBagisiklikEkrani() {
  const liste = await api('GET', '/hekim/eksik-bagisiklik');
  const hata = el('p', { class: 'hata' });
  hekimPanel('eksik',
    el('h1', {}, `Bağışıklığı tam olmayanlar (${liste.length})`),
    el('p', { class: 'not' }, 'Liste sistemce hazırlanır. Öneri, siz "Gönder"e basmadan çalışana gitmez; gönderince çalışana SMS ve uygulama bildirimi gider.'),
    liste.length === 0 ? el('p', { class: 'soluk' }, 'Eksik bağışıklık yok') :
    el('table', {},
      el('tr', {}, ['Çalışan', 'Hastalık', 'Durum', 'Öneri metni', ''].map(b => el('th', {}, b))),
      liste.map(x => {
        const metin = el('input', { value: VARSAYILAN_ONERI[x.hastalik] });
        return el('tr', {},
          el('td', {}, el('a', { class: 'bag', onclick: () => hekimCalisanKarti(x.calisan_id) }, x.ad_soyad), el('br'), el('span', { class: 'soluk' }, x.birim || '')),
          el('td', {}, HASTALIK[x.hastalik], x.antikor_degeri != null ? el('span', { class: 'soluk' }, ` (antikor ${x.antikor_degeri})`) : null),
          el('td', {}, etiket([DURUM[x.durum], x.durum])),
          el('td', {}, metin),
          el('td', {}, el('button', { class: 'kucuk', onclick: async () => {
            try { await api('POST', '/hekim/asi-onerisi', { calisan_id: x.calisan_id, hastalik: x.hastalik, oneri: metin.value }); eksikBagisiklikEkrani(); }
            catch (e) { hata.textContent = e.message; }
          } }, 'Gönder')));
      })),
    hata,
  );
}

// ---------- Çalışanlar ve çalışan kartı ----------
async function hekimCalisanlar(ara = '') {
  const liste = await api('GET', '/hekim/calisanlar?ara=' + encodeURIComponent(ara));
  const arama = el('input', { placeholder: 'İsim veya birim ara', value: ara });
  arama.addEventListener('keydown', e => { if (e.key === 'Enter') hekimCalisanlar(arama.value); });
  hekimPanel('calisan',
    el('h1', {}, `Çalışanlar (${liste.length})`),
    el('div', { class: 'ikili' }, arama, el('button', { class: 'kucuk', onclick: () => hekimCalisanlar(arama.value) }, 'Ara')),
    el('table', {},
      el('tr', {}, ['Ad soyad', 'Unvan', 'Birim', 'Eksik bağışıklık', 'Aktif takip', ''].map(b => el('th', {}, b))),
      liste.map(c => el('tr', {},
        el('td', {}, c.ad_soyad), el('td', {}, c.unvan || '-'), el('td', {}, c.birim || '-'),
        el('td', {}, c.eksik_bagisiklik ? etiket([`${c.eksik_bagisiklik} hastalık`, 'eksik']) : etiket(['Tam', 'bagisik'])),
        el('td', {}, c.aktif_takip ? String(c.aktif_takip) : '—'),
        el('td', {}, el('button', { class: 'kucuk', onclick: () => hekimCalisanKarti(c.id) }, 'Kart'))))),
  );
}

async function hekimCalisanKarti(id) {
  const k = await api('GET', '/hekim/calisanlar/' + id);
  const tarih = el('input', { type: 'date', max: bugun() });
  const notlar = el('input', { placeholder: 'Not (isteğe bağlı)' });
  const hata = el('p', { class: 'hata' });
  hekimPanel('calisan',
    el('a', { class: 'bag', onclick: () => hekimCalisanlar() }, '← Çalışanlar'),
    el('h1', {}, k.calisan.ad_soyad),
    el('p', { class: 'soluk' }, `${k.calisan.unvan || ''} · ${k.calisan.birim || ''}` + (k.calisan.ise_giris ? ` · İşe giriş: ${tarihYaz(k.calisan.ise_giris)}` : '')),
    el('div', { class: 'iki-sutun' },
      el('div', {},
        el('h2', {}, 'Bağışıklama'),
        el('table', {}, el('tr', {}, ['Hastalık', 'Kayıt', 'Durum'].map(b => el('th', {}, b))),
          k.bagisiklik.map(b => el('tr', {}, el('td', {}, HASTALIK[b.hastalik]),
            el('td', {}, [b.doz_sayisi ? `${b.doz_sayisi} doz` : null, b.antikor_degeri != null ? `Antikor ${b.antikor_degeri}` : null].filter(Boolean).join(' · ') || '—'),
            el('td', {}, etiket([DURUM[b.durum], b.durum]))))),
        el('h2', {}, 'Temas geçmişi'),
        k.temaslar.length ? el('table', {}, k.temaslar.map(t => el('tr', {},
          el('td', {}, tarihYaz(t.olay_zamani)), el('td', {}, TEMAS[t.temas_turu].split(' /')[0].split(',')[0]),
          el('td', {}, etiket(BILDIRIM_DURUM[t.durum]))))) : el('p', { class: 'soluk' }, 'Temas kaydı yok')),
      el('div', {},
        el('h2', {}, 'Periyodik muayene'),
        el('div', { class: 'satir' }, 'Sonraki muayene',
          k.sonraki_muayene ? el('span', {}, tarihYaz(k.sonraki_muayene), ' ', etiket(MUAYENE_DURUM_H[k.muayene_durumu])) : etiket(['Kayıt yok', 'acil'])),
        k.muayeneler.map(m => el('div', { class: 'satir' }, tarihYaz(m.tarih), el('span', { class: 'soluk' }, m.notlar || ''))),
        el('p', { class: 'soluk' }, 'Yeni muayene kaydı'),
        tarih, notlar,
        el('button', { class: 'kucuk', onclick: async () => {
          try { await api('POST', '/hekim/muayene', { calisan_id: id, tarih: tarih.value, notlar: notlar.value }); hekimCalisanKarti(id); }
          catch (e) { hata.textContent = e.message; }
        } }, 'Muayeneyi kaydet'),
        hata)),
  );
}

// ---------- Periyodik muayene listesi ----------
const MUAYENE_DURUM_H = { gecikmis: ['Gecikmiş', 'acil'], yaklasiyor: ['30 gün içinde', 'eksik'], guncel: ['Güncel', 'bagisik'], kayit_yok: ['Kayıt yok', 'acil'] };

async function hekimMuayeneler() {
  const liste = await api('GET', '/hekim/muayeneler');
  const say = d => liste.filter(m => m.durum === d).length;
  hekimPanel('muayene',
    el('h1', {}, 'Periyodik muayene'),
    el('p', { class: 'soluk' }, 'Hastaneler İSG mevzuatında "çok tehlikeli" sınıfta olduğu için muayene yılda birdir. Sonraki tarih son muayeneden otomatik hesaplanır; 30 gün kala çalışana hatırlatma gider.'),
    el('div', { class: 'kutular' },
      kutu('Gecikmiş / kaydı yok', say('gecikmis') + say('kayit_yok'), 'Hemen çağrılmalı', 'kirmizi'),
      kutu('30 gün içinde', say('yaklasiyor'), 'Hatırlatma gönderildi', 'sari'),
      kutu('Güncel', say('guncel'), 'Bir şey yapmaya gerek yok')),
    el('table', {},
      el('tr', {}, ['Çalışan', 'Birim', 'Son muayene', 'Sonraki', 'Durum', ''].map(b => el('th', {}, b))),
      liste.map(m => el('tr', {},
        el('td', {}, m.ad_soyad), el('td', {}, m.birim || '-'),
        el('td', {}, m.son ? tarihYaz(m.son) : '—'), el('td', {}, m.sonraki ? tarihYaz(m.sonraki) : '—'),
        el('td', {}, etiket(MUAYENE_DURUM_H[m.durum])),
        el('td', {}, el('button', { class: 'kucuk ikincil', onclick: () => hekimCalisanKarti(m.calisan_id) }, 'Kaydet'))))),
  );
}

// ---------- Birim analizi ----------
async function hekimAnaliz() {
  const { birimler, ne_yaparken } = await api('GET', '/hekim/analiz');
  const enBuyuk = Math.max(1, ...birimler.map(b => b.toplam));
  const enBuyuk2 = Math.max(1, ...ne_yaparken.map(n => n.sayi));
  hekimPanel('analiz',
    el('h1', {}, 'Birim bazlı temas analizi (son 12 ay)'),
    el('p', { class: 'soluk' }, 'Hangi birimde ve hangi iş sırasında temas yaşandığını gösterir; eğitim ve önleme çalışmalarını nereye yoğunlaştıracağınıza yardım eder.'),
    el('div', { class: 'iki-sutun' },
      el('div', {}, el('h2', {}, 'Birimlere göre'), birimler.map(b => cubuk(b.birim || '—', b.toplam, enBuyuk))),
      el('div', {}, el('h2', {}, 'Ne yaparken (kan yoluyla temaslar)'), ne_yaparken.map(n => cubuk(n.ne_yaparken, n.sayi, enBuyuk2, '', 'mor')))),
    el('h2', {}, 'Birim × temas türü'),
    el('table', {},
      el('tr', {}, ['Birim', 'Toplam', 'İğne/kesici', 'Sıçrama', 'Yaralı deri', 'Solunum', 'Eldivensiz'].map(b => el('th', {}, b))),
      birimler.map(b => el('tr', {}, el('td', {}, b.birim || '—'), el('td', {}, el('b', {}, String(b.toplam))),
        el('td', {}, String(b.igne_kesici)), el('td', {}, String(b.sicrama)), el('td', {}, String(b.yarali_deri)),
        el('td', {}, String(b.solunum)), el('td', {}, String(b.eldivensiz))))),
  );
}

// ---------- Kural tablosu (hekim düzenler) ----------
const KOSUL_AD = { her_durumda: 'Her durumda', hepatit_b_bagisik_degil: 'Hepatit B bağışık değilse', bagisiklik_yok: 'O hastalığa bağışıklık yoksa' };
const GRUP_AD = { kan: 'Kan yoluyla temas', solunum: 'Solunum yoluyla temas' };

async function hekimKurallar() {
  const kurallar = await api('GET', '/hekim/kurallar');
  const hata = el('p', { class: 'hata' });
  const secim = (secenekler, deger) => el('select', {}, Object.entries(secenekler).map(([k, v]) => {
    const o = el('option', { value: k }, v); if (k === deger) o.selected = true; return o;
  }));
  const satir = k => {
    const grup = secim(GRUP_AD, k?.temas_grubu || 'kan');
    const kosul = secim(KOSUL_AD, k?.kosul || 'her_durumda');
    const yapilacak = el('input', { value: k?.yapilacak || '', placeholder: 'Ör. 3. ay kontrol: Anti-HCV, Anti-HIV' });
    const gun = el('input', { type: 'number', min: '0', value: String(k?.kac_gun_sonra ?? 0), style: 'width:80px' });
    const acil = el('input', { type: 'checkbox', style: 'width:auto' }); acil.checked = Boolean(k?.acil);
    const aktif = el('input', { type: 'checkbox', style: 'width:auto' }); aktif.checked = k ? k.aktif : true;
    const kaydet = async () => {
      const govde = { temas_grubu: grup.value, kosul: kosul.value, yapilacak: yapilacak.value, kac_gun_sonra: Number(gun.value), acil: acil.checked, aktif: aktif.checked };
      try { k ? await api('PUT', '/hekim/kurallar/' + k.id, govde) : await api('POST', '/hekim/kurallar', govde); hekimKurallar(); }
      catch (e) { hata.textContent = e.message; }
    };
    return el('tr', { class: k && !k.aktif ? 'pasif' : '' }, el('td', {}, grup), el('td', {}, kosul), el('td', {}, yapilacak),
      el('td', {}, gun), el('td', {}, acil), el('td', {}, aktif),
      el('td', {}, el('button', { class: 'kucuk', onclick: kaydet }, k ? 'Kaydet' : 'Ekle')));
  };
  hekimPanel('kural',
    el('h1', {}, 'Kural tablosu'),
    el('p', { class: 'not' }, 'Tıbbi kurallar koda gömülü değildir; buradan siz belirlersiniz. Değişiklik sadece yeni bildirimlerin önerilen planını etkiler, onaylanmış planlar değişmez. Her değişiklik kayıt altına alınır.'),
    el('table', { class: 'kural' },
      el('tr', {}, ['Temas grubu', 'Koşul', 'Yapılacak', 'Kaç gün sonra', 'Acil', 'Aktif', ''].map(b => el('th', {}, b))),
      kurallar.map(satir),
      el('tr', {}, el('td', { colspan: '7' }, el('b', {}, 'Yeni kural'))),
      satir(null)),
    hata,
  );
}

// ---------- Kullanıcı ekle (hekim acil durumda tek kişi ekleyebilir) ----------
function hekimKullaniciEkle() {
  hekimPanel('kullanici', ...personelFormu(() => hekimKullaniciEkle(), 'Toplu ekleme İK panelinden yapılır. Hekim, örneğin yeni gelen bir stajyeri tek başına ekleyebilir.'));
}
