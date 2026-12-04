import { validateAtwater } from './atwater';
import { CmsFoodRecord } from '../types/models';

export interface MagicByteValidationResult {
  valid: boolean;
  detectedMime?: 'image/jpeg' | 'image/png' | 'image/webp';
  message: string;
}

/**
 * Memverifikasi signature biner (magic bytes) file gambar di klien sebelum diunggah.
 * Mencegah file non-gambar / script yang hanya mengganti ekstensi atau Content-Type.
 */
export async function validateImageMagicBytes(file: Blob): Promise<MagicByteValidationResult> {
  if (file.size < 12) {
    return {
      valid: false,
      message: 'File terlalu kecil atau rusak — bukan gambar JPEG, PNG, atau WEBP yang valid.',
    };
  }
  const slice = file.slice(0, 12);
  let buf: ArrayBuffer;
  if (typeof slice.arrayBuffer === 'function') {
    buf = await slice.arrayBuffer();
  } else if (typeof file.arrayBuffer === 'function') {
    buf = (await file.arrayBuffer()).slice(0, 12);
  } else {
    buf = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error ?? new Error('Gagal membaca file gambar.'));
      reader.readAsArrayBuffer(slice);
    });
  }
  const bytes = new Uint8Array(buf);

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, detectedMime: 'image/jpeg', message: 'Signature biner JPEG valid.' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { valid: true, detectedMime: 'image/png', message: 'Signature biner PNG valid.' };
  }

  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, detectedMime: 'image/webp', message: 'Signature biner WEBP valid.' };
  }

  return {
    valid: false,
    message: 'Signature biner file tidak valid — file ini bukan gambar JPEG, PNG, atau WEBP asli.',
  };
}

/**
 * Hanya mengizinkan URL HTTPS yang valid (menolak javascript:, data:, http:, atau whitespace).
 */
export function isSafeHttpsUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Melindungi ekspor CSV dari CSV/Spreadsheet Formula Injection (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  const escaped = safe.replace(/"/g, '""');
  if (/[",\n\r]/.test(escaped) || safe !== str) {
    return `"${escaped}"`;
  }
  return escaped;
}

export function buildSafeCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const bodyLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  return [headerLine, ...bodyLines].join('\n');
}

/**
 * Menghapus properti bernilai `undefined` agar Firestore Web SDK `setDoc()` tidak melempar
 * `Unsupported field value: undefined`.
 */
export function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const result: Partial<T> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      (result as Record<string, unknown>)[key] = value;
    }
  }
  return result;
}

/**
 * Format waktu seragam zona Asia/Jakarta (WIB) untuk seluruh tabel & audit log CMS.
 */
