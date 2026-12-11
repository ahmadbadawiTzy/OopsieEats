# OopsieEats Theme Guidelines (Light & Dark Mode)

Tanggal: 2026-12-03

## 1. Semantic Color Tokens
| Token | Light Mode | Dark Mode | Penggunaan |
|---|---|---|---|
| **Background Canvas** | `#FBF9F4` | `#121212` | Latar halaman utama |
| **Primary Surface** | `#FFFFFF` | `#1A1A1A` | Kartu makanan, profil, artikel |
| **Elevated Surface** | `#F0ECE1` | `#242424` | Input form, secondary button, bottom sheet |
| **Primary Ink** | `#111111` | `#F5F3EC` | Headline, body utama |
| **Secondary Ink** | `#4A4A4A` | `#A8A69E` | Metadata, subtitle |
| **Primary Brand Accent** | `#CCFF00` (ink `#111111`) | `#CCFF00` (ink `#111111`) | Primary CTA, Hero Calorie Value, Active Tab |
| **Structural Border** | `#111111` (`2px`) | `#2E2E2E` (`1.5px`) / `#CCFF00` (hero) | Pemisah struktur kartu |
| **Protein / Karbo / Lemak** | `#1D4ED8` / `#FF6B00` / `#C4B5FD` | `#1D4ED8` / `#FF6B00` / `#C4B5FD` | Pill makronutrien konsisten di kedua tema |
| **Warning / Low Confidence** | `#FFD600` (ink `#111111`) | `#FFD600` (ink `#111111`) | Badge `Perlu dicek · YOLO On-Device` |
| **Destructive** | `#FFE5E5` / `#DC2626` | `#451414` / `#FCA5A5` | Tombol `Hapus` terpisah |

## 2. Aturan Keras
- **Tidak ada warna pink/magenta/rose** di kedua tema.
- Setiap container auto-layout transparan di FigCraft wajib memakai `fill: "none"` agar tidak memunculkan kotak putih di atas permukaan gelap.
