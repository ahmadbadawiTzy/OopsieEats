import { z } from 'zod';

const VALIDATION_LIMITS = {
  emailMax: 120,
  passwordMin: 6,
  passwordMax: 128,
} as const;

function isValidHttpsUrl(raw: string): boolean {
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
 * Daftar kata sandi paling umum / lemah untuk mencegah penggunaan kredensial mudah ditebak
 * (OWASP ASVS 5.0 §6.2.4 — tanpa memaksakan aturan komposisi karakter yang menghambat passphrase).
 */
const COMMON_WEAK_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'password123',
  'password123!',
  'qwerty123',
  'qwertyuiop',
  'admin123',
  'admin1234',
  'administrator',
  'superadmin',
  'welcome1',
  'welcome123',
  'iloveyou',
  'letmein123',
  'abc12345',
  '11111111',
  '00000000',
  'oopsieeats',
  'oopsieeats123',
  'nutriview',
  'nutriview123',
]);

export function isCommonWeakPassword(password: string): boolean {
  const normalized = password.trim().toLowerCase();
  return COMMON_WEAK_PASSWORDS.has(normalized);
}

export function firstZodErrorMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Input tidak valid.';
}

export const uidSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{3,128}$/, 'Format ID akun tidak valid.');

export const staffEmailSchema = z
  .string()
  .trim()
  .min(1, 'Masukkan alamat email staf yang valid (maksimal 120 karakter).')
  .max(VALIDATION_LIMITS.emailMax, 'Masukkan alamat email staf yang valid (maksimal 120 karakter).')
  .email('Format alamat email tidak valid.');

export const loginCredentialsSchema = z.object({
  email: staffEmailSchema,
  password: z
    .string()
    .min(
      VALIDATION_LIMITS.passwordMin,
      `Kata sandi harus terdiri dari ${VALIDATION_LIMITS.passwordMin} hingga ${VALIDATION_LIMITS.passwordMax} karakter.`,
    )
    .max(
      VALIDATION_LIMITS.passwordMax,
      `Kata sandi harus terdiri dari ${VALIDATION_LIMITS.passwordMin} hingga ${VALIDATION_LIMITS.passwordMax} karakter.`,
    ),
});

export const passwordResetEmailSchema = z.object({
  email: staffEmailSchema,
});

export const reauthPasswordSchema = z.object({
  password: z
    .string()
    .min(1, 'Masukkan kata sandi akun Anda untuk konfirmasi.')
    .max(VALIDATION_LIMITS.passwordMax, `Kata sandi maksimal ${VALIDATION_LIMITS.passwordMax} karakter.`),
});

export const totpOtpSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Kode autentikator harus berupa 6 digit angka.');

export const newPasswordSchema = z
  .string()
  .min(8, 'Kata sandi baru minimal 8 karakter.')
  .max(VALIDATION_LIMITS.passwordMax, `Kata sandi baru maksimal ${VALIDATION_LIMITS.passwordMax} karakter.`)
  .refine((val) => !isCommonWeakPassword(val), {
    message: 'Kata sandi terlalu umum dan mudah ditebak. Gunakan kombinasi yang lebih unik.',
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Kata sandi saat ini wajib diisi.')
      .max(VALIDATION_LIMITS.passwordMax, 'Kata sandi saat ini terlalu panjang.'),
    newPassword: newPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Konfirmasi kata sandi baru tidak cocok.',
    path: ['confirmPassword'],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'Kata sandi baru tidak boleh sama dengan kata sandi saat ini.',
    path: ['newPassword'],
  });

export const userRoleSchema = z.enum(['user', 'staff', 'content_editor', 'admin', 'super_admin']);

export const suspendUserInputSchema = z
  .object({
    targetUserId: uidSchema,
    suspend: z.boolean(),
    reason: z.string().trim().max(500, 'Alasan penangguhan maksimal 500 karakter.'),
  })
  .refine((data) => !data.suspend || data.reason.length >= 4, {
    message: 'Alasan penangguhan wajib diisi minimal 4 karakter.',
    path: ['reason'],
  });

export const updateStaffRoleInputSchema = z.object({
  targetUserId: uidSchema,
  newRole: userRoleSchema,
  permissions: z.array(z.string().min(1).max(64)).max(32),
});

