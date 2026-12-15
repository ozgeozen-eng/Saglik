// Dijital Nabız sunucusu - giriş noktası
require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();
app.use(express.json());

// Arayüz dosyaları (PWA): client klasörü doğrudan sunulur
app.use(express.static(path.join(__dirname, '..', '..', 'client')));

// API yolları - her rol kendi dosyasında
app.use('/api/giris',   require('./routes/giris'));
app.use('/api/calisan', require('./routes/calisan'));
app.use('/api/hekim',   require('./routes/hekim'));
app.use('/api/ik',      require('./routes/ik'));
app.use('/api/yonetim', require('./routes/yonetim'));
app.use('/api/bildirimler', require('./routes/bildirimler'));

app.get('/api/saglik', (req, res) => res.json({ durum: 'çalışıyor' }));

// Beklenmeyen hatalar: ayrıntı sunucu kaydına, kullanıcıya sade mesaj
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ hata: 'Sunucu hatası' });
});

// Test dosyası app'i doğrudan kullanabilsin diye sadece doğrudan çalıştırınca dinle
if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Dijital Nabız http://localhost:${port} adresinde çalışıyor`));
  // Hatırlatıcı: açılışta ve sonra saatte bir
  const { hatirlaticiCalistir } = require('./hatirlatici');
  const calistir = () => hatirlaticiCalistir().catch(e => console.error('Hatırlatıcı hatası:', e.message));
  calistir();
  setInterval(calistir, 60 * 60 * 1000);
}

module.exports = app;
