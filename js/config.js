/**
 * Config - NO SECRETS HERE
 * After deploying Apps Script as Web App, paste the URL below.
 * The URL itself is public (anyone can call the API with proper tokens).
 */
const CONFIG = {
  // Ganti dengan URL Web App dari Google Apps Script setelah deploy
  API_URL: 'https://script.google.com/macros/s/AKfycby40DayAGdOizfW4iJwhkvo662G4e2DtfOOZjMVoIAb7QMKHWQ9leH3OC87em-Mca7PoA/exec',
  
  APP_NAME: 'Toko Merona 10rb',
  DOMAIN: 'https://10rb.silverhawk.web.id',
  PARENT_SITE: 'https://silverhawk.web.id',
  
  DEFAULT_PRICE: 10000,
  TOKO_SHARE: 1000,
  
  // tips yang muncul saat proses simpan
  SAVE_TIPS: [
    'Tips: Produk yang laku pagi biasanya lebih cepat habis di jam 08-10.',
    'Tahukah Anda? Ibu-ibu yang konsisten menitip 3-4 jenis biasanya omzet lebih stabil.',
    'Saran: Turunkan harga 1-2 jam sebelum tutup jika stok masih banyak.',
    'Info: Pembayaran ke penitip dilakukan sore hari setelah stok dihitung ulang.',
    'Fakta: Rata-rata 60-70% stok laku sebelum jam 11 jika produk favorit.',
    'Ingat: Foto produk yang jelas membantu pembeli memutuskan lebih cepat.',
    'Catatan: Pre-order malam hari membantu Anda merencanakan stok lebih akurat.',
    'Saran: Cek stok via tombol Refresh setiap 30-60 menit untuk keputusan cepat.'
  ]
};