export const upsertFoodInputSchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  name: z
    .string()
    .trim()
    .min(1, 'Nama makanan wajib diisi.')
    .max(120, 'Nama makanan maksimal 120 karakter.'),
  name_en: z.string().trim().max(120, 'Nama Inggris maksimal 120 karakter.').optional(),
  category: z.string().trim().max(80, 'Kategori maksimal 80 karakter.'),
  yolo_class: z.string().trim().max(80, 'Kelas YOLO maksimal 80 karakter.'),
  calories_per_100g: z.number().finite().min(0, 'Kalori tidak boleh negatif.').max(5000, 'Kalori maksimal 5000 kkal/100g.'),
  protein_per_100g: z.number().finite().min(0, 'Protein tidak boleh negatif.').max(500, 'Protein maksimal 500g/100g.'),
  carbs_per_100g: z.number().finite().min(0, 'Karbohidrat tidak boleh negatif.').max(500, 'Karbohidrat maksimal 500g/100g.'),
  fat_per_100g: z.number().finite().min(0, 'Lemak tidak boleh negatif.').max(500, 'Lemak maksimal 500g/100g.'),
  serving_size_g: z.number().finite().positive().max(10000).optional(),
  source: z.string().trim().max(120).optional(),
  deactivation_reason: z.string().trim().max(500).optional(),
  is_active: z.boolean(),
});

export const upsertCategoryInputSchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  name: z
    .string()
    .trim()
    .min(1, 'Nama dan slug kategori wajib diisi.')
    .max(100, 'Nama kategori maksimal 100 karakter.'),
  slug: z
    .string()
    .trim()
    .min(1, 'Nama dan slug kategori wajib diisi.')
    .max(120, 'Slug kategori maksimal 120 karakter.'),
  description: z.string().trim().max(500, 'Deskripsi kategori maksimal 500 karakter.'),
});

export const articleStatusSchema = z.enum(['draft', 'in_review', 'published', 'archived']);

export const upsertArticleInputSchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  title: z
    .string()
    .trim()
    .min(1, 'Judul dan konten artikel wajib diisi.')
    .max(200, 'Judul artikel maksimal 200 karakter.'),
  slug: z.string().trim().max(200, 'Slug artikel maksimal 200 karakter.'),
  category_id: z.string().trim().max(128),
  summary: z.string().trim().max(1000, 'Ringkasan artikel maksimal 1000 karakter.'),
  content_markdown: z
    .string()
    .refine((val) => val.trim().length > 0, { message: 'Judul dan konten artikel wajib diisi.' })
    .refine((val) => val.length <= 100000, { message: 'Konten artikel melebihi batas 100.000 karakter.' }),
  structured_content: z.string().max(100000).optional(),
  cover_image_url: z
    .string()
    .trim()
    .max(2048)
    .optional()
    .refine((val) => !val || isValidHttpsUrl(val), {
      message: 'URL gambar sampul harus menggunakan protokol HTTPS yang valid.',
    }),
  status: articleStatusSchema,
});

export const upsertAnnouncementInputSchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  title: z
    .string()
    .trim()
    .min(1, 'Judul dan isi pengumuman wajib diisi.')
    .max(200, 'Judul pengumuman maksimal 200 karakter.'),
  body: z
    .string()
    .trim()
    .min(1, 'Judul dan isi pengumuman wajib diisi.')
    .max(2000, 'Isi pengumuman maksimal 2000 karakter.'),
  severity: z.enum(['info', 'warning', 'urgent']),
  is_active: z.boolean(),
});

export const updateSystemConfigPatchSchema = z.object({
  maintenance_mode: z.boolean().optional(),
  atwater_max_deviation_percent: z
    .number()
    .finite()
    .min(5, 'Batas deviasi Atwater harus berada di antara 5% hingga 50%.')
    .max(50, 'Batas deviasi Atwater harus berada di antara 5% hingga 50%.')
    .optional(),
  global_banner_message: z.string().max(500, 'Pesan banner maksimal 500 karakter.').optional(),
});

export const uploadMediaMetaSchema = z.object({
  name: z.string().trim().min(1, 'Nama file wajib diisi.').max(200, 'Nama file maksimal 200 karakter.'),
  type: z.enum(['image/jpeg', 'image/png', 'image/webp'], {
    errorMap: () => ({ message: 'Format file tidak didukung. Gunakan JPG, PNG, atau WEBP.' }),
  }),
  size: z
    .number()
    .int()
    .positive('File kosong tidak dapat diunggah.')
    .max(5 * 1024 * 1024, 'Ukuran file melebihi batas maksimum 5 MB.'),
  visibility: z.enum(['private', 'public']).optional(),
});
