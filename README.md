# Hadir· — Aplikasi Absensi Perusahaan

Prototipe absensi: clock in/out, GPS + foto selfie, dan manajemen cuti/izin
dengan mode Admin. Dibuat dengan React + Vite. Data disimpan di `localStorage`.

## Jalankan secara lokal

```bash
npm install
npm run dev
```

Buka http://localhost:5173

## Deploy ke Vercel

### Cara A — lewat GitHub (paling mudah, otomatis update)
1. Buat repo baru di GitHub, lalu push folder ini ke sana.
2. Buka https://vercel.com → **Add New → Project** → **Import** repo tadi.
3. Vercel otomatis mendeteksi Vite. Biarkan setelan default:
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. Klik **Deploy**. Selesai — dapat URL `https://namamu.vercel.app`.

### Cara B — lewat Vercel CLI (tanpa GitHub)
```bash
npm install -g vercel
vercel
```
Ikuti promptnya (login + konfirmasi setelan). Untuk versi final: `vercel --prod`.

## Catatan penting
- **Kamera & GPS butuh HTTPS.** URL Vercel sudah HTTPS, jadi aman.
- **localStorage** menyimpan data di perangkat masing-masing (cocok untuk demo).
  Untuk produksi multi-user, ganti fungsi `loadData` / `saveData` di
  `src/App.jsx` dengan panggilan ke API backend Anda.
- Tap tombol "Karyawan" di kanan atas untuk beralih ke mode **Admin**.
