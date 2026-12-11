# OopsieEats · Laporan prototipe

Buka OopsieEats.figcraft, pilih flow **Terang / OopsieEats**, lalu Present. Untuk langsung menguji porsi, pilih frame **Terang / Atur porsi [portion]**. Tekan bidang berat, pilih preset, simpan, lalu ikuti catatan sampai detail riwayat. Tersedia 64 keadaan per varian Terang, Gelap, dan Web, serta empat contoh viewport tambahan.

## Alur produk

- Splash → tiga slide onboarding → masuk. Registrasi membawa pengguna ke pengisian profil awal. Lupa sandi membuka langkah permintaan email.
- Beranda → pemindai → kamera atau galeri → analisis → konfirmasi. Jalur manual memakai katalog. Konfirmasi menyediakan penggantian, penambahan, penghapusan, dan pemulihan saat daftar kosong.
- Berat awal contoh 100 g. Preset 75, 150, dan 250 g mempunyai jalur tersendiri hingga hasil, ringkasan, riwayat, dan detail. Perhitungan mengikuti nilai Bakso di frontend/assets/data/seed_foods.json. Semua angka makan merupakan contoh desain.
- Riwayat menawarkan detail dan filter tanggal. Atensi visual pada energi dan berat membantu pembaca membedakan total hidangan dari nilai per 100 g.
- Tab edukasi menampilkan artikel dari fixture frontend/test/article_editorial_redesign_test.dart. Daftar kosong, pencarian tanpa hasil, detail tanpa isi, dan gagal memuat tersedia sebagai keadaan terpisah.
- Profil menghubungkan biodata, foto, tentang pembuat, keluar, dan penghapusan akun. Mode gelap ditawarkan sebagai flow desain. main.dart memakai ThemeMode.light.

## Skill dan sumber

Unslop digunakan untuk menyederhanakan bingkai dan memusatkan warna pada keputusan pengguna. Ponytail membatasi perubahan ke artefak desain. Caveman memandu label tindakan pendek. Superpowers memandu urutan inventaris, desain, lalu verifikasi. Panduan Flutter UI dan iOS digunakan untuk area sentuh dan susunan form. Frontend Design digunakan untuk hierarki judul, foto, dan angka.

Skill komunitas **material-3-expressive** dari JusDots-Devs/m3e-skill diunduh pada revisi 07bd88c28ea717d7522e57d4906c333610223d90. Paket yang disalin berisi SKILL.md dan sembilan referensi Markdown. Isi SKILL.md diverifikasi cocok dengan sumber di ~/.codex/skills/material-3-expressive. Registrasi katalog pada sesi baru belum diuji. Prinsip yang dipakai meliputi satu fokus visual, pemilihan rail untuk ruang lebar, dan keadaan tindakan yang bisa dibedakan melalui label. [Repositori skill](https://github.com/JusDots-Devs/m3e-skill/tree/07bd88c28ea717d7522e57d4906c333610223d90/skills/material-3-expressive) · [Riset Material Expressive](https://design.google/library/expressive-material-design-google-research)

Foto contoh bakso oleh christian r, ditampilkan dengan crop. Lisensi foto dan crop CC BY-SA 2.0. Ilustrasi onboarding dan potret pengembang berasal dari aset proyek. [Bakso mi bihun](https://commons.wikimedia.org/wiki/File:Bakso_mi_bihun.jpg) · [Lisensi foto](https://creativecommons.org/licenses/by-sa/2.0/)

## Batas simulasi

Kamera, pengambilan file, email, login Google, inferensi, dan penyimpanan direpresentasikan oleh transisi contoh. Sejumlah bidang formulir dan pilihan biodata bersifat statis. Pencarian, pemilihan waktu makan, pengumuman, dan kontrol akun belum mencakup setiap kombinasi atau aksi aplikasi. Perubahan tab pada sebagian cabang dapat membawa pengguna kembali ke contoh data awal. Frame dialog dan sheet menggunakan halaman keadaan tersendiri. Situs pengelola CMS berada di luar prototipe aplikasi konsumen.

## Revisi Neo-Brutalism Overkill

Artefak aktif adalah OopsieEats.figcraft. Revisi meliputi 64 keadaan pada masing-masing varian terang, gelap dan web, 12 overlay, sembilan contoh ukuran tambahan dan tiga papan sistem. Aset revisi serta kredit terbaru tercatat di OOPSIEEATS_ASSET_CATALOG.md. Tiga ilustrasi onboarding baru menggantikan ilustrasi makanan tunggal versi awal.

| Layar Flutter | Perlakuan desain |
|---|---|
| SplashScreen | Apel resmi berskala besar dan pembuka lime |
| OnboardingScreen | Tiga karakter die-cut, headline terkomposisi, strip progres |
| LoginScreen | Form masuk dengan bidang tegas, aksi masuk, Google dan pemulihan |
| RegisterScreen | Form data akun dengan urutan bidang dan aksi daftar |
| CompleteProfileScreen | Form profil awal dan overlay pilihan berbasis variabel |
| DashboardScreen | Hero fotografi nasi goreng, angka energi, akses pindai, jurnal harian |
| ScannerScreen | Viewport foto contoh berpenanda sudut, pilihan kamera, galeri dan manual |
| DetectionConfirmationScreen | Foto Bakso berlabel contoh, status Perlu dicek dan aksi koreksi |
| PortionInputScreen | Berat dan energi menonjol, pilihan preset, makro dan simpan |
| MealResultScreen | Headline tersimpan dan rincian angka bergaya struk |
| MealHistoryScreen | Indeks jurnal, total energi dan filter tanggal |
| MealDetailScreen | Hierarki energi dan gram, nama zat gizi dan nilai pada kolom terpisah |
| ArticleListScreen | Kepala rubrik serif, foto editorial, pencarian dan kategori |
| ArticleDetailScreen | Foto editorial terpisah dari teks, byline dan isi fixture artikel |
| ProfileScreen | Panel identitas biodata, informasi dan pengelolaan akun |
| BiodataScreen | Form edit terpisah dari aksi simpan, hapus dan batal |
| AboutScreen | Potret kreator dalam panel nama dan informasi produk |

Porsi Bakso 75, 150, dan 250 g mempertahankan data prototipe asal dari katalog proyek dengan basis 202 kkal per 100 g. Total energi berturut-turut 151,5, 303, dan 505 kkal. Gambar pemindai memakai label FOTO CONTOH. Mode gelap adalah varian desain. Perilaku input dan layanan perangkat yang disimulasikan dijelaskan di bagian batas simulasi di atas.

Pedoman Unslop dipakai untuk menempatkan penekanan pada hidangan, karakter dan nilai gizi. Material 3 Expressive memandu pembedaan aksi dan komposisi adaptif. Pemilihan aset asli proyek, lingkup revisi, dan perbandingan graph sebelum/sesudah mengikuti Ponytail dan Superpowers. Untuk verifikasi presenter, lihat OOPSIEEATS_VISUAL_QA.md.
