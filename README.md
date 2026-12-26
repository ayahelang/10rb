# Toko Merona 10rb — Web App

Portal katalog & manajemen penitip jajanan serba Rp10.000.  
Deploy target: **GitHub Pages** repo `ayahelang/10rb` · custom domain `10rb.silverhawk.web.id`  
Bagian dari portal [silverhawk.web.id](https://silverhawk.web.id).

## Struktur Folder

```
10rb-webapp/
├── index.html          # Katalog publik
├── login.html
├── register.html
├── admin.html          # Panel admin toko
├── supplier.html       # Panel penitip
├── css/styles.css
├── js/
│   ├── config.js       # API_URL saja (tanpa rahasia)
│   ├── api.js
│   ├── utils.js
│   ├── catalog.js
│   ├── admin.js
│   └── supplier.js
├── assets/
│   ├── favicon.svg
│   ├── placeholder.svg
│   └── og-image.png    # (tambahkan sendiri 1200×630)
├── apps-script/
│   └── Code.gs         # Backend Google Apps Script
├── robots.txt
├── sitemap.xml
└── README.md
```

## Setup Google Apps Script (Database)

1. Buka [script.google.com](https://script.google.com) → New project.
2. Hapus kode default, paste seluruh isi `apps-script/Code.gs`.
3. **Project Settings** → Script properties → tambahkan:
   - `AUTH_SECRET` = string acak panjang (contoh: `merona-rahasia-2026-xyz...`)
4. Deploy → **New deployment** → Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Copy **Web app URL**.
6. Di file `js/config.js` ganti `API_URL` dengan URL tersebut.
7. Jalankan sekali function `getSpreadsheet` atau buka web app dengan `?action=init` agar spreadsheet & folder foto otomatis dibuat.
8. Default admin: username `admin` / password `admin123` → **segera ganti** lewat panel atau Script.

Spreadsheet & kolom dibuat otomatis. Anda bisa menambah/mengurangi kolom manual di Google Sheets; pastikan header baris 1 tetap sesuai jika menambah field baru di Code.gs.

## Deploy ke GitHub Pages

1. Buat repo `ayahelang/10rb` (atau push ke existing).
2. Upload seluruh isi folder ini (kecuali atau termasuk `apps-script/` — boleh disimpan di repo sebagai dokumentasi).
3. Settings → Pages → Source: Deploy from branch `main` / root (atau `/docs` jika Anda taruh di docs).
4. Custom domain: `10rb.silverhawk.web.id`
5. Di DNS (silverhawk.web.id) tambahkan CNAME / A record sesuai petunjuk GitHub Pages.
6. Setelah live, pastikan `js/config.js` sudah berisi API_URL yang benar.

## Fitur Utama

- **Publik**: katalog stok, filter tanggal & pencarian, pre-order (QRIS/DANA/GoPay), info turun harga.
- **Penitip**: registrasi, ajukan produk + foto (auto-resize), pantau stok real-time (tombol Refresh), profit kotor, turunkan harga, cetak bukti approval.
- **Admin**: input penjualan cepat (filter penitip / cari / barcode), approval qty aktual, CRUD akun, notifikasi, statistik profit toko.
- **Keamanan**: password di-hash, token HMAC, rahasia hanya di Script Properties. Tidak ada secret di GitHub.
- **UX**: simpan background + tips berguna, responsive, ringan (vanilla JS), SEO (meta, OG, robots, sitemap, JSON-LD).

## Catatan Teknis

- Tidak memakai localStorage jangka panjang; sessionStorage hanya untuk token sesi.
- Foto di-resize di browser lalu diunggah ke Google Drive via Apps Script.
- Scanner barcode: fokus di kotak pencarian penjualan → ketik/scan → Enter.
- Untuk menambah kolom: edit header di Sheets + sesuaikan Code.gs (sheetToObjects otomatis membaca header).

## Ganti Password Admin

Login sebagai admin → atau langsung edit di sheet Users (ganti `password_hash` dengan hash baru via temporary script di Apps Script).

---
© Toko Merona · bagian dari silverhawk.web.id


## Proteksi (Silverhawk Lock)

Menggunakan [Silverhawk Lock](https://silverhawk.web.id/lock/) mode **normal** (disarankan untuk app/tool):

- Blok klik kanan, shortcut view-source, anti drag gambar, watermark
- **Tidak** memakai mode aggressive/ultimate agar deteksi DevTools tidak salah trigger di mobile (geser multi-jari, dsb.)

File dimuat dari CDN Silverhawk (`lock.css` + `lock.js`).
