import React from 'react';
import { Calendar, Clock, ExternalLink, User } from 'lucide-react';
import { ArticleReference, CitationStyle } from '../../types/editorial';
import {
  buildDoiUrl,
  formatReferenceParts,
} from '../../utils/citationFormatter';
import { sanitizeEditorialHtml } from '../../utils/editorialCodec';

interface ArticleRendererProps {
  title: string;
  summary: string;
  categoryName: string;
  authorName: string;
  coverImageUrl?: string;
  coverImageAlt?: string;
  htmlContent: string;
  references: ArticleReference[];
  citationStyle: CitationStyle;
  publishedAt?: string;
  updatedAt?: string;
  readingTimeMinutes?: number;
  viewportMode?: 'desktop' | 'mobile';
}

export const ArticleRenderer: React.FC<ArticleRendererProps> = ({
  title,
  summary,
  categoryName,
  authorName,
  coverImageUrl,
  coverImageAlt,
  htmlContent,
  references,
  citationStyle,
  publishedAt,
  updatedAt,
  readingTimeMinutes,
  viewportMode = 'desktop',
}) => {
  const [coverFailed, setCoverFailed] = React.useState(false);
  React.useEffect(() => {
    setCoverFailed(false);
  }, [coverImageUrl]);

  const safeHtml = sanitizeEditorialHtml(htmlContent || '<p></p>');
  const dateLabel = publishedAt
    ? new Date(publishedAt).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : updatedAt
      ? `Diperbarui ${new Date(updatedAt).toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })}`
      : 'Draf Pratinjau';

  const handleBodyClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const anchor = target.closest('a[data-citation-index]') as HTMLAnchorElement | null;
    if (anchor) {
      e.preventDefault();
      const idx = anchor.getAttribute('data-citation-index');
      if (idx) {
        const refEl = document.getElementById(`ref-${idx}`);
        refEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  return (
    <article
      className={`neo-article-reader ${viewportMode === 'mobile' ? 'is-mobile-frame' : 'is-desktop-frame'}`}
      data-testid={`article-preview-${viewportMode}`}
    >
      <header className="neo-reader-header">
        <span className="neo-badge neo-badge-lime">{categoryName || 'Umum'}</span>
        <h1 className="neo-reader-title">{title || 'Judul Artikel Belum Diisi'}</h1>
        {summary && <p className="neo-reader-excerpt">{summary}</p>}
        <div className="neo-reader-meta">
          <span>
            <User size={13} aria-hidden="true" /> {authorName || 'Tim Editorial OopsieEats'}
          </span>
          <span>
            <Calendar size={13} aria-hidden="true" /> {dateLabel}
          </span>
          {readingTimeMinutes && (
            <span>
              <Clock size={13} aria-hidden="true" /> {readingTimeMinutes} menit baca
            </span>
          )}
        </div>
      </header>

      {coverImageUrl && !coverFailed && (
        <figure className="neo-reader-cover">
          <img
            src={coverImageUrl}
            alt={coverImageAlt || title || 'Gambar sampul artikel'}
            referrerPolicy="no-referrer"
            onError={() => setCoverFailed(true)}
          />
          {coverImageAlt && <figcaption>{coverImageAlt}</figcaption>}
        </figure>
      )}

      <div
        className="neo-reader-body"
        onClick={handleBodyClick}
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />

      {references.length > 0 && (
        <section
          className="neo-reader-references"
          aria-label="Daftar Referensi"
          data-testid="published-references-section"
        >
          <div className="neo-reader-ref-header">
            <h2>Referensi &amp; Sumber Ilmiah</h2>
            <span className="neo-badge neo-badge-neutral">
              {citationStyle === 'apa7'
                ? 'APA 7th'
                : citationStyle === 'vancouver'
                  ? 'Vancouver'
                  : 'Numbered'}
            </span>
          </div>
          <ol className="neo-reader-ref-list">
            {references.map((ref, idx) => {
              const num = idx + 1;
              const parts = formatReferenceParts(ref, num, citationStyle);
              const doiUrl = buildDoiUrl(ref.doi);
              const targetUrl = doiUrl ?? parts.linkUrl;

              return (
                <li key={ref.id} id={`ref-${num}`} className="neo-reader-ref-item">
                  <span className="neo-reader-ref-num">{parts.prefix}</span>
                  <div className="neo-reader-ref-body">
                    <span>{parts.lead} </span>
                    {targetUrl ? (
                      <a
                        href={targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="neo-reader-ref-title-link"
                      >
                        {parts.title} <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    ) : (
                      <em>{parts.title}</em>
                    )}
                    {'. '}
                    {parts.tail && <span>{parts.tail} </span>}
                    {doiUrl && (
                      <a
                        href={doiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="neo-reader-doi-pill"
                      >
                        https://doi.org/{ref.doi}
                      </a>
                    )}
                    {ref.description && (
                      <div className="neo-reader-ref-note">{ref.description}</div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </article>
  );
};
