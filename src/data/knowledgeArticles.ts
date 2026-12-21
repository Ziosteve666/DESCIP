/**
 * Built-in Knowledge Center articles (bilingual). They describe how the app actually works today and link to the
 * repository documents instead of copying them. The Owner can add more articles from Owner HQ (stored in the database).
 */
export type KnowledgeCategory = 'getting_started' | 'how_to' | 'cooking_guides' | 'kitchen_tips' | 'recipe_contribution' | 'cooksnap' | 'community_guidelines' | 'faq' | 'developer';

export interface KnowledgeArticle {
  id: string;
  category: KnowledgeCategory;
  updated: string;
  related: string[];
  title: { id: string; en: string };
  summary: { id: string; en: string };
  body: { id: string[]; en: string[] };
}

export const KNOWLEDGE_ARTICLES: KnowledgeArticle[] = [
  {
    id: 'welcome', category: 'getting_started', updated: '2026-12-21', related: ['pantry-matching', 'cooking-mode'],
    title: { id: 'Mulai memakai Descip', en: 'Getting started with Descip' },
    summary: { id: 'Tur singkat: jelajah resep, dapur, perencana, dan komunitas.', en: 'A short tour: browse recipes, your kitchen, planner and community.' },
    body: {
      id: ['Beranda dan Jelajah membantu menemukan resep. Buka sebuah resep untuk melihat bahan, langkah, dan alergen.', 'Dapur Saya menyimpan stok bahan Anda. Dari sana Descip menunjukkan apa yang bisa dimasak sekarang dan apa yang masih kurang.', 'Perencana Menu dan Daftar Belanja membantu mengatur minggu Anda. Komunitas berisi Cooksnap dan resep bagikan dari anggota lain.', 'Bahasa (Indonesia/Inggris) dan tema Terang/Gelap ada di menu akun di kanan atas.', 'Tentang gambar: sebagian foto makanan dan ilustrasi di Descip dibuat dengan AI dan diberi label "Gambar buatan AI". Foto yang Anda unggah sendiri tidak diberi label itu.'],
      en: ['Home and Explore help you find recipes. Open a recipe to see ingredients, steps and allergens.', 'My Kitchen keeps your pantry stock. From it Descip shows what you can cook now and what is still missing.', 'The Meal Planner and Shopping List help you organise your week. Community has Cooksnaps and shared recipes from other members.', 'Language (Indonesian/English) and Light/Dark theme are in the account menu at the top right.', 'About images: some food photos and illustrations in Descip are AI-generated and carry an "AI-generated image" label. Photos you upload yourself are never labelled that way.'],
    },
  },
  {
    id: 'pantry-matching', category: 'how_to', updated: '2026-12-21', related: ['welcome', 'faq-basics'],
    title: { id: 'Pencocokan pantry: Kecocokan dan Kecukupan', en: 'Pantry matching: Match and Sufficiency' },
    summary: { id: 'Cara membaca hasil "bisa dimasak sekarang".', en: 'How to read the "can cook now" results.' },
    body: {
      id: ['Kecocokan Bahan menunjukkan berapa banyak bahan wajib resep yang Anda punya. Kecukupan Takaran menunjukkan apakah jumlahnya cukup.', 'Bila ada kekurangan, tombol kekurangan membuka daftar bahan yang kurang dan jumlahnya; Anda bisa menambahkannya ke Daftar Belanja.', 'Descip tidak mengurangi stok Anda secara otomatis. Anda yang memperbarui stok setelah memasak.', 'Satuan yang tidak bisa dibandingkan (misalnya "siung" dengan gram) ditandai untuk dicek, bukan ditebak.'],
      en: ['Ingredient Match shows how many of a recipe\'s required ingredients you have. Quantity Sufficiency shows whether the amounts are enough.', 'When something is short, the shortage button opens the list of missing items and amounts; you can add them to the Shopping List.', 'Descip never reduces your stock automatically. You update your stock after cooking.', 'Units that cannot be compared (for example "cloves" with grams) are flagged for you to check, not guessed.'],
    },
  },
  {
    id: 'cooking-mode', category: 'cooking_guides', updated: '2026-12-21', related: ['pantry-matching', 'food-safety'],
    title: { id: 'Mode Memasak dan Mode Fokus', en: 'Cooking Mode and Focus Mode' },
    summary: { id: 'Satu layar: bahan, langkah, timer, dan panduan suara opsional.', en: 'One screen: ingredients, steps, timers and optional voice guidance.' },
    body: {
      id: ['Mode Memasak menampilkan satu langkah per layar dengan daftar bahan yang bisa dicentang dan progres berdasarkan langkah selesai. Instruksi panjang dibagi di batas kalimat.', 'Timer tetap berjalan saat Anda berpindah halaman atau mode.', 'Mode Fokus mengikuti tema aplikasi. Panduan suara hanya ada di Mode Fokus, selalu mati saat masuk, dan berhenti saat dimatikan atau keluar. Perintah suara dan mikrofon tidak dipakai.'],
      en: ['Cooking Mode shows one step per screen with a tickable ingredient list and progress based on completed steps. Long instructions are split at sentence boundaries.', 'Timers keep running when you change page or mode.', 'Focus Mode follows the app theme. Voice guidance exists only in Focus Mode, is off when you enter, and stops when you turn it off or leave. Voice commands and the microphone are not used.'],
    },
  },
  {
    id: 'food-safety', category: 'kitchen_tips', updated: '2026-12-21', related: ['cooking-mode'],
    title: { id: 'Dasar keamanan pangan di dapur', en: 'Kitchen food-safety basics' },
    summary: { id: 'Kebiasaan sederhana yang mencegah sakit perut.', en: 'Simple habits that prevent stomach trouble.' },
    body: {
      id: ['Cuci tangan sebelum dan sesudah memegang daging mentah. Pakai talenan dan pisau terpisah untuk daging mentah dan bahan yang dimakan mentah.', 'Masak unggas sampai bagian tengah mencapai 74°C. Gunakan termometer bila ada.', 'Dinginkan sisa makanan dalam 2 jam dan simpan di kulkas; panaskan sampai benar-benar panas sebelum dimakan.', 'Ini panduan umum, bukan nasihat medis. Periksa alergen pada setiap resep.'],
      en: ['Wash your hands before and after handling raw meat. Use separate boards and knives for raw meat and for food eaten raw.', 'Cook poultry until the centre reaches 74°C (165°F). Use a thermometer when you have one.', 'Chill leftovers within 2 hours and keep them in the fridge; reheat until steaming hot.', 'This is general guidance, not medical advice. Check the allergens on every recipe.'],
    },
  },
  {
    id: 'cooksnap-guide', category: 'cooksnap', updated: '2026-12-21', related: ['community-guidelines', 'recipe-contribution'],
    title: { id: 'Panduan Cooksnap', en: 'Cooksnap guide' },
    summary: { id: 'Bagikan foto masakan buatan Anda sendiri.', en: 'Share a photo of a dish you cooked yourself.' },
    body: {
      id: ['Cooksnap adalah foto masakan yang Anda masak dari sebuah resep, dengan catatan singkat dan bintang (awalnya kosong).', 'Hanya foto buatan sendiri. Foto dikecilkan menjadi WebP dan data lokasi dibuang di perangkat Anda sebelum diunggah; foto asli maksimal 10 MB.', 'Bila moderasi aktif, Cooksnap baru menunggu persetujuan pemilik. Status ditentukan server. Anda bisa menghapus Cooksnap Anda kapan saja.'],
      en: ['A Cooksnap is a photo of a dish you cooked from a recipe, with a short note and stars (empty at first).', 'Your own photos only. The photo is shrunk to WebP and location data is removed on your device before upload; the original can be up to 10 MB.', 'While moderation is on, a new Cooksnap waits for the owner\'s approval. The server sets the status. You can delete your Cooksnap at any time.'],
    },
  },
  {
    id: 'recipe-contribution', category: 'recipe_contribution', updated: '2026-12-21', related: ['cooksnap-guide', 'community-guidelines'],
    title: { id: 'Menyumbang resep', en: 'Contributing a recipe' },
    summary: { id: 'Resep pribadi, resep bagikan, dan sumbangan ke proyek.', en: 'Private recipes, shared recipes and contributing to the project.' },
    body: {
      id: ['Di Studio Resep Anda bisa membuat draf pribadi; draf tidak terlihat oleh anggota lain. Anda memilih sendiri kapan membagikannya, dan resep bagikan menunggu persetujuan.', 'Tulis dengan kata-kata sendiri. Jangan menyalin dari buku atau situs lain.', 'Untuk menyumbang ke repositori terbuka, ikuti RECIPE_CONTRIBUTION.md di repositori proyek.'],
      en: ['In Recipe Studio you can create private drafts; other members cannot see them. You choose when to share, and a shared recipe waits for approval.', 'Write in your own words. Do not copy from books or other websites.', 'To contribute to the open repository, follow RECIPE_CONTRIBUTION.md in the project repository.'],
    },
  },
  {
    id: 'community-guidelines', category: 'community_guidelines', updated: '2026-12-21', related: ['cooksnap-guide'],
    title: { id: 'Pedoman komunitas', en: 'Community guidelines' },
    summary: { id: 'Ramah, aman, dan jujur soal hak cipta.', en: 'Be kind, stay safe, be honest about copyright.' },
    body: {
      id: ['Bersikap ramah. Tanpa spam, iklan, ujaran kebencian, atau data pribadi orang lain.', 'Laporkan konten yang melanggar dengan tombol lapor. Pemilik dapat menyembunyikan konten dan menangguhkan akun.', 'Dukungan sukarela tidak memberi hak khusus apa pun, termasuk dalam moderasi.'],
      en: ['Be kind. No spam, ads, hate speech or other people\'s personal data.', 'Report content that breaks the rules with the report button. The owner can hide content and suspend accounts.', 'Voluntary support gives no special rights of any kind, including in moderation.'],
    },
  },
  {
    id: 'faq-basics', category: 'faq', updated: '2026-12-21', related: ['welcome', 'community-guidelines'],
    title: { id: 'Pertanyaan yang sering diajukan', en: 'Frequently asked questions' },
    summary: { id: 'Gratis? AI? Data saya?', en: 'Is it free? AI? My data?' },
    body: {
      id: ['Apakah Descip gratis? Ya. Tidak ada langganan, paywall, atau fitur premium.', 'Apakah memakai AI? Tidak; fitur AI mati dan tidak diperlukan.', 'Siapa yang melihat resep pribadi, stok, dan profil saya? Hanya Anda. Pemilik aplikasi mengelola anggota dan moderasi, tetapi tidak membaca draf pribadi Anda lewat aplikasi.', 'Bagaimana menghapus akun? Dari Profil. Posting, foto, dan data Anda ikut dihapus.'],
      en: ['Is Descip free? Yes. No subscription, paywall or premium features.', 'Does it use AI? No; AI features are off and not required.', 'Who sees my private recipes, pantry and profile? Only you. The app owner manages members and moderation but does not read your private drafts through the app.', 'How do I delete my account? From Profile. Your posts, photos and data are deleted with it.'],
    },
  },
  {
    id: 'developer-start', category: 'developer', updated: '2026-12-21', related: ['recipe-contribution'],
    title: { id: 'Untuk pengembang', en: 'For developers' },
    summary: { id: 'Instal, jalankan, dan berkontribusi kode.', en: 'Install, run and contribute code.' },
    body: {
      id: ['Descip adalah proyek open source (kode MIT). Panduan lengkap ada di repositori: INSTALLATION.md, DATABASE_SETUP.md, ARCHITECTURE.md, dan CONTRIBUTING.md.', 'Perintah dasar: npm ci, npm run dev -- --mode demo untuk mencoba tanpa backend.'],
      en: ['Descip is an open-source project (MIT code). Full guides live in the repository: INSTALLATION.md, DATABASE_SETUP.md, ARCHITECTURE.md and CONTRIBUTING.md.', 'Basic commands: npm ci, then npm run dev -- --mode demo to try it without a backend.'],
    },
  },
];
