import React from 'react';
import { AccountStatus, ArticleStatus, UserRole } from '../types/rbac';

export const RoleBadge: React.FC<{ role: UserRole }> = ({ role }) => {
  switch (role) {
    case 'super_admin':
      return <span className="neo-badge neo-badge-cobalt">SUPER ADMIN</span>;
    case 'admin':
      return <span className="neo-badge neo-badge-tangerine">ADMIN</span>;
    case 'staff':
      return <span className="neo-badge neo-badge-recess">STAFF</span>;
    case 'content_editor':
      return <span className="neo-badge neo-badge-lilac">CONTENT EDITOR</span>;
    default:
      return <span className="neo-badge neo-badge-recess">CONSUMER USER</span>;
  }
};

export const AccountStatusBadge: React.FC<{ status: AccountStatus }> = ({ status }) => {
  switch (status) {
    case 'active':
      return <span className="neo-badge neo-badge-green">ACTIVE</span>;
    case 'pending_profile':
      return <span className="neo-badge neo-badge-hazard">PENDING PROFILE</span>;
    case 'suspended':
      return <span className="neo-badge neo-badge-alert">SUSPENDED</span>;
    case 'deleted':
      return <span className="neo-badge neo-badge-alert">DELETED</span>;
  }
};

export const ArticleStatusBadge: React.FC<{ status: ArticleStatus }> = ({ status }) => {
  switch (status) {
    case 'published':
      return <span className="neo-badge neo-badge-green">PUBLISHED</span>;
    case 'in_review':
      return <span className="neo-badge neo-badge-hazard">IN REVIEW</span>;
    case 'draft':
      return <span className="neo-badge neo-badge-recess">DRAFT</span>;
    case 'archived':
      return <span className="neo-badge neo-badge-cobalt">ARCHIVED</span>;
  }
};

export const StatCard: React.FC<{
  label: string;
  value: number | string;
  subtitle?: string;
  accent?: 'lime' | 'hazard' | 'lilac' | 'paper';
}> = ({ label, value, subtitle, accent = 'paper' }) => {
  const bgMap = {
    lime: 'var(--neo-lime)',
    hazard: 'var(--neo-hazard)',
    lilac: 'var(--neo-lilac)',
    paper: 'var(--neo-paper)',
  };

  return (
    <div className="neo-card" style={{ background: bgMap[accent] }}>
      <div
        style={{
          fontSize: '0.75rem',
          fontWeight: 900,
          textTransform: 'uppercase',
          color: 'var(--neo-ink)',
        }}
      >
        {label}
      </div>
      <div
        className="tabular-nums"
        style={{
          fontSize: '1.9rem',
          fontWeight: 900,
          margin: '0.25rem 0',
          color: 'var(--neo-ink)',
        }}
      >
        {value}
      </div>
      {subtitle && (
        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--neo-ink-secondary)' }}>
          {subtitle}
        </div>
      )}
    </div>
  );
};
