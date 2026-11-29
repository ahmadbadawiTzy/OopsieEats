import React from 'react';
import { AccountStatus, ArticleStatus, UserRole } from '../types/rbac';

export const RoleBadge: React.FC<{ role: UserRole }> = ({ role }) => {
  switch (role) {
    case 'super_admin':
      return <span className="neo-badge neo-badge-cobalt">Super Admin</span>;
    case 'admin':
      return <span className="neo-badge neo-badge-tangerine">Admin</span>;
    case 'staff':
      return <span className="neo-badge neo-badge-recess">Staf Makanan</span>;
    case 'content_editor':
      return <span className="neo-badge neo-badge-lilac">Editor Konten</span>;
    default:
      return <span className="neo-badge neo-badge-recess">Pengguna Aplikasi</span>;
  }
};

export const AccountStatusBadge: React.FC<{ status: AccountStatus }> = ({ status }) => {
  switch (status) {
    case 'active':
      return <span className="neo-badge neo-badge-green">Aktif</span>;
    case 'pending_profile':
      return <span className="neo-badge neo-badge-hazard">Profil Belum Lengkap</span>;
    case 'suspended':
      return <span className="neo-badge neo-badge-alert">Ditangguhkan</span>;
    case 'deleted':
      return <span className="neo-badge neo-badge-alert">Dihapus</span>;
  }
};

export const ArticleStatusBadge: React.FC<{ status: ArticleStatus }> = ({ status }) => {
  switch (status) {
    case 'published':
      return <span className="neo-badge neo-badge-green">Terbit</span>;
    case 'in_review':
      return <span className="neo-badge neo-badge-hazard">Menunggu Review</span>;
    case 'draft':
      return <span className="neo-badge neo-badge-recess">Draf</span>;
    case 'archived':
      return <span className="neo-badge neo-badge-cobalt">Diarsipkan</span>;
  }
};

export const StatCard: React.FC<{
  label: string;
  value: number | string;
  subtitle?: string;
  accent?: 'lime' | 'hazard' | 'lilac' | 'paper';
  onClick?: () => void;
}> = ({ label, value, subtitle, accent = 'paper', onClick }) => {
  const bgMap = {
    lime: 'var(--neo-lime)',
    hazard: 'var(--neo-hazard)',
    lilac: 'var(--neo-lilac)',
    paper: 'var(--neo-paper)',
  };

  const inner = (
    <>
      <div className="neo-stat-label">{label}</div>
      <div className="neo-stat-value tabular-nums">{value}</div>
      {subtitle && <div className="neo-stat-sub">{subtitle}</div>}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className="neo-card neo-card-interactive"
        style={{ background: bgMap[accent] }}
        onClick={onClick}
      >
        {inner}
      </button>
    );
  }

  return (
    <div className="neo-card" style={{ background: bgMap[accent] }}>
      {inner}
    </div>
  );
};
