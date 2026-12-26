PATCH — Toko Merona 10rb
========================
Tanggal: 2026-12-26

Isi file yang berubah (struktur sama dengan root repo):

  admin.html          → tambah input tanggal + label jumlah ready stok
  js/admin.js         → search Input Penjualan filter tanggal + only remaining > 0
  js/catalog.js       → fitur "Tampilkan lagi" (load more) + thumbnail w400

Cara deploy (GitHub Pages):
1. Unpack zip ini di root repo lokal (overwrite file yang sama).
2. Commit & push ke branch main.
3. Atau upload manual via GitHub web ke path yang sesuai.

Perubahan detail:
• Input Penjualan:
  - Filter tanggal (default hari ini)
  - Hanya produk ready stok (sisa > 0) status approved/partial
  - Search by nama / penitip / barcode tetap berfungsi
  - Menampilkan jumlah "(X ready)" di label

• Katalog publik:
  - Tampil awal 12 card (~1 layar)
  - Tombol "Tampilkan lagi (N tersisa)"
  - Info "Menampilkan X dari Y produk"
  - Thumbnail Drive memakai sz=w400 (lebih ringan)

Tidak perlu ubah backend Apps Script.
