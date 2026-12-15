// Veritabanı bağlantısı. Tüm dosyalar sorguları buradaki "db" üzerinden yapar.
const { Pool, types } = require('pg');

// DATE sütunlarını '2027-01-13' gibi düz metin olarak al.
// (Yoksa saat dilimi yüzünden Türkiye'de tarih bir gün geri kayabilir.)
types.setTypeParser(1082, deger => deger);

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Kullanım: const { rows } = await db.query('SELECT ... WHERE id = $1', [id]);
// $1, $2 ... yer tutucuları SQL enjeksiyonuna karşı korur; değeri asla metne gömmeyiz.
module.exports = {
  query: (sql, params) => pool.query(sql, params),
  pool,
};
