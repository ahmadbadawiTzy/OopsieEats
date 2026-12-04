import React, { useEffect, useState } from 'react';
import { AccountStatus, ArticleStatus, UserRole } from '../types/rbac';

export function useIsMobileViewport(breakpointPx = 768): boolean {
  const getMatches = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(`(max-width: ${breakpointPx}px)`).matches
      : false;

  const [isMobile, setIsMobile] = useState<boolean>(getMatches);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia(`(max-width: ${breakpointPx}px)`);
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [breakpointPx]);

  return isMobile;
}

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

export const UserAvatar: React.FC<{
  name: string;
  size?: 'sm' | 'md' | 'lg';
  photoUrl?: string | null;
}> = ({ name, size = 'md', photoUrl }) => {
  const [imgFailed, setImgFailed] = React.useState(false);
  React.useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';
  if (photoUrl && !imgFailed) {
    return (
      <span aria-hidden="true" className={`neo-avatar neo-avatar-${size}`}>
        <img
          src={photoUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
        />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`neo-avatar neo-avatar-${size}`}>
      {initial}
    </span>
  );
};

export const PaginationBar: React.FC<{
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
}> = ({ page, totalPages, totalItems, pageSize, onPageChange, itemLabel = 'data' }) => {
  if (totalItems <= pageSize) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);
  return (
    <div className="neo-pagination" role="navigation" aria-label={`Paginasi ${itemLabel}`}>
      <span>
        Menampilkan <strong className="tabular-nums">{start}–{end}</strong> dari{' '}
        <strong className="tabular-nums">{totalItems}</strong> {itemLabel}
      </span>
      <div className="neo-row">
        <button
          type="button"
          className="neo-btn neo-btn-sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Sebelumnya
        </button>
        <span className="tabular-nums">
          Hal. {page} / {totalPages}
        </span>
        <button
          type="button"
          className="neo-btn neo-btn-sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
};

export const StatCard: React.FC<{
  label: string;
  value: number | string;
  subtitle?: string;
  accent?: 'lime' | 'hazard' | 'lilac' | 'paper';
  onClick?: () => void;
}> = ({ label, value, subtitle, accent = 'paper', onClick }) => {
  const accentClass = `neo-stat-${accent}`;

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
        className={`neo-card neo-card-interactive ${accentClass}`}
        onClick={onClick}
      >
        {inner}
      </button>
    );
  }

  return (
    <div className={`neo-card ${accentClass}`}>
      {inner}
    </div>
  );
};
