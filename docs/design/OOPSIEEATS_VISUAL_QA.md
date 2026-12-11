# Visual QA · Revisi Neo-Brutalism Overkill

## Render dan komposisi

192 frame keadaan produk dirender melalui FigCraft, termasuk seluruh 17 kelas layar dalam varian mobile terang, mobile gelap dan web. Papan komponen, overlay, dan contoh viewport dirender terpisah. Tinjauan meliputi lembar kontak seluruh keadaan serta pemeriksaan lebih besar pada onboarding, beranda, pemindai, profil, artikel dan hasil porsi.

Pemeriksaan geometri pada tingkat layar menemukan dua bidang login yang terlalu lebar pada 320 px dan label langkah kedua yang keluar dari frame. Lebar bidang dan label diperbaiki. Pemeriksaan akhir menemukan nol overflow horizontal pada anak langsung yang terlihat dan nol irisan tak terduga di antara bounding box teks dan frame saudara yang diuji. Pemeriksaan ini melengkapi tinjauan gambar dan tidak mengukur semua kemungkinan ukuran font sistem.

| Lebar | Cakupan |
|---|---|
| 320 px | Login, pemindai dan slide onboarding pertama |
| 390 px | Seluruh layar, terang dan gelap |
| 430 px | Login, pemindai dan slide onboarding pertama |
| 480 px | Beranda, pemindai dan slide onboarding pertama |
| 1024 px | Seluruh layar dalam susunan web dua kolom |

## Scroll dan navigasi

Berkas akhir dibuka di aplikasi desktop FigCraft 0.18.1. Semua 18 frame dengan konten terlihat atau padding melewati viewport diuji pada pemain prototipe. Batas bawah yang dilaporkan pemain berkisar 15–254 px. Pengujian menggeser setiap frame hingga batas bawah, memeriksa offset akhir, serta memeriksa rentang horizontal nol. Ini mencakup riwayat, profil, daftar dan detail artikel, dan ringkasan setelah menyimpan preset. Frame yang muat dalam viewport tidak membutuhkan scroll.

Input roda pada Profil mengubah offset vertikal dari 0 ke 97 px. Setelah scroll, klik Keluar dari akun membuka dialog yang benar dan Batal mengembalikan pengguna ke Profil.

Semua 679 definisi interaksi lama dibandingkan menurut ID dan isi sebelum/sesudah. Sebelas klik pada pemain menelusuri masuk → beranda → pindai → pencarian manual → Bakso → porsi → preset 150 g → simpan → ringkasan → riwayat → detail. Arsip lolos pemeriksaan integritas ZIP.

## Batas hasil

Verifikasi dilakukan pada presenter desktop dan render FigCraft. Foto kamera, inferensi, email, autentikasi serta penyimpanan dalam demonstrasi tetap disimulasikan. Keyboard sistem, pembaca layar, notch perangkat, dan gesture pada perangkat Android/iOS fisik belum diuji. Contoh breakpoint merupakan frame terpisah.
