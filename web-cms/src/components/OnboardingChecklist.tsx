import React from 'react';
import { ArrowRight, CheckCircle2, X } from 'lucide-react';
import { CmsModuleKey } from '../context/AuthContext';
import { UserRole } from '../types/rbac';

interface ChecklistStep {
  id: string;
  label: string;
  detail: string;
  targetModule: CmsModuleKey;
  filter?: string;
}

const STEPS_BY_ROLE: Record<UserRole, ChecklistStep[]> = {
  super_admin: [
    {
      id: 'sa-foods',
      label: 'Periksa pemetaan kelas YOLO di Katalog Makanan',
      detail: 'Pastikan makanan aktif memiliki kelas deteksi kamera yang valid.',
      targetModule: 'foods',
      filter: 'unmapped_yolo',
    },
    {
      id: 'sa-content',
      label: 'Tinjau artikel berstatus Menunggu Review',
      detail: 'Terbitkan artikel yang sudah siap tampil di aplikasi mobile.',
      targetModule: 'content',
      filter: 'in_review',
    },
    {
      id: 'sa-staff',
      label: 'Audit tim staf & batas toleransi Atwater',
      detail: 'Cek peran staf aktif serta jejak aktivitas terbaru di Tim & Audit.',
      targetModule: 'staff',
    },
  ],
  admin: [
    {
      id: 'adm-users',
      label: 'Pantau akun pengguna aplikasi',
      detail: 'Cek pengguna yang masih melengkapi profil atau memerlukan peninjauan.',
      targetModule: 'users',
    },
    {
      id: 'adm-content',
      label: 'Review artikel edukasi dari Editor',
      detail: 'Periksa kualitas isi dan gambar sampul sebelum diterbitkan.',
      targetModule: 'content',
      filter: 'in_review',
    },
    {
      id: 'adm-foods',
      label: 'Verifikasi data gizi makanan',
      detail: 'Pastikan nutrisi per 100g sesuai rumus Atwater.',
      targetModule: 'foods',
    },
  ],
  content_editor: [
    {
      id: 'ed-media',
      label: 'Unggah gambar sampul publik',
      detail: 'Gunakan target Sampul Publik di Pustaka Media agar gambar tampil di aplikasi mobile.',
      targetModule: 'media',
    },
    {
      id: 'ed-article',
      label: 'Tulis draf artikel edukasi',
      detail: 'Gunakan pratinjau mobile dan kirim ke status Menunggu Review.',
      targetModule: 'content',
    },
  ],
  staff: [
    {
      id: 'st-unmapped',
      label: 'Lengkapi kelas YOLO pada makanan aktif',
      detail: 'Hubungkan item makanan dengan 29 kelas resmi model deteksi.',
      targetModule: 'foods',
      filter: 'unmapped_yolo',
    },
    {
      id: 'st-add',
      label: 'Perbarui atau tambah data nutrisi per 100g',
      detail: 'Gunakan kalkulator Atwater otomatis untuk memastikan akurasi kalori.',
      targetModule: 'foods',
    },
  ],
  user: [],
};

export function getOnboardingStorageKey(userId: string): string {
  return `oopsieeats_cms_onboarding_dismissed_${userId}`;
}

export const OnboardingChecklist: React.FC<{
  role: UserRole;
  dismissed: boolean;
  onDismiss: () => void;
  onNavigate: (mod: CmsModuleKey, filter?: string) => void;
}> = ({ role, dismissed, onDismiss, onNavigate }) => {
  const steps = STEPS_BY_ROLE[role] ?? [];
  if (dismissed || steps.length === 0) return null;

  return (
    <section className="neo-card" aria-label="Panduan Mulai Cepat">
      <div style={{ marginBottom: 12 }}>
        <div className="neo-row-between" style={{ marginBottom: 4 }}>
          <h2 className="neo-section-title" style={{ margin: 0 }}>
            Panduan Mulai Cepat
          </h2>
          <button
            type="button"
            className="neo-btn neo-btn-sm"
            onClick={onDismiss}
            aria-label="Sembunyikan panduan mulai cepat"
          >
            <X size={14} aria-hidden="true" />
            <span>Sembunyikan</span>
          </button>
        </div>
        <p className="neo-help" style={{ margin: 0 }}>
          Langkah utama yang paling sering dilakukan untuk peran Anda hari ini.
        </p>
      </div>

      <div className="neo-stack-sm">
        {steps.map((step) => (
          <div
            key={step.id}
            className="neo-card-recess neo-row-between"
            style={{ padding: '10px 14px' }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <CheckCircle2
                size={18}
                aria-hidden="true"
                style={{ flexShrink: 0, marginTop: 2, color: 'var(--neo-green)' }}
              />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{step.label}</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--neo-ink-secondary)' }}>
                  {step.detail}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="neo-btn neo-btn-sm neo-btn-lime"
              onClick={() => onNavigate(step.targetModule, step.filter)}
            >
              <span>Buka</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
};
