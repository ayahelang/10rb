/**
 * Config - NO SECRETS HERE
 * After deploying Apps Script as Web App, paste the URL below.
 */
const CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycby40DayAGdOizfW4iJwhkvo662G4e2DtfOOZjMVoIAb7QMKHWQ9leH3OC87em-Mca7PoA/exec',

  APP_NAME: 'Toko Merona 10rb',
  DOMAIN: 'https://10rb.silverhawk.web.id',
  PARENT_SITE: 'https://silverhawk.web.id',

  DEFAULT_PRICE: 10000,
  TOKO_SHARE: 1000,

  // Pembayaran pre-order (publik)
  PAYMENT: {
    qris_image: 'https://raw.githubusercontent.com/ayahelang/tes/main/qris.png',
    dana: '085156481013',
    gopay: '085158822803',
    admin_wa: '085159922358'
  },

  // tips saat proses
  SAVE_TIPS: [
    'Tips: Produk yang laku pagi biasanya lebih cepat habis di jam 06-09.',
    'Tahukah Anda? Konsisten menitip 3-4 jenis biasanya omzet lebih stabil.',
    'Saran: Turunkan harga 1-2 jam sebelum tutup (menjelang siang) jika stok masih banyak.',
    'Info: Pembayaran ke penitip dilakukan setelah jam 12 siang saat perhitungan.',
    'Fakta: Rata-rata banyak stok laku sebelum jam 11 jika produk favorit.',
    'Ingat: Foto produk yang jelas membantu pembeli memutuskan lebih cepat.',
    'Catatan: Pre-order malam hari membantu merencanakan stok lebih akurat.',
    'Saran: Cek stok via Refresh setiap 30-60 menit untuk keputusan cepat.'
  ]
};
