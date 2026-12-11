# Inventaris layar OopsieEats

Cabang feat/ui-ux-refinement. Lingkup adalah aplikasi Flutter pengguna akhir. CMS web merupakan produk admin terpisah. Nama frame bahasa Indonesia. Data makan contoh berasal dari seed_foods.json, Bakso per 100 g.

| Frame | Tujuan | Masuk dari | Isi atau kontrol | Tujuan aksi | Sumber data |
|---|---|---|---|---|---|
| OopsieEats (splash) | Memuat sesi dan profil… | Entrypoint / kondisi data |  | on1 | Preferensi onboarding, sesi |
| Kenali isi piringmu. (on1) | Potret makanan untuk mengenali hidangan Indonesia. | OopsieEats | nasi_goreng | Berikutnya>on2 · Lewati>login | Preferensi onboarding, sesi |
| Setiap gigitan punya arti. (on2) | Lihat energi, protein, karbohidrat, dan lemak dalam porsi makanmu. | Kenali isi piringmu. | sate | Berikutnya>on3 · Lewati>login | Preferensi onboarding, sesi |
| Mulai dari piringmu. (on3) | Catat makanan hari ini dan lihat kembali riwayat makanmu. | Setiap gigitan punya arti. | rendang | Mulai sekarang>login | Preferensi onboarding, sesi |
| Masuk ke akun (login) | Gunakan akun OopsieEats untuk membuka catatan makanmu. | Kenali isi piringmu., Setiap gigitan punya arti., Mulai dari piringmu., Daftar akun, Pulihkan sandi, Periksa email, Keluar dari akun?, Verifikasi akun | Email · Kata sandi | Masuk>home · Lanjutkan dengan Google>home · Lupa kata sandi?>reset · Daftar akun>register | Firebase Authentication |
| Daftar akun (register) | Gunakan email dan sandi minimal 8 karakter dengan huruf dan angka. | Masuk ke akun | Nama lengkap · Email · Kata sandi | Daftar akun>setup · Sudah punya akun? Masuk>login | Firebase Authentication |
| Pulihkan sandi (reset) | Kami akan mengirim tautan pemulihan ke alamat email akunmu. | Masuk ke akun | Email | Kirim tautan>sent · Batal>login | Firebase Authentication |
| Periksa email (sent) | Buka tautan pemulihan di kotak masuk untuk mengganti kata sandi. | Pulihkan sandi |  | Kembali ke login>login | Firebase Authentication |
| Lengkapi profil (setup) | Data fisik digunakan untuk menghitung kebutuhan energi harian. | Daftar akun | Tanggal lahir · Jenis kelamin · Tinggi (cm) dan berat (kg) · Aktivitas fisik · Target berat badan · Profesi | Simpan dan lanjutkan>home | ProfileProvider, biodata, konfigurasi kreator atau penyimpanan foto |
| Asupan hari ini (home) | Ringkasan harian | Masuk ke akun, Lengkapi profil, Pindai makanan, Riwayat makan, Artikel nutrisi, Profil pengguna | 0 kkal · Protein   0 g    ·    Karbo   0 g    ·    Lemak   0 g · CATATAN HARI INI · Belum ada makanan tercatat. | Pindai makanan>scan · Lihat riwayat>history · Artikel nutrisi>articles · Profil>profile | DashboardProvider / MealHistoryProvider dan catatan pengguna |
| Pindai makanan (scan) | Pilih cara mencatat makanan. | Asupan hari ini, Belum teridentifikasi, Asupan hari ini, Riwayat makan | bakso · Posisikan seluruh piring di dalam foto dengan pencahayaan yang cukup. | Potret dengan kamera>process · Pilih dari galeri>process · Cari makanan manual>search · Kembali>home | ScanFlowProvider, katalog lokal dan data porsi |
| Menganalisis foto (process) | Model memproses gambar di perangkat. | Pindai makanan |  | confirm | ScanFlowProvider, katalog lokal dan data porsi |
| Konfirmasi makanan (confirm) | Periksa nama makanan sebelum memasukkan beratnya. | Menganalisis foto, Cari makanan, Atur porsi | bakso · Bakso · Perlu dicek | Atur porsi>portion · Ganti atau tambah makanan>search · Hapus makanan>empty | ScanFlowProvider, katalog lokal dan data porsi |
| Belum teridentifikasi (empty) | Pilih makanan dari katalog atau ambil foto lain. | Konfirmasi makanan |  | Pilih makanan manual>search · Ulangi foto>scan | ScanFlowProvider, katalog lokal dan data porsi |
| Cari makanan (search) | Katalog makanan | Pindai makanan, Konfirmasi makanan, Belum teridentifikasi | Cari nama makanan · TKPI 2020   /   C-20 | Pilih Bakso>confirm · Batal>back | ScanFlowProvider, katalog lokal dan data porsi |
| Atur porsi (portion) | Contoh porsi dari katalog TKPI. | Konfirmasi makanan | Bakso · Berat porsi   ·   100 g · Waktu makan   ·   Makan siang · Energi   202 kkal · Protein   10,3 g    ·    Karbo   19 g    ·    Lemak   9,5 g | Simpan catatan>result · Kembali>confirm | ScanFlowProvider, katalog lokal dan data porsi |
| Catatan tersimpan (result) | Makan siang   /   Contoh pencatatan | Atur porsi | 202 kkal · Bakso   ·   100 g · Protein   10,3 g · Karbohidrat   19 g · Lemak   9,5 g | Selesai>recorded | ScanFlowProvider, katalog lokal dan data porsi |
| Asupan hari ini (recorded) | Contoh setelah menyimpan satu porsi. | Catatan tersimpan, Riwayat makan | 202 kkal · Protein   10,3 g    ·    Karbo   19 g    ·    Lemak   9,5 g · MAKAN SIANG · Bakso   ·   100 g | Pindai makanan>scan · Riwayat makan>historyfull · Artikel nutrisi>articles · Profil>profile | DashboardProvider / MealHistoryProvider dan catatan pengguna |
| Riwayat makan (history) | Catatan makan menurut tanggal. | Asupan hari ini, Asupan hari ini, Hasil filter | Belum ada catatan · Makanan yang disimpan muncul di sini. | Pindai makanan>scan · Filter tanggal>date · Beranda>home | DashboardProvider / MealHistoryProvider dan catatan pengguna |
| Filter tanggal (date) | Pilih tanggal catatan makan. | Riwayat makan, Riwayat makan | Hari, bulan, tahun | Terapkan>filtered · Batal>back | DashboardProvider / MealHistoryProvider dan catatan pengguna |
| Hasil filter (filtered) | Tidak ada catatan pada tanggal ini. | Filter tanggal |  | Hapus filter>history · Kembali>back | DashboardProvider / MealHistoryProvider dan catatan pengguna |
| Riwayat makan (historyfull) | Contoh riwayat setelah pencatatan. | Asupan hari ini | HARI INI · 202 kkal · Makan siang   ·   Bakso | Lihat detail>detail · Filter tanggal>date · Beranda>recorded | DashboardProvider / MealHistoryProvider dan catatan pengguna |
| Detail catatan (detail) | Makan siang   /   Contoh pencatatan | Riwayat makan | 202 kkal · Bakso   ·   100 g · Protein   10,3 g · Karbohidrat   19 g · Lemak   9,5 g | Kembali>back | DashboardProvider / MealHistoryProvider dan catatan pengguna |
| Artikel nutrisi (articles) | Panduan makan dan gizi seimbang. | Asupan hari ini, Asupan hari ini, Memuat artikel, Artikel nutrisi | Cari artikel nutrisi · Kategori   ·   Semua · Belum ada artikel · Artikel yang diterbitkan akan muncul di sini. | Muat ulang>aload · Beranda>home | Repositori artikel dan konten CMS |
| Memuat artikel (aload) | Mengambil daftar artikel… | Artikel nutrisi |  | articles | Repositori artikel dan konten CMS |
| Artikel nutrisi (article) | Konten artikel belum tersedia. | Asupan hari ini, Asupan hari ini, Artikel nutrisi |  | Kembali ke artikel>articles | Repositori artikel dan konten CMS |
| Profil pengguna (profile) | Akun dan preferensi pribadi. | Asupan hari ini, Asupan hari ini, Kelola biodata, Hapus biodata fisik?, Ubah foto profil, Pratinjau foto, Hapus foto profil?, Tentang OopsieEats, Keluar dari akun?, Hapus akun dan data?, Verifikasi akun | BIODATA & SASARAN GIZI · Usia   ·   Tinggi   ·   Berat · PENGATURAN & INFORMASI | Kelola biodata>bio · Ubah foto profil>photo · Tentang OopsieEats>about · Keluar dari akun>logout · Hapus akun dan data>delete · Beranda>home | ProfileProvider, biodata, konfigurasi kreator atau penyimpanan foto |
| Kelola biodata (bio) | Perbarui data yang digunakan untuk sasaran gizi. | Profil pengguna, Hapus biodata fisik? | Nama dan tanggal lahir · Jenis kelamin · Tinggi (cm) dan berat (kg) · Aktivitas dan sasaran · Profesi | Simpan perubahan>profile · Hapus biodata>delbio · Batal>profile | ProfileProvider, biodata, konfigurasi kreator atau penyimpanan foto |
| Hapus biodata fisik? (delbio) | Data fisik yang disimpan akan dihapus. | Kelola biodata |  | Batal>bio · Hapus biodata>profile | ProfileProvider, biodata, konfigurasi kreator atau penyimpanan foto |
| Ubah foto profil (photo) | Pilih foto untuk akun ini. | Profil pengguna, Pratinjau foto |  | Ambil foto>preview · Pilih dari galeri>preview · Hapus foto>delphoto · Batal>profile | ProfileProvider, biodata, konfigurasi kreator atau penyimpanan foto |
| Pratinjau foto (preview) | Periksa foto pilihan sebelum menyimpan. | Ubah foto profil |  | Simpan foto>profile · Batal>photo | ProfileProvider, biodata, konfigurasi kreator atau penyimpanan foto |
| Hapus foto profil? (delphoto) | Foto akan kembali menjadi inisial nama. | Ubah foto profil |  | Batal>profile · Hapus foto>profile | ProfileProvider, biodata, konfigurasi kreator atau penyimpanan foto |
| Tentang OopsieEats (about) | Pemindai makanan dan pencatat gizi Indonesia. | Profil pengguna | Ahmad Badawi · Pengembang   ·   Web, AI, Mobile · INFORMASI APLIKASI · Pengenalan makanan di perangkat · Data gizi dan kebutuhan kalori personal | Kembali>profile | ProfileProvider, biodata, konfigurasi kreator atau penyimpanan foto |
| Keluar dari akun? (logout) | Sesi di perangkat ini akan diakhiri. | Profil pengguna |  | Batal>profile · Ya, keluar>login | Firebase Authentication |
| Hapus akun dan data? (delete) | Akun dan data terkait akan dihapus secara permanen. | Profil pengguna |  | Batal>profile · Lanjutkan verifikasi>reauth | Firebase Authentication |
| Verifikasi akun (reauth) | Konfirmasi identitas untuk menghapus akun. | Hapus akun dan data? | Kata sandi | Konfirmasi penghapusan>login · Batal>profile | Firebase Authentication |

