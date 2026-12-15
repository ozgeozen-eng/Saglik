// =============================================================
// HASTANE YÖNETİMİ PANELİ (web) - sadece ANONİM istatistik
// Her göstergenin altında "bu ne demek?" açıklaması vardır.
// =============================================================

const YONETIM_MENU = () => [
  ['genel', 'Genel durum', yonetimGenel],
  ['rapor', 'Denetim raporu', yonetimRapor],
];
const yonetimPanel = (aktif, ...icerik) => panel('Hastane yönetimi', YONETIM_MENU(), aktif, ...icerik);
const AY_AD = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const TUR_KISA = { igne_kesici: 'İğne / kesici alet', sicrama: 'Göze / ağza sıçrama', yarali_deri: 'Yaralı deri', solunum: 'Solunum yolu' };

// Sayıları sade cümlelere çeviren yardımcı
function yorum(metin) { return el('p', { class: 'yorum' }, metin); }

async function yonetimGenel() {
  const s = await api('GET', '/yonetim/istatistik');
  const g = s.genel;
  const testOran = yuzdeHesapla(s.testler.yapilan, s.testler.tarihi_gelen);
  const muayeneOran = yuzdeHesapla(s.muayene.guncel, s.muayene.calisan);
  const enCokBirim = s.birimler.find(b => b.birim !== 'Diğer birimler');
  const enCokTur = s.turler[0];
  const enDusukAsi = [...s.bagisiklik].sort((a, b) => a.bagisik / a.calisan - b.bagisik / b.calisan)[0];
  const maxBirim = Math.max(1, ...s.birimler.map(b => b.sayi));
  const maxTur = Math.max(1, ...s.turler.map(t => t.sayi));
  const maxAy = Math.max(1, ...s.aylik.map(a => a.sayi));

  yonetimPanel('genel',
    el('h1', {}, 'Genel durum · son 12 ay'),
    el('p', { class: 'not' }, `Bu ekranda kişi adı yoktur; yalnızca toplam sayılar gösterilir. ${s.en_az_grup} kişiden/olaydan küçük gruplar "Diğer" altında birleştirilir, böylece kimin temas yaşadığı tahmin edilemez.`),

    el('div', { class: 'kutular' },
      kutu('Riskli temas bildirimi', g.toplam_temas, 'Son 12 ayda çalışanların bildirdiği iğne batması, sıçrama ve solunum yolu temasları'),
      kutu('Zamanında yapılan takip testi', `%${testOran}`, `Tarihi gelen ${s.testler.tarihi_gelen} testin ${s.testler.yapilan}'i yapıldı`, testOran >= 90 ? 'yesil' : 'sari'),
      kutu('Hekimin karar süresi', `${g.ort_hekim_karar_saat ?? '-'} saat`, 'Bildirimden takip planının onaylanmasına kadar geçen ortalama süre'),
      kutu('Muayenesi güncel çalışan', `%${muayeneOran}`, `${s.muayene.calisan} çalışandan ${s.muayene.guncel}'inin yıllık muayenesi zamanında yapılmış`, muayeneOran >= 90 ? 'yesil' : 'sari')),

    el('h2', {}, 'Kısaca ne görüyoruz?'),
    el('ul', { class: 'ozet-liste' },
      enCokBirim ? el('li', {}, `En çok riskli temas `, el('b', {}, enCokBirim.birim), ` biriminde yaşanıyor (${enCokBirim.sayi} bildirim). Önleme eğitimine buradan başlanabilir.`) : null,
      enCokTur ? el('li', {}, `Temasların `, el('b', {}, `%${yuzdeHesapla(enCokTur.sayi, g.toplam_temas)}`), `'i ${TUR_KISA[enCokTur.temas_turu].toLocaleLowerCase('tr')} kaynaklı.`) : null,
      enDusukAsi ? el('li', {}, `Bağışıklığı en düşük hastalık `, el('b', {}, HASTALIK[enDusukAsi.hastalik]), `: çalışanların sadece %${yuzdeHesapla(enDusukAsi.bagisik, enDusukAsi.calisan)}'si bağışık.`) : null,
      el('li', {}, `Devam eden takip: ${g.devam_eden}, tamamlanan: ${g.tamamlanan}.`)),

    el('div', { class: 'iki-sutun' },
      el('div', { class: 'kart' },
        el('h2', {}, 'Birimlere göre riskli temas'),
        s.birimler.map(b => cubuk(b.birim, b.sayi, maxBirim)),
        yorum('Hangi birimde daha çok temas yaşandığını gösterir. Çubuk uzunsa o birimde önlem (eğitim, güvenli enjektör, kesici alet kutusu) öncelikli olmalıdır.')),
      el('div', { class: 'kart' },
        el('h2', {}, 'Temas türleri'),
        s.turler.map(t => cubuk(TUR_KISA[t.temas_turu], t.sayi, maxTur, '', t.temas_turu === 'solunum' ? 'mor' : 'kirmizi')),
        yorum('Kırmızılar kan yoluyla (Hepatit B, C, HIV riski), mor solunum yoluyla (kızamık, suçiçeği) temaslardır.'))),

    el('div', { class: 'kart' },
      el('h2', {}, 'Aşı ile korunma oranı'),
      s.bagisiklik.map(b => {
        const oran = yuzdeHesapla(b.bagisik, b.calisan);
        return cubuk(HASTALIK[b.hastalik], oran, 100, '%', oran >= 90 ? 'yesil' : oran >= 70 ? 'sari' : 'kirmizi');
      }),
      yorum('Çalışanların yüzde kaçının o hastalığa karşı bağışık olduğunu gösterir. Yeşil %90 ve üzeri, sarı %70-89, kırmızı %70\'in altı. Kaydı olmayan çalışan "bağışık değil" sayılır; düşük oran aşı kampanyası gerektiğini gösterir.')),

    el('div', { class: 'kart' },
      el('h2', {}, 'Aylara göre riskli temas'),
      el('div', { class: 'aylik' }, s.aylik.map(a => el('div', { class: 'ay' },
        el('span', { class: 'sayi' }, String(a.sayi)),
        el('div', { class: 'sutun', style: `height:${Math.round((a.sayi / maxAy) * 100)}%` }),
        el('span', { class: 'soluk' }, AY_AD[Number(a.ay.slice(5)) - 1])))),
      yorum('Bildirimler artıyorsa iki anlamı olabilir: gerçekten daha çok temas oluyor ya da çalışanlar artık daha çok bildiriyor. Sistemin ilk aylarında artış beklenir; çünkü önceden bildirilmeyen temaslar görünür hale gelir.')),

    el('button', { class: 'ikincil', onclick: yonetimRapor }, 'Denetim raporunu oluştur →'),
  );
}

