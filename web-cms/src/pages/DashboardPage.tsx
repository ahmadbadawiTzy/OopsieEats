import React, { useEffect, useState } from 'react';
import { Activity, FileText, ShieldCheck, Users } from 'lucide-react';
import { StatCard } from '../components/NeoComponents';
import { useAuth } from '../context/AuthContext';
import { CmsDashboardSummary } from '../types/models';

export const DashboardPage: React.FC = () => {
  const { actor, service, checkPermission, handleServiceError } = useAuth();
  const [summary, setSummary] = useState<CmsDashboardSummary | null>(null);

  useEffect(() => {
    if (!actor) return;
    service
      .getDashboardSummary(actor)
      .then(setSummary)
      .catch(handleServiceError);
  }, [actor, service, handleServiceError]);

  if (!actor || !summary) {
    return <div className="neo-card">Memuat ringkasan operasional...</div>;
  }

  const canViewUsers = checkPermission('users:read');
  const canViewAudit = checkPermission('audit_logs:read');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div className="neo-card" style={{ background: 'var(--neo-lime)' }}>
        <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 900 }}>
          Ringkasan Operasional OopsieEats
        </h2>
        <p style={{ margin: '0.25rem 0 0', fontWeight: 700, fontSize: '0.88rem' }}>
          Pemantauan lintas modul: Katalog Makanan Atwater, Artikel Edukasi, Pengumuman, dan Keamanan Akun.
        </p>
      </div>

      {canViewUsers && (
        <section aria-label="Ringkasan Akun Pengguna">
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
              subtitle="Akses penuh sesuai role"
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
              subtitle="Diblokir di aturan keamanan"
              accent="lilac"
            />
          </div>
        </section>
      )}

      <section aria-label="Ringkasan Konten dan Katalog">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <FileText size={18} />
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 900, textTransform: 'uppercase' }}>
            Ringkasan Konten & Katalog Gizi
          </h3>
        </div>
        <div className="neo-grid-4">
          <StatCard
            label="Artikel Terpublikasi"
            value={summary.content.articles_published}
            subtitle={`Total ${summary.content.articles_total} artikel`}
            accent="lime"
          />
          <StatCard
            label="Menunggu Review"
            value={summary.content.articles_in_review}
            subtitle={`${summary.content.articles_draft} masih berstatus draft`}
            accent="hazard"
          />
          <StatCard
            label="Katalog Makanan (100g)"
            value={summary.content.foods_total}
            subtitle="Tervalidasi Atwater 4P+4C+9F"
            accent="paper"
          />
          <StatCard
            label="Kategori & Media"
            value={`${summary.content.categories_total} / ${summary.content.media_total}`}
            subtitle={`${summary.content.announcements_active} pengumuman aktif`}
            accent="lilac"
          />
        </div>
      </section>

      {canViewAudit && (
        <section aria-label="Log Audit Operasional Terbaru" className="neo-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
            <Activity size={18} />
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 900, textTransform: 'uppercase' }}>
              Aktivitas Audit Terbaru
            </h3>
          </div>
          <div className="neo-table-wrap">
            <table className="neo-table">
              <thead>
                <tr>
                  <th>Aksi</th>
                  <th>Target</th>
                  <th>Pelaku</th>
                  <th>Rincian</th>
                </tr>
              </thead>
              <tbody>
                {summary.recent_logs.map((log) => (
                  <tr key={log.id}>
                    <td>
                      <span className="neo-badge neo-badge-recess">{log.action}</span>
                    </td>
                    <td style={{ fontWeight: 700 }}>
                      {log.entity_type}: <code>{log.entity_id}</code>
                    </td>
                    <td>{log.user_email ?? log.performed_by}</td>
                    <td>{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="neo-card-recess" style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
        <ShieldCheck size={18} />
        <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>
          Status Infrastruktur: Firebase Firestore (`nutriview-943cd`) & Supabase Storage (`food-history-images`) terproteksi RBAC.
        </span>
      </div>
    </div>
  );
};
