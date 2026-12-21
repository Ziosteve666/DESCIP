# Descip

**Aplikasi resep, pantry, dan panduan memasak — gratis, open source, dwibahasa (Indonesia & Inggris).**
🇬🇧 English: [README.md](README.md)

Descip membantu memasak dari bahan yang sudah ada: jelajah resep, pencocokan pantry (apa yang bisa dimasak sekarang, apa yang kurang),
Mode Memasak langkah demi langkah dengan timer dan panduan suara opsional, perencana menu, daftar belanja, draf resep pribadi, dan
komunitas yang dimoderasi (foto Cooksnap, resep bagikan). Dibangun dengan React + Vite dan backend Supabase opsional (paket gratis cukup untuk mulai).

- Tanpa pembayaran, iklan, analitik, atau pelacak (font dimuat dari Google Fonts), dan **tanpa layanan/kunci AI** (fitur AI mati dan hanya simulasi).
- Desain Garden Kitchen, mode Terang/Gelap, Indonesia/Inggris, ramah *reduced motion*.
- Resep pribadi, pantry, dan profil dilindungi row-level security; pemilik aplikasi menyetujui anggota dan memoderasi konten.

## Mulai cepat

```bash
git clone <repositori ini>
cd descip
npm ci
npm run dev -- --mode demo    # demo lokal tanpa backend, data contoh, http://localhost:3000
```

Untuk instance sungguhan (akun + komunitas), ikuti [INSTALLATION.id.md](INSTALLATION.id.md). Dokumen lain tersedia dalam dua bahasa
di dalam satu berkas (bagian Indonesia mengikuti bagian English).

## Lisensi singkat

Kode: MIT. Dokumentasi, resep, foto: CC BY 4.0 untuk yang sudah dinyatakan bersih (lihat `CONTENT-LICENSE.md`). Foto masakan proyek asli
**tidak** disertakan; demo memakai gambar placeholder.

## Dokumen tambahan
[AUTH_SETUP.md](AUTH_SETUP.md) (pengamanan pendaftaran) · [COMMUNITY_CENTER.md](COMMUNITY_CENTER.md) (panduan Pusat Komunitas) · [TAKEDOWN.md](TAKEDOWN.md) (hak cipta & penurunan konten) · [DCO.md](DCO.md).

## Visual buatan AI

Sebagian foto makanan dan ilustrasi di Descip dibuat dengan alat gambar AI (misalnya foto katalog resmi dan hidangan demo bawaan). Aplikasi memberi label "Gambar buatan AI" pada gambar resep yang terkonfirmasi buatan AI. Foto yang diunggah anggota tidak pernah diberi label itu. Jika asal sebuah gambar tidak diketahui, kami tidak membuat klaim apa pun; lihat [ASSET-PROVENANCE.md](ASSET-PROVENANCE.md). Repositori publik ini berisi gambar placeholder netral, bukan foto-foto tersebut.

## Status

Beta. Pakai dengan risiko sendiri, cadangkan proyek Supabase Anda, dan baca [SECURITY.md](SECURITY.md) sebelum membuka pendaftaran.

## Pusat Komunitas
Area terpisah (menu avatar → Pusat Komunitas) dengan enam halaman: Peta Jalan, Kontributor, Pusat Pengetahuan, Yang Baru, Masukan & Ide, dan Dukung Descip. Pusat Pengetahuan berjalan tanpa server (artikel dua bahasa bawaan); halaman lain butuh proyek Supabase dan migration `center_*`. Kontributor hanya tampil dengan persetujuannya dan verifikasi Owner; suara tidak menjanjikan fitur; halaman Dukung **tersembunyi secara default** dan Descip tidak memproses pembayaran (hanya menampilkan tautan eksternal yang diaktifkan Owner). Owner mengelola semuanya di Owner HQ → Pusat Komunitas (draf/pratinjau/terbit, moderasi, log audit).
