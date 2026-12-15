// Veritabanını kurar: veritabanı yoksa oluşturur, tabloları ve örnek veriyi yükler.
// Çalıştırma: npm run db:kur   (psql kurulu olmasına gerek yok)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

(async () => {
  const adres = new URL(process.env.DATABASE_URL);
  const vtAdi = adres.pathname.slice(1); // ör. dijital_nabiz

  // 1) Ana "postgres" veritabanına bağlan, bizimki yoksa oluştur
  const anaAdres = new URL(adres); anaAdres.pathname = '/postgres';
  const ana = new Client({ connectionString: anaAdres.toString() });
  await ana.connect();
  const { rowCount } = await ana.query('SELECT 1 FROM pg_database WHERE datname = $1', [vtAdi]);
  if (rowCount === 0) {
    await ana.query(`CREATE DATABASE "${vtAdi}"`);
    console.log(`"${vtAdi}" veritabanı oluşturuldu`);
  }
  await ana.end();

  // 2) Tabloları ve örnek veriyi yükle
  const vt = new Client({ connectionString: process.env.DATABASE_URL });
  await vt.connect();
  await vt.query('SET client_min_messages TO WARNING'); // "tablo yok, atlanıyor" mesajlarını gizle
  for (const dosya of ['schema.sql', 'seed.sql']) {
    await vt.query(fs.readFileSync(path.join(__dirname, dosya), 'utf8'));
    console.log(dosya + ' yüklendi');
  }
  // Deneme şifresi: web paneli kullananlar (hekim, İK, yönetici) için
  const { sifreOzetle } = require('../src/sifre');
  const { rows } = await vt.query("SELECT id FROM kullanicilar WHERE rol <> 'calisan'");
  for (const r of rows) {
    await vt.query('UPDATE kullanicilar SET sifre_hash = $1 WHERE id = $2', [sifreOzetle('Deneme123'), r.id]);
  }
  console.log('Hekim / İK / yönetici deneme şifresi: Deneme123');
  await vt.end();
  console.log('Veritabanı hazır. Şimdi: npm start');
})().catch(e => {
  console.error('Hata:', e.message);
  if (e.message.includes('password')) console.error('-> .env dosyasındaki şifreyi kontrol edin');
  if (e.code === 'ECONNREFUSED') console.error('-> PostgreSQL çalışmıyor olabilir');
  process.exit(1);
});