// ---------- Denetim raporu (yazdır / PDF) ----------
async function yonetimRapor() {
  const r = await api('GET', '/yonetim/rapor');
  const g = r.genel;
  const satir = (no, baslik, deger) => el('tr', {}, el('td', {}, no), el('td', {}, baslik), el('td', {}, el('b', {}, String(deger))));
  yonetimPanel('rapor',
    el('div', { class: 'ust yazdirma' },
      el('h1', {}, 'Denetim raporu'),
      el('button', { class: 'kucuk', onclick: () => window.print() }, 'Yazdır / PDF olarak kaydet')),
    el('div', { class: 'rapor' },
      el('h2', {}, 'İSG Riskli Temas ve Bağışıklama Raporu'),
      el('p', { class: 'soluk' }, `${r.hastane.ad} · Tehlike sınıfı: çok tehlikeli · Dönem: son 12 ay · Hazırlanma: ${new Date(r.hazirlanma).toLocaleString('tr-TR')}`),
      el('p', { class: 'soluk' }, 'Bu rapor anonimdir; kişi bilgisi içermez.'),
      el('table', {},
        el('tr', {}, el('th', {}, '#'), el('th', {}, 'Gösterge'), el('th', {}, 'Değer')),
        satir('1', 'Bildirilen riskli temas', g.toplam_temas),
        satir('2', 'Takibi tamamlanan / devam eden', `${g.tamamlanan} / ${g.devam_eden}`),
        satir('3', 'Zamanında yapılan takip testi', `%${yuzdeHesapla(r.testler.yapilan, r.testler.tarihi_gelen)} (${r.testler.yapilan}/${r.testler.tarihi_gelen})`),
        satir('4', 'Ortalama hekim karar süresi', `${g.ort_hekim_karar_saat ?? '-'} saat`),
        satir('5', 'Koruyucu eldivenle yaşanan temas', `%${yuzdeHesapla(g.eldivenli, g.toplam_temas)}`),
        satir('6', 'Yıllık muayenesi güncel çalışan', `%${yuzdeHesapla(r.muayene.guncel, r.muayene.calisan)} (${r.muayene.guncel}/${r.muayene.calisan})`)),
      el('h2', {}, 'Hastalık bazında bağışıklık'),
      el('table', {}, el('tr', {}, ['Hastalık', 'Bağışık çalışan', 'Oran'].map(b => el('th', {}, b))),
        r.bagisiklik.map(b => el('tr', {}, el('td', {}, HASTALIK[b.hastalik]), el('td', {}, `${b.bagisik} / ${b.calisan}`),
          el('td', {}, `%${yuzdeHesapla(b.bagisik, b.calisan)}`)))),
      el('h2', {}, 'Birim ve temas türü dağılımı'),
      el('table', {}, el('tr', {}, el('th', {}, 'Birim'), el('th', {}, 'Bildirim')),
        r.birimler.map(b => el('tr', {}, el('td', {}, b.birim), el('td', {}, String(b.sayi))))),
      el('table', {}, el('tr', {}, el('th', {}, 'Temas türü'), el('th', {}, 'Bildirim')),
        r.turler.map(t => el('tr', {}, el('td', {}, TUR_KISA[t.temas_turu]), el('td', {}, String(t.sayi))))),
      el('p', { class: 'soluk' }, '6331 sayılı İş Sağlığı ve Güvenliği Kanunu kapsamındaki denetimlerde özet bilgi olarak kullanılabilir.')),
  );
}
