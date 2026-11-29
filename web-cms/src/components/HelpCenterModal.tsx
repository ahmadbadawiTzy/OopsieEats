import React, { useMemo, useState } from 'react';
import { BookOpen, RotateCcw, Search } from 'lucide-react';
import { NeoModal } from './NeoPrimitives';

interface HelpArticle {
  id: string;
  category: string;
  title: string;
  summary: string;
  steps: string[];
}

const HELP_ARTICLES: HelpArticle[] = [
  {
    id: 'roles',
    category: 'Hak Akses',
    title: 'Peran Staf dan Batas Wewenang',
    summary: 'Setiap peran hanya melihat menu yang relevan dengan tugas hariannya.',
    steps: [
      'Super Admin: mengelola seluruh modul, tim staf, konfigurasi CMS, moderasi media, dan jejak audit.',
      'Admin: mengelola pengguna aplikasi, katalog makanan, artikel edukasi, pengumuman, dan melihat jejak audit.',
      'Editor Konten: menulis draf artikel, mengelola kategori, dan mengunggah media. Penerbitan artikel memerlukan izin tambahan dari Super Admin.',
      'Staf Makanan: memperbarui data nutrisi katalog makanan dan memantau kualitas data tanpa akses ke data pengguna maupun konfigurasi sistem.',
    ],
  },
  {
    id: 'foods-atwater',
    category: 'Katalog Makanan',
    title: 'Cara Kerja Rumus Atwater & Kelas YOLO',
    summary: 'Data nutrisi per 100 gram dan pemetaan kelas YOLO langsung dipakai fitur pindai makanan di aplikasi mobile.',
    steps: [
      'Nilai kalori dihitung silang menggunakan rumus Atwater: (4 × Protein) + (4 × Karbohidrat) + (9 × Lemak).',
      'Jika selisih kalori melebihi toleransi yang diatur di Pengaturan CMS (bawaan 30%), penyimpanan akan ditolak agar data gizi tetap akurat.',
      'Pilih Kelas YOLO dari 29 kelas resmi model deteksi aplikasi agar hasil pindai kamera cocok otomatis dengan entri makanan.',
      'Gunakan status Nonaktif untuk menyembunyikan makanan sementara dari aplikasi mobile tanpa menghapus riwayatnya.',
    ],
  },
  {
    id: 'editorial-mobile',
    category: 'Konten & Artikel',
    title: 'Alur Penerbitan Artikel & Tampilan Mobile',
    summary: 'Artikel baru muncul di aplikasi mobile OopsieEats setelah berstatus Terbit.',
    steps: [
      'Alur standar: Draf -> Menunggu Review -> Terbit -> Diarsipkan.',
      'Aplikasi mobile saat ini menampilkan isi artikel sebagai teks polos, sehingga hindari simbol Markdown mentah seperti ## atau ** pada isi artikel.',
      'Untuk gambar sampul artikel, unggah gambar di Pustaka Media dengan target "Sampul Publik" agar URL permanen dapat dimuat stabil oleh aplikasi mobile.',
      'Untuk Pengumuman Aplikasi, aplikasi mobile hanya menampilkan satu pengumuman aktif paling atas.',
    ],
  },
  {
    id: 'security-session',
    category: 'Keamanan',
    title: 'Sesi 8 Jam & Konfirmasi Ulang Kata Sandi',
    summary: 'Keamanan sesi dijaga otomatis tanpa mengganggu alur kerja harian.',
    steps: [
      'Sesi masuk berlaku maksimal 8 jam dan disimpan hanya di memori browser.',
      'Tindakan sensitif (menangguhkan pengguna atau mengubah peran staf) memerlukan konfirmasi ulang kata sandi jika login terakhir lebih dari 5 menit yang lalu.',
      'Anda dapat mengganti kata sandi secara mandiri kapan saja melalui menu Pengaturan Akun di bilah kiri.',
    ],
  },
];

export const HelpCenterModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onResetOnboarding?: () => void;
}> = ({ open, onClose, onResetOnboarding }) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return HELP_ARTICLES;
    return HELP_ARTICLES.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.steps.some((s) => s.toLowerCase().includes(q)),
    );
  }, [query]);

  return (
    <NeoModal
      open={open}
      title="Pusat Panduan OopsieEats CMS"
      subtitle="Penjelasan singkat alur kerja CMS dan hubungannya dengan aplikasi mobile."
      onClose={onClose}
      size="lg"
    >
      <div className="neo-stack">
        <div className="neo-row" style={{ flexWrap: 'nowrap' }}>
          <label htmlFor="help-search-input" className="sr-only">
            Cari topik panduan
          </label>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={16}
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--neo-ink-muted)',
              }}
            />
            <input
              id="help-search-input"
              type="search"
              className="neo-input"
              style={{ paddingLeft: 36 }}
              placeholder="Cari topik: Atwater, YOLO, artikel, sesi, peran..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {onResetOnboarding && (
            <button
              type="button"
              className="neo-btn neo-btn-sm"
              onClick={() => {
                onResetOnboarding();
                onClose();
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Tampilkan Panduan Awal</span>
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="neo-card-recess">
            Tidak ditemukan topik untuk kata kunci &ldquo;{query}&rdquo;. Coba kata kunci seperti Atwater, YOLO, atau Artikel.
          </div>
        ) : (
          <div className="neo-stack-sm">
            {filtered.map((item) => (
              <article key={item.id} className="neo-card-recess">
                <div className="neo-row-between" style={{ marginBottom: 6 }}>
                  <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <BookOpen size={16} aria-hidden="true" />
                    {item.title}
                  </h3>
                  <span className="neo-badge neo-badge-paper" style={{ background: 'var(--neo-paper)' }}>
                    {item.category}
                  </span>
                </div>
                <p style={{ margin: '0 0 8px', fontSize: '0.86rem', color: 'var(--neo-ink-secondary)' }}>
                  {item.summary}
                </p>
                <ul style={{ margin: 0, paddingLeft: 20, fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {item.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}
      </div>
    </NeoModal>
  );
};
