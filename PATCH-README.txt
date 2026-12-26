PATCH FEATURE — Toko Merona 10rb
Tanggal: 2026-12-26

Struktur folder = root repo. Unpack & overwrite.

FILE BARU:
  reset.html

FILE DIUBAH:
  index.html          - menu: Katalog, Panduan, Jadi Penitip, Masuk (rata kanan 1 baris)
  panduan.html        - nav + tombol "Jadi Penitip"
  login.html          - setelah 3x gagal password admin → tawarkan reset ke admin@silverhawk.web.id
  register.html       - phone leading zero
  admin.html          - tab Rekap Penitip + filter sale date (dari patch sebelumnya)
  supplier.html       - tab Rekap & Tanda Tangan
  css/styles.css      - nav-right + settlement/signature styles
  js/api.js           - endpoint reset + settlement
  js/admin.js         - search ready stok + settlement admin
  js/supplier.js      - settlement + signature pad
  js/catalog.js       - load more (dari patch sebelumnya)
  apps-script/Code.gs - asPhoneText, reset password email, Settlements sheet + API

DEPLOY:
1. Upload/overwrite file frontend ke GitHub Pages (repo root).
2. Paste isi apps-script/Code.gs ke project Apps Script → Deploy NEW version Web App.
3. Buka sekali ?action=init agar sheet Settlements dibuat.
4. Pastikan script Google login-nya boleh kirim email (MailApp) dari akun pemilik script.
5. Email reset dikirim ke admin@silverhawk.web.id — pastikan inbox itu aktif.

CATATAN:
- Skema bagian penitip = harga jual − Rp1.000 (jasa toko).
- Tanda tangan disimpan sebagai JPEG terkompres via endpoint upload yang sudah ada.
- Backup rekap menghasilkan file JSON di folder Drive foto aplikasi.
