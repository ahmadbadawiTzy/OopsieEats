import React, { useEffect, useState, useCallback } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Database,
  FileCheck,
  FileEdit,
  FileText,
  Flame,
  HardDrive,
  Info,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Users,
  Utensils,
} from 'lucide-react';
import { StatCard } from '../components/NeoComponents';
import { useAuth } from '../context/AuthContext';
import { CmsDashboardSummary } from '../types/models';

export const DashboardPage: React.FC = () => {
  const { actor, service, checkPermission, setActiveModule, handleServiceError } = useAuth();
  const [summary, setSummary] = useState<CmsDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    setError(null);
    try {
      const data = await service.getDashboardSummary(actor);
      setSummary(data);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Gagal memuat ringkasan data operasional.');
      }
      handleServiceError(err);
    } finally {
      setLoading(false);
    }
  }, [actor, service, handleServiceError]);

  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary]);

  if (!actor) return null;

  // 1. Error State dengan Tombol Retry
  if (error && !loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        <div
          role="alert"
          data-testid="dashboard-error-state"
          className="neo-card"
          style={{
            background: '#FEE2E2',
            border: '3px solid #EF4444',
            padding: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <AlertCircle size={28} style={{ color: '#EF4444' }} />
            <div>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 900, color: '#991B1B' }}>
                Gagal Memuat Ringkasan Operasional
              </h2>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: '#B91C1C' }}>
                {error}
              </p>
            </div>
          </div>
          <div>
            <button
              type="button"
              data-testid="btn-retry-dashboard"
              onClick={() => void fetchSummary()}
              className="neo-btn neo-btn-lime"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800 }}
            >
              <RefreshCw size={16} />
              <span>Coba Lagi (Retry)</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Skeleton Loading State
  if (loading || !summary) {
    return (
      <div
        data-testid="dashboard-skeleton-loading"
        style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}
      >
        <div
          className="neo-card"
          style={{
            height: '84px',
            background: 'var(--neo-paper)',
            opacity: 0.6,
            display: 'flex',
            alignItems: 'center',
            padding: '1.5rem',
          }}
        >
          <div style={{ fontWeight: 800, color: 'var(--neo-ink-secondary)' }}>
            Memuat metrik operasional OopsieEats secara real-time...
          </div>
        </div>
        <div className="neo-grid-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="neo-card"
              style={{ height: '110px', background: 'var(--neo-canvas)', opacity: 0.5 }}
            />
          ))}
        </div>
      </div>
    );
  }

  const role = actor.role;
  const canViewUsers = checkPermission('users:read');
  const canViewAudit = checkPermission('audit_logs:read');
  const canManageStaff = checkPermission('staff:manage');
  const canWriteFoods = checkPermission('foods:write') || role === 'staff';
  const canWriteDraft = checkPermission('articles:write_draft');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* ========================================================
          ROLE-SPECIFIC WELCOME & HEADLINE BANNER
         ======================================================== */}
      {role === 'super_admin' && (
        <div
          className="neo-card"
          style={{
            background: 'var(--neo-lime)',
            border: '3px solid var(--neo-ink)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
              <ShieldCheck size={20} />
              <span style={{ fontSize: '0.75rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Ringkasan Operasional OopsieEats — Pusat Komando Super Admin
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900 }}>
              Halo, {actor.name}! Kendali Penuh Operasional
            </h2>
            <p style={{ margin: '0.25rem 0 0', fontWeight: 700, fontSize: '0.85rem' }}>
              Pantau seluruh akun pengguna, integritas audit trail, infrastruktur backend, dan katalog gizi aplikasi.
            </p>
          </div>
          <button
            type="button"
            data-testid="btn-refresh-dashboard"
            onClick={() => void fetchSummary()}
            className="neo-btn"
            style={{ background: 'var(--neo-paper)', fontWeight: 800, fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <RefreshCw size={14} />
            <span>Sinkronkan Data</span>
          </button>
        </div>
      )}

      {role === 'admin' && (
        <div
          className="neo-card"
          style={{
            background: '#BAE6FD',
            border: '3px solid var(--neo-ink)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
              <Sparkles size={20} />
              <span style={{ fontSize: '0.75rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Dashboard Administrator
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900 }}>
              Halo, {actor.name}! Operasional & Review Konten
            </h2>
            <p style={{ margin: '0.25rem 0 0', fontWeight: 700, fontSize: '0.85rem' }}>
              Kelola katalog makanan, pantau antrean artikel editorial, dan verifikasi status pengguna.
            </p>
          </div>
          <button
            type="button"
            data-testid="btn-refresh-dashboard"
            onClick={() => void fetchSummary()}
            className="neo-btn"
            style={{ background: 'var(--neo-paper)', fontWeight: 800, fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <RefreshCw size={14} />
            <span>Segarkan</span>
          </button>
        </div>
      )}

      {role === 'content_editor' && (
        <div
          className="neo-card"
          style={{
            background: 'var(--neo-lilac)',
            border: '3px solid var(--neo-ink)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
              <BookOpen size={20} />
              <span style={{ fontSize: '0.75rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Meja Redaksi & Edukasi Gizi
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900 }}>
              Halo, {actor.name}! Workspace Penulis Konten
            </h2>
            <p style={{ margin: '0.25rem 0 0', fontWeight: 700, fontSize: '0.85rem' }}>
              Susun draf artikel baru, kirim untuk review, dan pastikan artikel mengedukasi pengguna dengan informasi gizi akurat.
            </p>
          </div>
          <button
            type="button"
            data-testid="shortcut-write-article"
            onClick={() => setActiveModule('content')}
            className="neo-btn neo-btn-lime"
            style={{ fontWeight: 800, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <FileEdit size={16} />
            <span>Tulis Artikel Baru</span>
          </button>
        </div>
      )}

      {role === 'staff' && (
        <div
          className="neo-card"
          style={{
            background: '#FDE047',
            border: '3px solid var(--neo-ink)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
              <Utensils size={20} />
              <span style={{ fontSize: '0.75rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Operasional Staf Katalog
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900 }}>
              Halo, {actor.name}! Manajemen Katalog & Gizi
            </h2>
            <p style={{ margin: '0.25rem 0 0', fontWeight: 700, fontSize: '0.85rem' }}>
              Kelola entri makanan, input makronutrisi per 100g, dan pantau kalkulasi kalori Atwater 4P+4C+9F.
            </p>
          </div>
          <button
            type="button"
            data-testid="shortcut-manage-foods"
            onClick={() => setActiveModule('foods')}
            className="neo-btn"
            style={{ background: 'var(--neo-paper)', fontWeight: 800, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Utensils size={16} />
            <span>Katalog Makanan</span>
          </button>
        </div>
      )}

      {/* ========================================================
          ALERT BAR: ACTIONABLE REVIEW QUEUE (ADMIN & SUPER ADMIN)
         ======================================================== */}
      {(role === 'super_admin' || role === 'admin') && summary.content.articles_in_review > 0 && (
        <div
          role="region"
          aria-label="Antrean Review Artikel"
          className="neo-card"
          style={{
            background: 'var(--neo-hazard)',
            border: '3px solid var(--neo-ink)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '1rem 1.25rem',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Clock size={24} style={{ color: 'var(--neo-ink)' }} />
            <div>
              <div style={{ fontWeight: 900, fontSize: '0.95rem' }}>
                Perhatian: {summary.content.articles_in_review} Artikel Menunggu Tinjauan Editorial
              </div>
              <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                Draf yang diajukan oleh Content Editor memerlukan persetujuan publisher sebelum dapat tayang ke publik.
              </div>
            </div>
          </div>
          <button
            type="button"
            data-testid="btn-action-review-queue"
            onClick={() => setActiveModule('content')}
            className="neo-btn"
            style={{
              background: 'var(--neo-paper)',
              fontWeight: 800,
              fontSize: '0.8rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <span>Review Artikel Sekarang</span>
            <ArrowRight size={14} />
          </button>
        </div>
      )}

      {/* ========================================================
          QUICK ACTIONS SHORTCUTS GRID
         ======================================================== */}
      <section aria-label="Aksi Cepat Modul">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <Sparkles size={18} />
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 900, textTransform: 'uppercase' }}>
            Pintasan Tindakan Cepat (Quick Actions)
          </h3>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '0.85rem',
          }}
        >
          {canWriteFoods && (
            <button
              type="button"
              data-testid="shortcut-food-btn"
              onClick={() => setActiveModule('foods')}
              className="neo-card"
              style={{
                background: 'var(--neo-paper)',
                padding: '0.9rem 1rem',
                cursor: 'pointer',
                textAlign: 'left',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                border: '2px solid var(--neo-ink)',
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '6px',
                  background: 'var(--neo-lime)',
                  border: '2px solid var(--neo-ink)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Utensils size={18} />
              </div>
              <div>
                <div style={{ fontWeight: 900, fontSize: '0.88rem' }}>Katalog Makanan</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>
                  Tambah / audit gizi 100g
                </div>
              </div>
            </button>
          )}

          {canWriteDraft && (
            <button
              type="button"
              data-testid="shortcut-content-btn"
              onClick={() => setActiveModule('content')}
              className="neo-card"
              style={{
                background: 'var(--neo-paper)',
                padding: '0.9rem 1rem',
                cursor: 'pointer',
                textAlign: 'left',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                border: '2px solid var(--neo-ink)',
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '6px',
                  background: 'var(--neo-lilac)',
                  border: '2px solid var(--neo-ink)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <BookOpen size={18} />
              </div>
              <div>
                <div style={{ fontWeight: 900, fontSize: '0.88rem' }}>Manajemen Konten</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>
                  Tulis artikel & pengumuman
                </div>
              </div>
            </button>
          )}

          {canViewUsers && (
            <button
              type="button"
              data-testid="shortcut-users-btn"
              onClick={() => setActiveModule('users')}
              className="neo-card"
              style={{
                background: 'var(--neo-paper)',
                padding: '0.9rem 1rem',
                cursor: 'pointer',
                textAlign: 'left',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                border: '2px solid var(--neo-ink)',
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '6px',
                  background: '#BAE6FD',
                  border: '2px solid var(--neo-ink)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Users size={18} />
              </div>
              <div>
                <div style={{ fontWeight: 900, fontSize: '0.88rem' }}>Daftar Pengguna</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>
                  Konsumen & status akun
                </div>
              </div>
            </button>
          )}

          {canManageStaff && (
            <button
              type="button"
              data-testid="shortcut-staff-btn"
              onClick={() => setActiveModule('staff')}
              className="neo-card"
              style={{
                background: 'var(--neo-paper)',
                padding: '0.9rem 1rem',
                cursor: 'pointer',
                textAlign: 'left',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                border: '2px solid var(--neo-ink)',
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '6px',
                  background: '#FED7AA',
                  border: '2px solid var(--neo-ink)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Shield size={18} />
              </div>
              <div>
                <div style={{ fontWeight: 900, fontSize: '0.88rem' }}>Staf & Audit Trail</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>
                  Kelola RBAC & log aktivitas
                </div>
              </div>
            </button>
          )}
        </div>
      </section>

      {/* ========================================================
          SECTION 1: USER METRICS (SUPER ADMIN & ADMIN ONLY)
         ======================================================== */}
      {canViewUsers && (
        <section aria-label="Statistik Pengguna & Akun">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <Users size={18} />
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 900, textTransform: 'uppercase' }}>
              Statistik Pengguna & Status Akun
            </h3>
          </div>
          <div className="neo-grid-4">
            <StatCard
              label="Total Akun Terdaftar"
              value={summary.users.total}
              subtitle={`${summary.users.staff_count} Staf CMS Internal`}
              accent="paper"
            />
            <StatCard
              label="Akun Aktif (Active)"
              value={summary.users.active}
              subtitle="Konsumen aktif & terverifikasi"
              accent="lime"
            />
            <StatCard
              label="Pending Profile"
              value={summary.users.pending_profile}
              subtitle="Belum lengkapi biodata fisik"
              accent="hazard"
            />
            <StatCard
              label="Ditangguhkan (Suspended)"
              value={summary.users.suspended}
              subtitle="Akses diblokir oleh sistem"
              accent="lilac"
            />
          </div>
        </section>
      )}

      {/* ========================================================
          SECTION 2: CONTENT & CATALOG METRICS
         ======================================================== */}
      <section aria-label="Ringkasan Konten & Katalog">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <FileText size={18} />
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 900, textTransform: 'uppercase' }}>
            Ringkasan Konten Editorial & Katalog Gizi
          </h3>
        </div>
        <div className="neo-grid-4">
          <StatCard
            label="Katalog Makanan (100g)"
            value={summary.content.foods_total}
            subtitle="Tervalidasi Atwater 4P+4C+9F"
            accent="paper"
          />
          <StatCard
            label="Artikel Terpublikasi"
            value={summary.content.articles_published}
            subtitle={`Dari total ${summary.content.articles_total} artikel`}
            accent="lime"
          />
          <StatCard
            label="Menunggu Review"
            value={summary.content.articles_in_review}
            subtitle={`${summary.content.articles_draft} draf belum diajukan`}
            accent="hazard"
          />
          <StatCard
            label="Kategori & Pengumuman"
            value={`${summary.content.categories_total} / ${summary.content.announcements_active}`}
            subtitle={`${summary.content.media_total} aset media terunggah`}
            accent="lilac"
          />
        </div>
      </section>

      {/* ========================================================
          SECTION 3: ROLE-SPECIFIC SPECIAL PANELS
         ======================================================== */}
      {/* Panel Khusus Content Editor: Pipeline Status & Pedoman */}
      {role === 'content_editor' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
          <div className="neo-card" style={{ background: 'var(--neo-paper)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <FileCheck size={18} />
              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 900, textTransform: 'uppercase' }}>
                Pipeline Status Editorial
              </h4>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0.75rem', background: '#F3F4F6', borderRadius: '4px', fontWeight: 700, fontSize: '0.85rem' }}>
                <span>Draf Penulisan (Draft)</span>
                <span className="neo-badge neo-badge-paper">{summary.content.articles_draft}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0.75rem', background: '#FEF3C7', borderRadius: '4px', fontWeight: 700, fontSize: '0.85rem' }}>
                <span>Menunggu Tinjauan (In Review)</span>
                <span className="neo-badge neo-badge-hazard">{summary.content.articles_in_review}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0.75rem', background: '#D1FAE5', borderRadius: '4px', fontWeight: 700, fontSize: '0.85rem' }}>
                <span>Artikel Terbit (Published)</span>
                <span className="neo-badge neo-badge-lime">{summary.content.articles_published}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0.75rem', background: '#EDE9FE', borderRadius: '4px', fontWeight: 700, fontSize: '0.85rem' }}>
                <span>Arsip (Archived)</span>
                <span className="neo-badge neo-badge-lilac">{summary.content.articles_archived}</span>
              </div>
            </div>
          </div>

          <div className="neo-card-recess" style={{ background: '#FDFBF7', padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem' }}>
              <Info size={18} style={{ color: '#2563EB' }} />
              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 900 }}>
                Pedoman Penulisan Gizi OopsieEats
              </h4>
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.82rem', lineHeight: 1.6, color: 'var(--neo-ink)' }}>
              <li><strong>Validitas Fakta:</strong> Setiap klaim nutrisi wajib didukung oleh rujukan ilmiah atau data BPOM / USDA.</li>
              <li><strong>Struktur Konten:</strong> Gunakan judul yang informatif, ringkasan singkat, dan minimal satu gambar sampul beresolusi jelas.</li>
              <li><strong>Tag & Kategori:</strong> Sertakan kategori relevan agar mempermudah penemuan artikel di aplikasi Flutter mobile.</li>
            </ul>
          </div>
        </div>
      )}

      {/* Panel Khusus Staff: Formula Atwater Calculator Helper */}
      {role === 'staff' && (
        <div className="neo-card" style={{ background: 'var(--neo-paper)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
            <Flame size={20} style={{ color: '#EA580C' }} />
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 900, textTransform: 'uppercase' }}>
              Standar Formula Atwater (Verifikasi Gizi 100g)
            </h4>
          </div>
          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--neo-ink-secondary)', lineHeight: 1.5 }}>
            Sistem OopsieEats mewajibkan setiap entri makanan memenuhi rumus estimasi energi baku Atwater sebelum dapat disimpan:
          </p>
          <div
            className="neo-card-recess"
            style={{
              marginTop: '0.85rem',
              padding: '0.85rem 1rem',
              background: '#FEF9C3',
              border: '2px solid var(--neo-ink)',
              fontFamily: 'monospace',
              fontSize: '0.95rem',
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
            }}
          >
            <span>Energi (kkal) = (Protein × 4) + (Karbohidrat × 4) + (Lemak × 9)</span>
          </div>
          <div style={{ marginTop: '0.6rem', fontSize: '0.78rem', color: 'var(--neo-ink-secondary)', fontStyle: 'italic' }}>
            * Toleransi deviasi maksimal antara kalori terdaftar dan hasil kalkulasi Atwater adalah ±10%.
          </div>
        </div>
      )}

      {/* ========================================================
          SECTION 4: INFRASTRUCTURE & BACKEND STATUS
         ======================================================== */}
      <div
        className="neo-card-recess"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '1rem',
          padding: '1.25rem',
          background: 'var(--neo-paper)',
          border: '2px solid var(--neo-ink)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '6px',
              background: '#D1FAE5',
              border: '2px solid var(--neo-ink)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#065F46',
            }}
          >
            <Database size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--neo-ink-secondary)', fontWeight: 700 }}>
              DATABASE BACKEND
            </div>
            <div style={{ fontSize: '0.88rem', fontWeight: 900 }}>
              Cloud Firestore (nutriview-943cd)
            </div>
            <div style={{ fontSize: '0.75rem', color: '#16A34A', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <CheckCircle2 size={12} />
              <span>RBAC Rules Protected</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '6px',
              background: '#EDE9FE',
              border: '2px solid var(--neo-ink)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#5B21B6',
            }}
          >
            <HardDrive size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--neo-ink-secondary)', fontWeight: 700 }}>
              MEDIA STORAGE
            </div>
            <div style={{ fontSize: '0.88rem', fontWeight: 900 }}>
              Supabase (food-history-images)
            </div>
            <div style={{ fontSize: '0.75rem', color: '#16A34A', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <CheckCircle2 size={12} />
              <span>CORS & Bucket Terkoneksi</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '6px',
              background: '#FEF3C7',
              border: '2px solid var(--neo-ink)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#92400E',
            }}
          >
            <ShieldCheck size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--neo-ink-secondary)', fontWeight: 700 }}>
              AUTENTIKASI & ENKRIPSI
            </div>
            <div style={{ fontSize: '0.88rem', fontWeight: 900 }}>
              Firebase Auth (TLS 1.3 / HTTPS)
            </div>
            <div style={{ fontSize: '0.75rem', color: '#16A34A', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <CheckCircle2 size={12} />
              <span>Rate Limit & Anti-Enumeration</span>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================
          SECTION 5: RECENT OPERATIONAL AUDIT LOGS
         ======================================================== */}
      {canViewAudit && (
        <section aria-label="Log Audit Operasional Terbaru" className="neo-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Activity size={18} />
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 900, textTransform: 'uppercase' }}>
                Aktivitas Audit Operasional Terbaru
              </h3>
            </div>
            {canManageStaff && (
              <button
                type="button"
                data-testid="btn-view-all-audit"
                onClick={() => setActiveModule('staff')}
                className="neo-btn"
                style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem', fontWeight: 800, background: 'var(--neo-canvas)' }}
              >
                Lihat Seluruh Log
              </button>
            )}
          </div>

          {summary.recent_logs.length === 0 ? (
            <div
              className="neo-card-recess"
              data-testid="audit-empty-state"
              style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--neo-ink-secondary)' }}
            >
              Belum ada riwayat log audit operasional yang tercatat di sistem.
            </div>
          ) : (
            <div className="neo-table-wrap">
              <table className="neo-table">
                <thead>
                  <tr>
                    <th>Aksi</th>
                    <th>Target Entitas</th>
                    <th>Pelaku (Staf)</th>
                    <th>Rincian Aktivitas</th>
                    <th>Waktu (WIB)</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.recent_logs.map((log) => (
                    <tr key={log.id}>
                      <td>
                        <span className="neo-badge neo-badge-recess" style={{ fontSize: '0.75rem', fontWeight: 800 }}>
                          {log.action}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        <span style={{ textTransform: 'capitalize' }}>{log.entity_type}</span>:{' '}
                        <code style={{ fontSize: '0.8rem' }}>{log.entity_id}</code>
                      </td>
                      <td>
                        <span style={{ fontWeight: 600 }}>{log.user_email ?? log.performed_by}</span>
                      </td>
                      <td style={{ maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {log.details}
                      </td>
                      <td style={{ fontSize: '0.78rem', color: 'var(--neo-ink-secondary)', whiteSpace: 'nowrap' }}>
                        {log.created_at ? new Date(log.created_at).toLocaleString('id-ID') : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
