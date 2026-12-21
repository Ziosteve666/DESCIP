# Berkontribusi

Terima kasih! Descip dibuat untuk pemasak rumahan di mana pun. 🇬🇧 [English](CONTRIBUTING.md)

## Cara membantu
Laporan bug (`BUG_REPORT.md`), ide fitur (`FEATURE_REQUEST.md`), terjemahan, resep (`RECIPE_CONTRIBUTION.md`), foto (`PHOTO_CONTRIBUTION.md`), kode, tes, dokumentasi.

## Alur kerja
1. Buka issue dulu untuk perubahan besar.
2. Fork, buat branch dari `main`: `feat/nama-singkat` atau `fix/nama-singkat`.
3. Jalankan `npm ci`, `npm run lint`, `npm run build`, `node --import tsx --test`. Perubahan database juga: `bash supabase/tests/local-shim/run.sh "$PWD"`.
4. Tanda tangani commit (`git commit -s`): Anda menyatakan DCO (`DCO.md`) dan melisensikan karya sesuai `CONTENT-LICENSE.md`.
5. Buka pull request memakai template. Satu PR, satu topik.

## Aturan proyek
- Pertahankan tampilan Garden Kitchen, Terang/Gelap, teks **Indonesia dan Inggris** untuk setiap label, dan dukungan reduced motion.
- Jangan menambah pembayaran, iklan, pelacak, layanan AI, atau marketplace.
- Skor selera tetap deterministik. Jangan auto-publish konten pending saat mode moderasi diubah.
- Database: hanya migration baru bernomor (jangan ubah yang lama), sertakan tes pgTAP dan catatan rollback.
- Jangan commit secret, data pengguna nyata, atau konten yang tidak boleh Anda lisensikan.
