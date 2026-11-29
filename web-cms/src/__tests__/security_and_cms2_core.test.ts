import { describe, expect, it } from 'vitest';
import {
  buildSafeCsv,
  escapeCsvCell,
  formatWibDateTime,
  isSafeHttpsUrl,
  parseFoodImportPayload,
  stripUndefined,
  validateImageMagicBytes,
} from '../core/security';
import { YOLO_FOOD_CLASSES } from '../core/yoloClasses';
import { hasPermission } from '../core/rbac';
import { InMemoryCmsDataService } from '../services/cmsRepository';

function makeFileFromBytes(bytes: number[], name: string, type: string): File {
  const arr = new Uint8Array(bytes);
  const file = new File([arr], name, { type });
  if (typeof file.arrayBuffer !== 'function') {
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength),
    });
  }
  return file;
}

describe('OopsieEats CMS 2.0 — Core Security, Magic Bytes, CSV Guard & Domain Logic', () => {
  it('validates image magic bytes and rejects spoofed MIME payloads', async () => {
    const validPng = makeFileFromBytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d], 'ok.png', 'image/png');
    const validJpg = makeFileFromBytes([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01], 'ok.jpg', 'image/jpeg');
    const validWebp = makeFileFromBytes([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50], 'ok.webp', 'image/webp');
    const spoofedHtml = makeFileFromBytes(Array.from(new TextEncoder().encode('<script>alert(1)</script>')), 'evil.webp', 'image/webp');

    expect((await validateImageMagicBytes(validPng)).valid).toBe(true);
    expect((await validateImageMagicBytes(validJpg)).valid).toBe(true);
    expect((await validateImageMagicBytes(validWebp)).valid).toBe(true);

    const bad = await validateImageMagicBytes(spoofedHtml);
    expect(bad.valid).toBe(false);
    expect(bad.message).toMatch(/signature biner|bukan gambar/i);
  });

  it('allows only valid HTTPS URLs and blocks javascript:, data:, and http:', () => {
    expect(isSafeHttpsUrl('https://rnfvudxqcwcwilcyicow.supabase.co/storage/v1/object/public/cms-public-media/a.webp')).toBe(true);
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpsUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafeHttpsUrl('http://example.com/photo.jpg')).toBe(false);
    expect(isSafeHttpsUrl('   ')).toBe(false);
  });

  it('neutralizes CSV formula injection cells on export', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(escapeCsvCell('+SUM(A1:A2)')).toBe(`"'+SUM(A1:A2)"`);
    expect(escapeCsvCell('-2+3')).toBe(`"'-2+3"`);
    expect(escapeCsvCell('@HYPERLINK("http://x")')).toBe(`"'@HYPERLINK(""http://x"")"`);
    expect(escapeCsvCell('Nasi Goreng, Kampung')).toBe('"Nasi Goreng, Kampung"');

    const csv = buildSafeCsv(['Nama', 'Catatan'], [['Apel', '=1+1']]);
    expect(csv).toContain(`"'=1+1"`);
  });

  it('strips undefined fields recursively-safe at top level for Firestore setDoc', () => {
    const cleaned = stripUndefined({
      title: 'Artikel',
      cover_image_url: undefined,
      published_at: undefined,
      count: 0,
      active: false,
    });
    expect('cover_image_url' in cleaned).toBe(false);
    expect('published_at' in cleaned).toBe(false);
    expect(cleaned).toEqual({ title: 'Artikel', count: 0, active: false });
  });

  it('exports exact 29 official YOLO classes matching Flutter classes.txt', () => {
    expect(YOLO_FOOD_CLASSES).toHaveLength(29);
    expect(YOLO_FOOD_CLASSES[0]).toBe('Apple');
    expect(YOLO_FOOD_CLASSES[28]).toBe('Tumis Kangkung');
    expect(YOLO_FOOD_CLASSES).toContain('Rendang Sapi');
  });

  it('parses CSV & JSON food bulk imports with Atwater validation and duplicate detection', () => {
    const existing = [
      {
        id: 'food-1',
        name: 'Apel',
        category: 'Buah',
        yolo_class: 'Apple',
        calories_per_100g: 52,
        protein_per_100g: 0.3,
        carbs_per_100g: 13.8,
        fat_per_100g: 0.2,
        is_active: true,
        updated_at: '2026-04-01T00:00:00.000Z',
        updated_by: 'admin',
      },
    ];

    const csv = [
      'name,name_en,category,yolo_class,calories_per_100g,protein_per_100g,carbs_per_100g,fat_per_100g,source',
      'Pisang Cavendish,Banana,Buah,Banana,89,1.1,22.8,0.3,USDA',
      'Apel,Apple,Buah,Apple,52,0.3,13.8,0.2,TKPI',
      'Makanan Aneh,,Lainnya,,999,1,1,1,Test',
    ].join('\n');

    const preview = parseFoodImportPayload(csv, existing, 30);
    expect(preview.rows).toHaveLength(3);
    expect(preview.validCount).toBe(1);
    expect(preview.invalidCount).toBe(1);
    expect(preview.duplicateCount).toBe(1);
    expect(preview.rows[0].status).toBe('valid');
    expect(preview.rows[1].status).toBe('duplicate');
    expect(preview.rows[2].status).toBe('invalid');
  });

  it('formats timestamps consistently in WIB (Asia/Jakarta)', () => {
    const formatted = formatWibDateTime('2026-04-01T08:00:00.000Z');
    expect(formatted).toContain('WIB');
    expect(formatWibDateTime('')).toBe('-');
  });

  it('grants staff food write + dashboard view while still blocking food delete and user/config access', async () => {
    const service = new InMemoryCmsDataService();
    const staffActor = {
      id: 'staff-ops-1',
      email: 'staff@oopsieeats.com',
      name: 'Staf Katalog',
      role: 'staff' as const,
      status: 'active' as const,
      is_active: true,
      is_profile_complete: true,
      permissions: [],
      created_at: '2026-04-01T00:00:00.000Z',
    };

    expect(hasPermission(staffActor, 'dashboard:view')).toBe(true);
    expect(hasPermission(staffActor, 'foods:read')).toBe(true);
    expect(hasPermission(staffActor, 'foods:write')).toBe(true);
    expect(hasPermission(staffActor, 'foods:delete')).toBe(false);
    expect(hasPermission(staffActor, 'users:read')).toBe(false);
    expect(hasPermission(staffActor, 'system_config:manage')).toBe(false);

    const saved = await service.upsertFood(staffActor, {
      name: 'Tempe Kukus',
      name_en: 'Steamed Tempeh',
      category: 'Lauk Nabati',
      yolo_class: 'Tempe Goreng',
      calories_per_100g: 193,
      protein_per_100g: 19,
      carbs_per_100g: 9.4,
      fat_per_100g: 10.8,
      serving_size_g: 100,
      source: 'TKPI 2020',
      is_active: true,
    });
    expect(saved.name_en).toBe('Steamed Tempeh');
    expect(saved.source).toBe('TKPI 2020');

    const archived = await service.toggleFoodActive(staffActor, saved.id, false, 'Koreksi data');
    expect(archived.is_active).toBe(false);
    expect(archived.deactivation_reason).toBe('Koreksi data');

    await expect(service.deleteFood(staffActor, saved.id)).rejects.toThrow(/izin/i);
  });

  it('supports announcement active toggle, article return-to-draft, and bulk food upsert', async () => {
    const service = new InMemoryCmsDataService();
    const admin = await service.loginStaff('admin@oopsieeats.com', 'password123');

    const anns = await service.listAnnouncements(admin);
    const toggled = await service.toggleAnnouncementActive(admin, anns[0].id, false);
    expect(toggled.is_active).toBe(false);

    const arts = await service.listArticles(admin);
    const inReview = arts.find((a) => a.status === 'in_review');
    expect(inReview).toBeDefined();
    const backToDraft = await service.transitionArticleStatus(admin, inReview!.id, 'draft');
    expect(backToDraft.status).toBe('draft');

    const bulk = await service.bulkUpsertFoods(admin, [
      {
        name: 'Tahu Rebus',
        category: 'Lauk Nabati',
        yolo_class: '',
        calories_per_100g: 76,
        protein_per_100g: 8,
        carbs_per_100g: 1.9,
        fat_per_100g: 4.8,
        is_active: true,
      },
    ]);
    expect(bulk.imported).toBe(1);
    expect(bulk.failed).toBe(0);
  });
});
