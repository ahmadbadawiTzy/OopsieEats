import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Users,
  Utensils,
} from 'lucide-react';
import { CmsModuleKey, useAuth } from '../context/AuthContext';
import { RoleBadge, StatCard } from '../components/NeoComponents';
import { InlineAlert, PageHeader, SkeletonBlock } from '../components/NeoPrimitives';
import {
  getOnboardingStorageKey,
  OnboardingChecklist,
} from '../components/OnboardingChecklist';
import { formatWibDateTime } from '../core/security';
import { isSupabaseConfigured } from '../core/supabase';
import { CmsDashboardSummary, CmsSessionInfo } from '../types/models';

interface AttentionItem {
  id: string;
  label: string;
  count: number;
  detail: string;
  targetModule: CmsModuleKey;
  filter?: string;
}

export const DashboardPage: React.FC = () => {
  const { actor, service, navigateWithFilter, checkPermission } = useAuth();
  const [summary, setSummary] = useState<CmsDashboardSummary | null>(null);
  const [sessionInfo, setSessionInfo] = useState<CmsSessionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    if (!actor) return true;
    try {
      return sessionStorage.getItem(getOnboardingStorageKey(actor.id)) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!actor) return;
    const onReset = () => setOnboardingDismissed(false);
    window.addEventListener('oopsieeats:onboarding-reset', onReset);
    return () => window.removeEventListener('oopsieeats:onboarding-reset', onReset);
  }, [actor]);

  const loadSummary = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    setError(null);
    try {
      const [data, sess] = await Promise.all([
        service.getDashboardSummary(actor),
        service.getSessionInfo ? service.getSessionInfo().catch(() => null) : Promise.resolve(null),
      ]);
      setSummary(data);
      setSessionInfo(sess);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan operasional.');
    } finally {
      setLoading(false);
    }
  }, [actor, service]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  if (!actor) return null;

  const dismissOnboarding = () => {
    setOnboardingDismissed(true);
    try {
      sessionStorage.setItem(getOnboardingStorageKey(actor.id), '1');
    } catch {
      // Abaikan jika sessionStorage tidak tersedia
    }
  };

  const roleHeader: Record<string, { title: string; subtitle: string }> = {
    super_admin: {
      title: 'Ringkasan Operasional',
      subtitle: 'Pantau kualitas katalog makanan, antrean editorial, akun pengguna, dan jejak audit.',
    },
    admin: {
      title: 'Ringkasan Operasional',
      subtitle: 'Pantau antrean review artikel, katalog makanan, dan status akun pengguna.',
    },
    content_editor: {
      title: 'Ringkasan Editorial',
      subtitle: 'Pantau progres draf artikel, kategori, dan pustaka media edukasi.',
    },
    staff: {
      title: 'Ringkasan Katalog Makanan',
      subtitle: 'Pantau kelengkapan nutrisi per 100g, pemetaan kelas YOLO, dan validasi Atwater.',
    },
  };

  const headerCopy = roleHeader[actor.role] ?? roleHeader.admin;

  if (loading && !summary) {
    return (
      <div className="neo-stack">
        <PageHeader title={headerCopy.title} subtitle={headerCopy.subtitle} />
        <div className="neo-grid-4">
          <SkeletonBlock height={108} />
          <SkeletonBlock height={108} />
          <SkeletonBlock height={108} />
          <SkeletonBlock height={108} />
        </div>
        <SkeletonBlock height={220} />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="neo-stack" data-testid="dashboard-error-state">
        <PageHeader title={headerCopy.title} subtitle={headerCopy.subtitle} />
        <InlineAlert tone="error" title="Gagal memuat data ringkasan">
          {error ?? 'Data tidak tersedia saat ini.'}
        </InlineAlert>
        <div>
          <button
            type="button"
            data-testid="btn-retry-dashboard"
            className="neo-btn neo-btn-lime"
            onClick={() => void loadSummary()}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Coba Muat Ulang</span>
          </button>
        </div>
      </div>
    );
  }

  const attentionItems: AttentionItem[] = [];
  if (checkPermission('articles:write_draft') && summary.content.articles_in_review > 0) {
    attentionItems.push({
      id: 'articles-in-review',
      label: 'Artikel menunggu review',
      count: summary.content.articles_in_review,
      detail: 'Siap diperiksa dan diterbitkan ke aplikasi mobile.',
      targetModule: 'content',
      filter: 'in_review',
    });
  }
  const foodsActive = summary.content.foods_active ?? summary.content.foods_total;
  const foodsUnmappedYolo = summary.content.foods_unmapped_yolo ?? 0;
  const foodsHighDeviation = summary.content.foods_high_deviation ?? 0;

  if (checkPermission('foods:write') && foodsUnmappedYolo > 0) {
    attentionItems.push({
      id: 'foods-unmapped-yolo',
      label: 'Makanan aktif belum terhubung kelas YOLO',
      count: foodsUnmappedYolo,
      detail: 'Belum dapat dicocokkan otomatis oleh fitur pindai kamera.',
      targetModule: 'foods',
      filter: 'unmapped_yolo',
    });
  }
  if (checkPermission('foods:write') && foodsHighDeviation > 0) {
    attentionItems.push({
      id: 'foods-high-deviation',
      label: 'Makanan dengan deviasi Atwater tinggi',
      count: foodsHighDeviation,
      detail: 'Selisih kalori dan makro melebihi batas toleransi konfigurasi.',
      targetModule: 'foods',
      filter: 'high_deviation',
    });
  }
  if (checkPermission('users:read') && summary.users.pending_profile > 0) {
    attentionItems.push({
      id: 'users-pending',
      label: 'Pengguna belum melengkapi profil',
      count: summary.users.pending_profile,
      detail: 'Akun terdaftar yang masih perlu melengkapi profil.',
      targetModule: 'users',
      filter: 'pending_profile',
    });
  }
  if (checkPermission('users:read') && summary.users.suspended > 0) {
    attentionItems.push({
      id: 'users-suspended',
      label: 'Akun pengguna ditangguhkan',
      count: summary.users.suspended,
      detail: 'Akun yang dinonaktifkan melalui penangguhan.',
      targetModule: 'users',
      filter: 'suspended',
    });
  }

  const userTotalDisplay = summary.users.capped ? '≥200' : summary.users.total;

  return (
    <div className="neo-stack">
      <PageHeader
        title={headerCopy.title}
        subtitle={headerCopy.subtitle}
        actions={
          <button
            type="button"
            className="neo-btn neo-btn-sm"
            onClick={() => void loadSummary()}
            disabled={loading}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>{loading ? 'Memuat...' : 'Muat Ulang'}</span>
          </button>
        }
      />

      {sessionInfo?.mode === 'firebase' && (
        <p className="neo-muted-sm">
          Ringkasan mencakup hingga 200 akun, makanan, dan artikel per jenis, serta 100 pengumuman dan aset media per jenis.
        </p>
      )}

      {/* KPI Grid (Role-Scoped, Clickable Drill-Down) */}
      <section aria-label="Metrik Utama" className="neo-grid-4">
        {actor.role === 'staff' && (
          <>
            <StatCard
              label="Makanan Aktif"
              value={foodsActive}
              subtitle={`dari ${summary.content.foods_total} total katalog`}
              accent="lime"
              onClick={() => navigateWithFilter('foods', 'active')}
            />
            <StatCard
              label="Belum Peta YOLO"
              value={foodsUnmappedYolo}
              subtitle="Perlu pemetaan kelas deteksi"
              accent={foodsUnmappedYolo > 0 ? 'hazard' : 'paper'}
              onClick={() => navigateWithFilter('foods', 'unmapped_yolo')}
            />
            <StatCard
              label="Deviasi Atwater"
              value={foodsHighDeviation}
              subtitle="Perlu verifikasi makro/kalori"
              accent={foodsHighDeviation > 0 ? 'hazard' : 'paper'}
              onClick={() => navigateWithFilter('foods', 'high_deviation')}
            />
            <StatCard
              label="Total Katalog"
              value={summary.content.foods_total}
              subtitle="Termasuk item nonaktif"
              onClick={() => navigateWithFilter('foods', 'all')}
            />
          </>
        )}

        {actor.role === 'content_editor' && (
          <>
            <StatCard
              label="Artikel Terbit"
              value={summary.content.articles_published}
              subtitle="Tampil di aplikasi mobile"
              accent="lime"
              onClick={() => navigateWithFilter('content', 'published')}
            />
            <StatCard
              label="Menunggu Review"
              value={summary.content.articles_in_review}
              subtitle="Antrean persetujuan Admin"
              accent={summary.content.articles_in_review > 0 ? 'hazard' : 'paper'}
              onClick={() => navigateWithFilter('content', 'in_review')}
            />
            <StatCard
              label="Draf Berjalan"
              value={summary.content.articles_draft}
              subtitle={`${summary.content.categories_total} kategori tersedia`}
              onClick={() => navigateWithFilter('content', 'draft')}
            />
            <StatCard
              label="Pustaka Media"
              value={summary.content.media_total}
              subtitle="Sampul & aset gambar"
              onClick={() => navigateWithFilter('media')}
            />
          </>
        )}

        {(actor.role === 'super_admin' || actor.role === 'admin') && (
          <>
            <StatCard
              label="Akun Terdaftar"
              value={userTotalDisplay}
              subtitle={`${summary.users.active} aktif · ${summary.users.staff_count} staf`}
              accent="lime"
              onClick={() => navigateWithFilter('users')}
            />
            <StatCard
              label="Makanan Aktif"
              value={foodsActive}
              subtitle={`${foodsUnmappedYolo} belum peta YOLO`}
              onClick={() => navigateWithFilter('foods')}
            />
            <StatCard
              label="Artikel Terbit"
              value={summary.content.articles_published}
              subtitle={`${summary.content.articles_in_review} menunggu review`}
              accent={summary.content.articles_in_review > 0 ? 'hazard' : 'paper'}
              onClick={() => navigateWithFilter('content', summary.content.articles_in_review > 0 ? 'in_review' : 'all')}
            />
            <StatCard
              label="Pengumuman Aktif"
              value={summary.content.announcements_active}
              subtitle={`${summary.content.media_total} aset media tersimpan`}
              onClick={() => navigateWithFilter('content', 'announcements')}
            />
          </>
        )}
      </section>

      {/* Asymmetric Two-Column Operational Body */}
      <div className="neo-grid-asymmetric">
        {/* Primary Column: Attention Queue + Role Operations */}
        <div className="neo-stack">
          <section className="neo-card" aria-label="Perlu Perhatian Hari Ini">
            <h2 className="neo-section-title">Perlu Perhatian Hari Ini</h2>
            {attentionItems.length === 0 ? (
              <div className="neo-card-recess neo-row" style={{ gap: 10 }}>
                <CheckCircle2 size={18} aria-hidden="true" style={{ color: 'var(--neo-green)' }} />
                <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                  Tidak ada antrean mendesak. Seluruh indikator operasional dalam kondisi baik.
                </span>
              </div>
            ) : (
              <div className="neo-stack-sm">
                {attentionItems.map((item) => (
                  <div
                    key={item.id}
                    className="neo-card-recess neo-row-between"
                    style={{ padding: '12px 14px' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                      <AlertTriangle
                        size={18}
                        aria-hidden="true"
                        style={{ flexShrink: 0, marginTop: 2, color: 'var(--neo-warning-ink)' }}
                      />
                      <div>
                        <div className="neo-row" style={{ gap: 8 }}>
                          <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>{item.label}</span>
                          <span className="neo-badge neo-badge-hazard tabular-nums">{item.count}</span>
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--neo-ink-secondary)', marginTop: 2 }}>
                          {item.detail}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="neo-btn neo-btn-sm neo-btn-lime"
                      onClick={() => navigateWithFilter(item.targetModule, item.filter)}
                    >
                      <span>Tinjau</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Audit Logs for Admin & Super Admin */}
          {checkPermission('audit_logs:read') && (
            <section className="neo-card" aria-label="Aktivitas Audit Terbaru">
              <div className="neo-row-between" style={{ marginBottom: 12 }}>
                <h2 className="neo-section-title" style={{ margin: 0 }}>
                  Aktivitas Audit Terbaru
                </h2>
                <button
                  type="button"
                  className="neo-btn neo-btn-sm"
                  onClick={() => navigateWithFilter('staff', 'audit')}
                >
                  Lihat Semua Log
                </button>
              </div>
              {summary.recent_logs.length === 0 ? (
                <p className="neo-help" style={{ margin: 0 }}>
                  Belum ada catatan aktivitas audit.
                </p>
              ) : (
                <div className="neo-table-wrap">
                  <table className="neo-table">
                    <thead>
                      <tr>
                        <th>Waktu (WIB)</th>
                        <th>Aksi</th>
                        <th>Pelaku</th>
                        <th>Target & Rincian</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.recent_logs.map((log) => (
                        <tr key={log.id}>
                          <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                            {formatWibDateTime(log.created_at)}
                          </td>
                          <td>
                            <span className="neo-badge neo-badge-recess">{log.action}</span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                              <span className="neo-mono" style={{ fontSize: '0.78rem' }}>
                                {log.performed_by}
                              </span>
                              {log.actor_role && <RoleBadge role={log.actor_role} />}
                            </div>
                          </td>
                          <td style={{ fontSize: '0.82rem' }}>
                            <div style={{ fontWeight: 600 }}>
                              {log.user_email || log.entity_id}
                            </div>
                            <div style={{ color: 'var(--neo-ink-secondary)', marginTop: 2 }}>
                              {log.details}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Staff Food Operator Atwater Reference */}
          {actor.role === 'staff' && (
            <section className="neo-card" aria-label="Panduan Rumus Atwater">
              <h2 className="neo-section-title">Referensi Validasi Gizi (Atwater)</h2>
              <p style={{ margin: '0 0 10px', fontSize: '0.88rem', color: 'var(--neo-ink-secondary)' }}>
                Setiap data nutrisi per 100g diperiksa otomatis menggunakan rumus standar Atwater sebelum disimpan ke aplikasi mobile:
              </p>
              <div className="neo-card-recess neo-mono" style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                Kalori ≈ (4 × Protein) + (4 × Karbohidrat) + (9 × Lemak)
              </div>
              <p className="neo-help">
                Jika selisih nilai kalori melebihi batas toleransi konfigurasi, periksa kembali angka makro dari sumber TKPI atau USDA.
              </p>
            </section>
          )}

          {/* Content Editor Pipeline Guidance */}
          {actor.role === 'content_editor' && (
            <section className="neo-card" aria-label="Panduan Alur Editorial">
              <h2 className="neo-section-title">Alur Penerbitan Artikel Mobile</h2>
              <ol style={{ margin: 0, paddingLeft: 20, fontSize: '0.88rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <li>Unggah gambar sampul melalui <strong>Pustaka Media</strong> dengan target <strong>Sampul Publik</strong>.</li>
                <li>Tulis artikel dengan paragraf polos tanpa simbol Markdown mentah (<code>##</code>, <code>**</code>) agar rapi di aplikasi mobile.</li>
                <li>Ubah status ke <strong>Menunggu Review</strong> agar Admin dapat meninjau dan menerbitkan.</li>
              </ol>
            </section>
          )}
        </div>

        {/* Secondary Column: Onboarding Checklist + Quick Shortcuts */}
        <div className="neo-stack">
          <OnboardingChecklist
            role={actor.role}
            dismissed={onboardingDismissed}
            onDismiss={dismissOnboarding}
            onNavigate={(mod, filter) => navigateWithFilter(mod, filter)}
          />

          <section className="neo-card" aria-label="Pintasan Cepat">
            <h2 className="neo-section-title">Pintasan Modul</h2>
            <div className="neo-stack-sm">
              {checkPermission('foods:write') && (
                <button
                  type="button"
                  data-testid="shortcut-foods-btn"
                  className="neo-btn"
                  style={{ justifyContent: 'space-between', width: '100%' }}
                  onClick={() => navigateWithFilter('foods')}
                >
                  <span className="neo-row">
                    <Utensils size={16} aria-hidden="true" />
                    <span>Kelola Katalog Makanan</span>
                  </span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
              {checkPermission('articles:write_draft') && (
                <button
                  type="button"
                  data-testid="shortcut-content-btn"
                  className="neo-btn"
                  style={{ justifyContent: 'space-between', width: '100%' }}
                  onClick={() => navigateWithFilter('content')}
                >
                  <span className="neo-row">
                    <BookOpen size={16} aria-hidden="true" />
                    <span>Buka Editorial & Artikel</span>
                  </span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
              {checkPermission('users:read') && (
                <button
                  type="button"
                  data-testid="shortcut-users-btn"
                  className="neo-btn"
                  style={{ justifyContent: 'space-between', width: '100%' }}
                  onClick={() => navigateWithFilter('users')}
                >
                  <span className="neo-row">
                    <Users size={16} aria-hidden="true" />
                    <span>Pantau Pengguna Aplikasi</span>
                  </span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
              {(checkPermission('staff:manage') || checkPermission('audit_logs:read')) && (
                <button
                  type="button"
                  data-testid="shortcut-staff-btn"
                  className="neo-btn"
                  style={{ justifyContent: 'space-between', width: '100%' }}
                  onClick={() => navigateWithFilter('staff')}
                >
                  <span className="neo-row">
                    <ShieldCheck size={16} aria-hidden="true" />
                    <span>Tim Staf, Audit & Pengaturan</span>
                  </span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          </section>

          <section className="neo-card neo-stack-sm" aria-label="Status Sistem dan Sesi">
            <h2 className="neo-section-title" style={{ marginBottom: 4 }}>
              Status Sistem & Sesi
            </h2>
            <div className="neo-stack-sm" style={{ fontSize: '0.84rem' }}>
              <div className="neo-row-between">
                <span style={{ color: 'var(--neo-ink-secondary)' }}>Autentikasi & Database</span>
                <span className={`neo-badge ${sessionInfo?.mode === 'firebase' ? 'neo-badge-lime' : 'neo-badge-recess'}`}>
                  {sessionInfo?.mode === 'firebase' ? 'Firebase Live' : 'Mode Uji / Memori'}
                </span>
              </div>
              <div className="neo-row-between">
                <span style={{ color: 'var(--neo-ink-secondary)' }}>Storage Media</span>
                <span className={`neo-badge ${isSupabaseConfigured ? 'neo-badge-lime' : 'neo-badge-recess'}`}>
                  {isSupabaseConfigured ? 'Supabase Terhubung' : 'Mode Lokal'}
                </span>
              </div>
              {typeof sessionInfo?.remainingMinutes === 'number' && (
                <div className="neo-row-between">
                  <span style={{ color: 'var(--neo-ink-secondary)' }}>Sisa Masa Sesi</span>
                  <span className="neo-mono" style={{ fontWeight: 700 }}>
                    {sessionInfo.remainingMinutes} menit
                  </span>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
