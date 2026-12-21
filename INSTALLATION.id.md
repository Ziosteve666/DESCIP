# Instalasi

Diuji pada salinan bersih dari ekspor publik: `npm ci`, `npm run lint`, `npm run build`, `npm run build -- --mode demo`, dan unit test lolos (Node 22).
Langkah Supabase diuji terhadap migration dengan PostgreSQL 16 lokal + pgTAP, **bukan** pada proyek hosted baru; laporkan jika ada langkah yang salah.

## Kebutuhan
- Node.js 22+ dan npm.
- Untuk instance sungguhan: akun Supabase gratis. Klien hanya menerima URL **Supabase Cloud** (`https://<ref-20-karakter>.supabase.co`) dan kunci `sb_publishable_…`;
  stack Supabase lokal tidak diterima klien (lihat Pemecahan masalah).

## 1. Coba demo (tanpa backend)
```bash
npm ci
npm run dev -- --mode demo      # http://localhost:3000
```
Data demo hanya di penyimpanan lokal browser Anda.

## 2. Buat instance sungguhan
1. Buat proyek Supabase (paket Free). Catat **Project URL** dan **publishable key**. Jangan menyalin secret key ke mana pun.
2. Terapkan database: ikuti [DATABASE_SETUP.md](DATABASE_SETUP.md) (semua berkas `supabase/migrations/` berurutan nama).
3. Authentication → Providers: **Email** aktif, **Confirm email** aktif. Authentication → URL Configuration: isi **Site URL** dengan alamat aplikasi
   (`http://localhost:3000` saat pengembangan) dan tambahkan URL yang sama ke Redirect URLs. Jangan aktifkan provider lain.
4. Buat `.env.local` dari `.env.example` dan isi dua nilainya ([ENVIRONMENT.md](ENVIRONMENT.md)).
5. Jalankan `npm ci` lalu `npm run dev`.
6. Daftar di aplikasi, konfirmasi email, lalu jadikan diri Anda owner pertama (SQL di DATABASE_SETUP.md). Masuk ulang; panel Owner muncul.
7. Anggota baru berstatus **pending** sampai Anda setujui di panel Owner (beta tertutup). Aktifkan persetujuan otomatis hanya saat siap membuka pendaftaran.

## 3. Build dan deploy
```bash
npm run lint && npm run build     # hasil di dist/ (file statis)
node --import tsx --test          # unit test
```
`dist/` adalah SPA statis: taruh di hosting statis apa pun (dengan rewrite ke `index.html`). Isi variabel sebagai variabel **build-time**, lalu tambahkan URL
situs akhir ke Site URL / Redirect URLs Supabase.

## Pemecahan masalah
| Gejala | Penyebab / solusi |
|---|---|
| Halaman bilang layanan tidak tersedia | Dua variabel Supabase kosong/salah saat **build**. Build ulang setelah memperbaiki `.env.local`. |
| URL `http://127.0.0.1:54321` ditolak | Klien sengaja hanya menerima URL Supabase Cloud. Pakai proyek dev gratis di cloud. |
| Email konfirmasi membuka situs salah | Authentication → URL Configuration → Site URL. |
| Bisa login tapi "menunggu persetujuan" | Akun baru `pending`; setujui di panel Owner atau lewat SQL. |
| Unggah Cooksnap ditolak | Hanya JPG/PNG/WebP, asli maks. 10 MB (dikecilkan ke WebP ≤ 2 MB di perangkat sebelum diunggah); ada batas unggah harian. |