export function formatWibDateTime(iso?: string | null): string {
  if (!iso || !iso.trim()) return '-';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  try {
    const formatted = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(parsed));
    return `${formatted} WIB`;
  } catch {
    return `${new Date(parsed).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  }
}

export interface ParsedFoodImportInput {
  name: string;
  name_en?: string;
  category: string;
  yolo_class: string;
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  serving_size_g?: number;
  source?: string;
  is_active: boolean;
}

export interface FoodImportPreviewRow {
  rowNumber: number;
  data: ParsedFoodImportInput;
  status: 'valid' | 'duplicate' | 'invalid';
  reason?: string;
}

export interface FoodImportPreview {
  rows: FoodImportPreviewRow[];
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
  parseError?: string;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Mem-parsing input impor massal makanan (CSV atau JSON) lengkap dengan validasi Atwater
 * dan deteksi duplikat nama / kelas YOLO sebelum menulis ke database.
 */
export function parseFoodImportPayload(
  rawText: string,
  existingFoods: CmsFoodRecord[],
  maxDeviationPercent = 30,
): FoodImportPreview {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { rows: [], validCount: 0, duplicateCount: 0, invalidCount: 0, parseError: 'Data impor kosong.' };
  }

  let rawObjects: Record<string, unknown>[] = [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) {
        return { rows: [], validCount: 0, duplicateCount: 0, invalidCount: 0, parseError: 'Format JSON harus berupa array objek makanan.' };
      }
      rawObjects = parsed.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
    } catch {
      return { rows: [], validCount: 0, duplicateCount: 0, invalidCount: 0, parseError: 'JSON tidak valid. Periksa tanda koma dan tanda kutip.' };
    }
  } else {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      return {
        rows: [],
        validCount: 0,
        duplicateCount: 0,
        invalidCount: 0,
        parseError: 'CSV minimal harus memiliki 1 baris header dan 1 baris data.',
      };
    }
    const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
    rawObjects = lines.slice(1).map((line) => {
      const vals = splitCsvLine(line);
      const obj: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        obj[h] = vals[idx] ?? '';
      });
      return obj;
    });
  }

  if (rawObjects.length > 100) {
    return {
      rows: [],
      validCount: 0,
      duplicateCount: 0,
      invalidCount: 0,
      parseError: 'Maksimal 100 baris per sekali impor agar mudah ditinjau dengan aman.',
    };
  }

  const existingNames = new Set(existingFoods.map((f) => f.name.trim().toLowerCase()));
  const existingYolo = new Set(
    existingFoods.map((f) => f.yolo_class.trim().toLowerCase()).filter(Boolean),
  );
  const seenNames = new Set<string>();

  const rows: FoodImportPreviewRow[] = rawObjects.map((raw, idx) => {
    const name = String(raw.name ?? '').trim();
    const nameEn = String(raw.name_en ?? '').trim();
    const category = String(raw.category ?? 'Makanan Utama').trim() || 'Makanan Utama';
    const yoloClass = String(raw.yolo_class ?? '').trim();
    const calories = Number(raw.calories_per_100g ?? raw.calories_kcal_per_100g ?? NaN);
    const protein = Number(raw.protein_per_100g ?? raw.protein_g_per_100g ?? NaN);
    const carbs = Number(raw.carbs_per_100g ?? raw.carbs_g_per_100g ?? NaN);
    const fat = Number(raw.fat_per_100g ?? raw.fat_g_per_100g ?? NaN);
    const servingRaw = raw.serving_size_g !== undefined && String(raw.serving_size_g).trim() !== ''
      ? Number(raw.serving_size_g)
      : undefined;
    const source = String(raw.source ?? '').trim() || undefined;
    const isActive = raw.is_active === false || String(raw.is_active).toLowerCase() === 'false' ? false : true;

    const data: ParsedFoodImportInput = {
      name,
      name_en: nameEn || undefined,
      category,
      yolo_class: yoloClass,
      calories_per_100g: Number.isFinite(calories) ? calories : 0,
      protein_per_100g: Number.isFinite(protein) ? protein : 0,
      carbs_per_100g: Number.isFinite(carbs) ? carbs : 0,
      fat_per_100g: Number.isFinite(fat) ? fat : 0,
      serving_size_g: servingRaw && Number.isFinite(servingRaw) && servingRaw > 0 ? servingRaw : undefined,
      source,
      is_active: isActive,
    };

    if (!name || name.length > 120) {
      return { rowNumber: idx + 1, data, status: 'invalid', reason: 'Nama makanan wajib diisi (1–120 karakter).' };
    }
    if (!Number.isFinite(calories) || !Number.isFinite(protein) || !Number.isFinite(carbs) || !Number.isFinite(fat)) {
      return { rowNumber: idx + 1, data, status: 'invalid', reason: 'Nilai kalori/makronutrisi harus berupa angka valid.' };
    }
    const atwater = validateAtwater(
      {
        calories_per_100g: calories,
        protein_per_100g: protein,
        carbs_per_100g: carbs,
        fat_per_100g: fat,
      },
      maxDeviationPercent,
    );
    if (!atwater.isValid) {
      return { rowNumber: idx + 1, data, status: 'invalid', reason: atwater.errorMessage ?? 'Nilai gizi tidak sesuai Atwater.' };
    }

    const nameKey = name.toLowerCase();
    const yoloKey = yoloClass.toLowerCase();
    if (existingNames.has(nameKey) || seenNames.has(nameKey)) {
      return { rowNumber: idx + 1, data, status: 'duplicate', reason: `Nama "${name}" sudah ada di katalog atau duplikat di file.` };
    }
    if (yoloKey && existingYolo.has(yoloKey)) {
      return { rowNumber: idx + 1, data, status: 'duplicate', reason: `Kelas YOLO "${yoloClass}" sudah digunakan makanan lain.` };
    }
    seenNames.add(nameKey);

    return { rowNumber: idx + 1, data, status: 'valid' };
  });

  return {
    rows,
    validCount: rows.filter((r) => r.status === 'valid').length,
    duplicateCount: rows.filter((r) => r.status === 'duplicate').length,
    invalidCount: rows.filter((r) => r.status === 'invalid').length,
  };
}

export const INPUT_LIMITS = {
  emailMax: 120,
  passwordMin: 6,
  passwordMax: 128,
  searchMax: 120,
  articleTitleMin: 5,
  articleTitleMax: 180,
  articleSummaryMax: 500,
  categoryNameMin: 2,
  categoryNameMax: 80,
} as const;

export function sanitizeSearchQuery(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').slice(0, INPUT_LIMITS.searchMax);
}

export function validateTextLength(
  value: string,
  label: string,
  min: number,
  max: number,
): string | null {
  const trimmed = value.trim();
  if (trimmed.length < min) {
    return `${label} wajib diisi minimal ${min} karakter.`;
  }
  if (trimmed.length > max) {
    return `${label} maksimal ${max} karakter.`;
  }
  return null;
}

export function validateLoginCredentials(email: string, password: string): string | null {
  const trimmedEmail = email.trim();
  if (!trimmedEmail || trimmedEmail.length > INPUT_LIMITS.emailMax) {
    return 'Masukkan alamat email staf yang valid (maksimal 120 karakter).';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    return 'Format alamat email tidak valid.';
  }
  if (password.length < INPUT_LIMITS.passwordMin || password.length > INPUT_LIMITS.passwordMax) {
    return `Kata sandi harus terdiri dari ${INPUT_LIMITS.passwordMin} hingga ${INPUT_LIMITS.passwordMax} karakter.`;
  }
  return null;
}