## Status implementasi

Ketujuh belas kelas Screen di frontend/lib/features memiliki implementasi. Frame lainnya adalah state, modal, atau langkah presentasi. main.dart mendaftarkan artikel, profil, dan riwayat sebagai tab DashboardScreen. FoodSearchModal adalah jalur pencarian aktual. Konstanta /foods/search tidak memiliki handler. Kamera dan galeri memakai picker platform. Tema gelap tersedia sebagian di theme.dart, tetapi aplikasi mengunci ThemeMode.light. Pengalih tema dan halaman pengaturan mandiri tidak tersedia. Dokumen arsitektur AI agent bukan bukti adanya layar percakapan.

## Keadaan tambahan di dokumen akhir

| ID frame | Tujuan | Kontrol atau tujuan |
|---|---|---|
| library | Artikel nutrisi · Contoh konten dari pengujian aplikasi. | Baca artikel>read;Filter kategori>category;Cari artikel>noarticle;Beranda>home |
| read | Kunci Piring Sehat · Membagi makronutrien secara seimbang. | Kembali>library |
| category | Kategori artikel · Pilih topik bacaan. | Panduan gizi>library;Semua>library |
| noarticle | Artikel tidak ditemukan · Coba ubah kata pencarian atau pilih kategori lain. | Tampilkan semua artikel>library |
| autherr | Gagal masuk · Periksa email dan kata sandi, lalu coba lagi. | Kembali ke login>login;Pulihkan sandi>reset |
| historyerr | Riwayat gagal dimuat · Periksa koneksi dan muat kembali catatan. | Coba lagi>historyfull;Beranda>home |
| detailerr | Data tidak ditemukan · Catatan makan ini tidak dapat ditampilkan. | Kembali ke riwayat>historyfull |
| scanerr | Gagal memproses foto · Pilih foto lain atau cari nama makanan secara manual. | Ambil foto lain>scan;Cari manual>search |
| articleerr | Artikel gagal dimuat · Daftar artikel belum dapat ditampilkan. | Coba lagi>library |
| badportion | Periksa berat porsi · Semua porsi harus lebih dari 0 gram dan paling banyak 5000 gram. | Perbaiki porsi>portion |
| loadinghistory | Memuat riwayat · Mengambil catatan makan… | historyfull |
| loadingdetail | Memuat detail · Menyiapkan rincian makanan… | detail |
| portion75 | Atur porsi · Makan siang   /   Bakso | Simpan catatan>result75;Ubah porsi>quick |
| result75 | Catatan tersimpan · Makan siang   /   Contoh pencatatan | Selesai>home75 |
| home75 | Asupan hari ini · Contoh setelah pencatatan | Riwayat makan>hist75;Pindai makanan>scan;Artikel nutrisi>library;Profil>profile |
| hist75 | Riwayat makan · Hari ini   /   Makan siang | Detail catatan>det75;Filter tanggal>date;Beranda>home75 |
| det75 | Detail catatan · Makan siang   /   Bakso | Kembali>back |
| portion150 | Atur porsi · Makan siang   /   Bakso | Simpan catatan>result150;Ubah porsi>quick |
| result150 | Catatan tersimpan · Makan siang   /   Contoh pencatatan | Selesai>home150 |
| home150 | Asupan hari ini · Contoh setelah pencatatan | Riwayat makan>hist150;Pindai makanan>scan;Artikel nutrisi>library;Profil>profile |
| hist150 | Riwayat makan · Hari ini   /   Makan siang | Detail catatan>det150;Filter tanggal>date;Beranda>home150 |
| det150 | Detail catatan · Makan siang   /   Bakso | Kembali>back |
| portion250 | Atur porsi · Makan siang   /   Bakso | Simpan catatan>result250;Ubah porsi>quick |
| result250 | Catatan tersimpan · Makan siang   /   Contoh pencatatan | Selesai>home250 |
| home250 | Asupan hari ini · Contoh setelah pencatatan | Riwayat makan>hist250;Pindai makanan>scan;Artikel nutrisi>library;Profil>profile |
| hist250 | Riwayat makan · Hari ini   /   Makan siang | Detail catatan>det250;Filter tanggal>date;Beranda>home250 |
| det250 | Detail catatan · Makan siang   /   Bakso | Kembali>back |
| quick | Berat porsi · Pilih berat untuk Bakso. | ½ porsi   ·   75 g>portion75;1 porsi   ·   150 g>portion150;Porsi besar   ·   250 g>portion250;Batal>back |

Pilihan jenis kelamin, aktivitas, target berat badan, dan waktu makan membuka overlay pemilihan. Tiga kolom pertama mengubah contoh isian profil. Waktu makan memakai variabel string pada alur catatan. Kalender riwayat merupakan contoh Desember 2026.


