# AI System Audit — OopsieEats

Tanggal Audit: 2026-12-03  
Branch: `feat/ui-ux-refinement`

## 1. Ringkasan Eksekutif
Sistem AI OopsieEats saat ini berfokus pada **On-Device Food Recognition** menggunakan **TFLite** (`tflite_flutter: ^0.12.1`) dengan model YOLO (`frontend/assets/models/best.tflite`, ukuran 9.4 MB) untuk mendeteksi **29 kelas makanan**, yang kemudian dipetakan ke data nutrisi **TKPI 2020 / USDA** (`assets/data/seed_foods.json` dan Firestore `foods`). Inferensi sudah dijalankan di background isolate (`Isolate.run`) dengan antrian serial (`_inferenceQueue`) sehingga aman terhadap UI thread.

Namun, terdapat beberapa celah penting pada preprocessing gambar (direct resize tanpa letterboxing), alokasi tensor berulang, observabilitas error inferensi, serta belum adanya arsitektur **AI Agent** untuk orkestrasi tugas-tugas lanjutan (analisis nutrisi, rekomendasi, meal planning, dan Q&A).

---

## 2. Temuan Audit

### 2.1. Direct Resize tanpa Letterboxing pada Preprocessing YOLO
- **Lokasi**: `frontend/lib/core/ml/yolo_detector_io.dart` (`_runInferencePipeline`)
- **Kondisi Saat Ini**: Gambar di-resize langsung menggunakan `img.copyResize(640x640, Interpolation.linear)` (stretch resize), lalu dinormalisasi `0.0..1.0` dalam format NCHW `[1, 3, 640, 640]`.
- **Permasalahan**: Foto dari kamera umumnya memiliki aspect ratio 4:3 atau 16:9. Stretch resize mendistorsi bentuk objek makanan dan dapat menggeser koordinat bounding box jika model `best.tflite` dilatih menggunakan *letterbox padding*.
- **Dampak terhadap Produk**: Penurunan akurasi deteksi dan confidence score pada foto non-square.
- **Tingkat Prioritas**: **P0 / P1 (High)**
- **Rekomendasi Solusi**: Verifikasi metode training `best.tflite` (letterbox vs stretch). Jika letterbox, terapkan letterbox padding (114/255) + inverse scaling pada koordinat bounding box.

### 2.2. Alokasi Tensor Berulang & Loop Pixel-by-Pixel di Isolate
- **Lokasi**: `frontend/lib/core/ml/yolo_detector_io.dart:73-102` (`_runInferencePipeline`)
- **Kondisi Saat Ini**: Input tensor `[1, 3, 640, 640]` dan output tensor `[1, 33, 8400]` dialokasikan ulang setiap kali inferensi dalam bentuk nested `List<List<...>>` dan diisi pixel-by-pixel via `resized.getPixel(x, y)` (409.600 iterasi).
- **Permasalahan**: Memicu beban Garbage Collector (GC) dan CPU yang cukup tinggi pada perangkat mid/low-end, serta belum menggunakan hardware delegate (XNNPACK/GPU/NNAPI).
- **Dampak terhadap Produk**: Latency inferensi lebih lambat dan konsumsi baterai lebih boros saat pengguna melakukan scan berulang.
- **Tingkat Prioritas**: **P1 (Medium)**
- **Rekomendasi Solusi**: Optimalkan konversi byte-buffer ke `Float32List` flat (menghindari nested `List` allocation) dan evaluasi penggunaan XNNPACK/GPU delegate pada `InterpreterOptions`.

### 2.3. Lazy Loading Model Tanpa Pre-Warming
- **Lokasi**: `frontend/lib/data/repositories/food_repository.dart` (`detectFood`)
- **Kondisi Saat Ini**: Model `best.tflite` (9.4 MB) baru di-load saat pengguna melakukan scan pertama kali.
- **Permasalahan**: Scan pertama mengalami tambahan latency untuk I/O asset dan inisialisasi interpreter.
- **Dampak terhadap Produk**: Pengalaman scan pertama terasa lambat.
- **Tingkat Prioritas**: **P2 (Medium)**
- **Rekomendasi Solusi**: Lakukan pre-warming `YoloDetector.initialize()` secara non-blocking di background setelah app startup/login selesai.

### 2.4. Confidence Threshold `0.15` Terlalu Rendah
- **Lokasi**: `frontend/lib/core/ml/yolo_detector_io.dart` (`detect`, `detectFromBytes`) & `food_repository.dart:229`
- **Kondisi Saat Ini**: Default `confidenceThreshold = 0.15` dengan flag `lowConfidence: raw.confidence < 0.30`.
- **Permasalahan**: Threshold `0.15` berpotensi meloloskan banyak *false positives* (deteksi sampah) ke UI sebelum dikonfirmasi pengguna.
- **Dampak terhadap Produk**: UX konfirmasi hasil scan menjadi berisik jika banyak deteksi keliru.
- **Tingkat Prioritas**: **P2 (Medium)**
- **Rekomendasi Solusi**: Evaluasi kenaikan `confidenceThreshold` (misal `0.25`–`0.35`) berdasarkan benchmark dataset uji, sambil mempertahankan flag `lowConfidence` untuk UX peringatan.

### 2.5. Generic `catch (_)` Menelan Detail Error Inferensi
- **Lokasi**: `frontend/lib/features/scanner/providers/scan_flow_provider.dart:194-207` (`pickAndScanImage`)
- **Kondisi Saat Ini**: Blok `catch (_)` menangkap error spesifik dari TFLite/Isolate (`FormatException`, `StateError`) tanpa logging/observability sebelum menampilkan pesan generik ke UI.
- **Permasalahan**: Sulit mendiagnosis penyebab kegagalan inferensi di perangkat pengguna.
- **Dampak terhadap Produk**: Observability AI system rendah.
- **Tingkat Prioritas**: **P1 (Medium)**
- **Rekomendasi Solusi**: Tambahkan structured logging (`debugPrint` / Crashlytics) pada `catch (e, st)` sebelum memetakan ke pesan ramah pengguna.

### 2.6. Duplikasi Daftar 29 Kelas Makanan di 3 Tempat
- **Lokasi**: `frontend/assets/models/classes.txt`, `yolo_detector_io.dart` (`defaultClasses`), `yolo_detector_stub.dart` (`defaultClasses`)
- **Kondisi Saat Ini**: Daftar 29 kelas makanan diduplikasi di 3 tempat. Jika `classes.txt` gagal di-load atau jumlah baris != 29, sistem diam-diam fallback ke `defaultClasses` tanpa logging peringatan. Kontrak sudah dijaga oleh `frontend/test/food_taxonomy_contract_test.dart`.
- **Permasalahan**: Risiko mismatch jika salah satu file diubah tanpa memperbarui yang lain.
- **Dampak terhadap Produk**: Salah label makanan jika terjadi desinkronisasi.
- **Tingkat Prioritas**: **P3 (Low)**
- **Rekomendasi Solusi**: Pertahankan `food_taxonomy_contract_test.dart` di CI dan tambahkan logging warning saat fallback ke `defaultClasses` terjadi.
