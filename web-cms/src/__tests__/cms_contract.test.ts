import { describe, expect, it, vi } from 'vitest';
import {
  cleanupOrphanedMediaUpload,
  normalizeAuditLogCreatedAt,
  resolveCategoryPreservedFields,
  sortAuditLogsByCreatedAtDesc,
} from '../services/cmsRepository';

/**
 * Kontrak data Web CMS ↔ Firestore ↔ Flutter.
 * Semua pengujian di berkas ini murni (pure) dan tidak melakukan panggilan jaringan.
 */
describe('Kontrak data Web CMS — normalisasi & preservasi field legacy', () => {
  describe('1. `cms_audit_logs.created_at` (campuran string legacy & Firestore Timestamp)', () => {
    it('mempertahankan string ISO legacy apa adanya', () => {
      expect(normalizeAuditLogCreatedAt('2026-04-01T08:00:00.000Z')).toBe('2026-04-01T08:00:00.000Z');
    });

    it('menormalkan string dengan offset zona waktu menjadi ISO UTC', () => {
      expect(normalizeAuditLogCreatedAt('2026-04-01T08:00:00+07:00')).toBe('2026-04-01T01:00:00.000Z');
    });

    it('menormalkan Firestore Timestamp berbasis toDate()', () => {
      const timestamp = { toDate: () => new Date('2026-05-01T10:00:00.000Z') };
      expect(normalizeAuditLogCreatedAt(timestamp)).toBe('2026-05-01T10:00:00.000Z');
    });

    it('menormalkan objek Timestamp-like berbasis seconds/nanoseconds', () => {
      const seconds = 1770000000;
      expect(normalizeAuditLogCreatedAt({ seconds, nanoseconds: 500000000 })).toBe(
        new Date(seconds * 1000).toISOString(),
      );
    });

    it('menormalkan instance Date dan epoch milidetik', () => {
      expect(normalizeAuditLogCreatedAt(new Date('2026-06-01T00:00:00.000Z'))).toBe(
        '2026-06-01T00:00:00.000Z',
      );
      expect(normalizeAuditLogCreatedAt(1770000000000)).toBe(new Date(1770000000000).toISOString());
    });

    it('mengembalikan string kosong untuk nilai kosong/tidak dikenal tanpa melempar error', () => {
      expect(normalizeAuditLogCreatedAt(undefined)).toBe('');
      expect(normalizeAuditLogCreatedAt(null)).toBe('');
      expect(normalizeAuditLogCreatedAt('')).toBe('');
      expect(normalizeAuditLogCreatedAt('   ')).toBe('');
      expect(normalizeAuditLogCreatedAt(true)).toBe('');
      expect(normalizeAuditLogCreatedAt({})).toBe('');
    });

    it('mempertahankan string yang tidak dapat diparse agar jejak audit tidak hilang', () => {
      expect(normalizeAuditLogCreatedAt('bukan-tanggal')).toBe('bukan-tanggal');
    });
  });

  describe('2. Pengurutan log audit menurun di klien (tanpa orderBy Firestore)', () => {
    it('mengurutkan campuran string legacy & Timestamp baru dari terbaru ke terlama', () => {
      const normalized = [
        { id: 'legacy-april', created_at: normalizeAuditLogCreatedAt('2026-04-01T08:00:00.000Z') },
        {
          id: 'timestamp-mei',
          created_at: normalizeAuditLogCreatedAt({ toDate: () => new Date('2026-05-01T09:00:00.000Z') }),
        },
        { id: 'legacy-maret', created_at: normalizeAuditLogCreatedAt('2026-03-15T08:00:00.000Z') },
        { id: 'legacy-offset', created_at: normalizeAuditLogCreatedAt('2026-04-20T08:00:00+07:00') },
      ];

      expect(sortAuditLogsByCreatedAtDesc(normalized).map((log) => log.id)).toEqual([
        'timestamp-mei',
        'legacy-offset',
        'legacy-april',
        'legacy-maret',
      ]);
    });

    it('meletakkan timestamp tidak valid di akhir dan tidak memutasi array masukan', () => {
      const logs = [
        { id: 'invalid', created_at: 'bukan-tanggal' },
        { id: 'valid', created_at: '2026-04-01T08:00:00.000Z' },
      ];

      expect(sortAuditLogsByCreatedAtDesc(logs).map((log) => log.id)).toEqual(['valid', 'invalid']);
      expect(logs.map((log) => log.id)).toEqual(['invalid', 'valid']);
    });

    it('mendukung potongan dashboard (5 terbaru) setelah sorting', () => {
      const logs = Array.from({ length: 7 }, (_, index) => ({
        id: `log-${index + 1}`,
        created_at: `2026-04-0${index + 1}T08:00:00.000Z`,
      }));

      expect(sortAuditLogsByCreatedAtDesc(logs).slice(0, 5).map((log) => log.id)).toEqual([
        'log-7',
        'log-6',
        'log-5',
        'log-4',
        'log-3',
      ]);
    });
  });

  describe('3. `cms_categories` — preservasi `article_count` & `created_at`', () => {
    const nowIso = '2026-11-28T00:00:00.000Z';

    it('mempertahankan article_count & created_at dokumen legacy saat edit', () => {
      expect(
        resolveCategoryPreservedFields(
          { article_count: 7, created_at: '2025-01-01T00:00:00.000Z', name: 'Lama' },
          nowIso,
        ),
      ).toEqual({ article_count: 7, created_at: '2025-01-01T00:00:00.000Z' });
    });

    it('mempertahankan article_count 0 yang memang tersimpan', () => {
      expect(
        resolveCategoryPreservedFields({ article_count: 0, created_at: '2025-02-01T00:00:00.000Z' }, nowIso),
      ).toEqual({ article_count: 0, created_at: '2025-02-01T00:00:00.000Z' });
    });

    it('memakai created_at sekarang untuk kategori baru (dokumen belum ada)', () => {
      expect(resolveCategoryPreservedFields(null, nowIso)).toEqual({
        article_count: 0,
        created_at: nowIso,
      });
      expect(resolveCategoryPreservedFields(undefined, nowIso)).toEqual({
        article_count: 0,
        created_at: nowIso,
      });
    });

    it('mengisi created_at sekarang untuk dokumen legacy yang belum punya created_at', () => {
      expect(resolveCategoryPreservedFields({ article_count: 3 }, nowIso)).toEqual({
        article_count: 3,
        created_at: nowIso,
      });
    });

    it('menormalkan created_at berupa Timestamp dan mengabaikan article_count negatif', () => {
      expect(
        resolveCategoryPreservedFields(
          { article_count: -2, created_at: { toDate: () => new Date('2025-03-01T00:00:00.000Z') } },
          nowIso,
        ),
      ).toEqual({ article_count: 0, created_at: '2025-03-01T00:00:00.000Z' });
    });

    it('mengkoersi article_count numerik berbentuk string dan membuang nilai NaN', () => {
      expect(resolveCategoryPreservedFields({ article_count: '12' }, nowIso).article_count).toBe(12);
      expect(resolveCategoryPreservedFields({ article_count: 'abc' }, nowIso).article_count).toBe(0);
    });
  });

  describe('4. Cleanup objek Supabase Storage yatim saat penulisan Firestore gagal', () => {
    const storagePath = 'cms-media/staff-1/1770000000000-foto.webp';

    it('menghapus objek yang sudah terunggah dan mengembalikan true', async () => {
      const remove = vi.fn(async () => undefined);
      await expect(cleanupOrphanedMediaUpload(storagePath, 'staff-1', remove)).resolves.toBe(true);
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledWith(storagePath, 'staff-1');
    });

    it('tidak memanggil storage bila tidak ada path yang perlu dibersihkan', async () => {
      const remove = vi.fn(async () => undefined);
      await expect(cleanupOrphanedMediaUpload('', 'staff-1', remove)).resolves.toBe(false);
      await expect(cleanupOrphanedMediaUpload(null, 'staff-1', remove)).resolves.toBe(false);
      await expect(cleanupOrphanedMediaUpload(undefined, 'staff-1', remove)).resolves.toBe(false);
      expect(remove).not.toHaveBeenCalled();
    });

    it('menelan kegagalan cleanup (best-effort) tanpa menutupi error asli', async () => {
      const remove = vi.fn(async () => {
        throw new Error('storage delete failed');
      });
      await expect(cleanupOrphanedMediaUpload(storagePath, 'staff-1', remove)).resolves.toBe(false);
    });
  });
});
