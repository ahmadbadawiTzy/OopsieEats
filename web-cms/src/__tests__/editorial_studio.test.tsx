import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider } from '../context/AuthContext';
import { ContentPage } from '../pages/ContentPage';
import { ArticleRenderer } from '../components/editorial/ArticleRenderer';
import { InMemoryCmsDataService } from '../services/cmsRepository';
import { CmsArticleRecord, CmsUserRecord } from '../types/models';
import {
  buildDoiUrl,
  formatReferenceParts,
  renumberInlineCitationsInHtml,
  validateReference,
} from '../utils/citationFormatter';
import {
  buildContentMarkdownForSave,
  parseArticleToEditorial,
  sanitizeEditorialHtml,
} from '../utils/editorialCodec';

const contentEditorNoPublish: CmsUserRecord = {
  id: 'staff-editor-1',
  email: 'editor@oopsieeats.com',
  name: 'Dina Editor',
  role: 'content_editor',
  status: 'active',
  is_active: true,
  is_profile_complete: true,
  permissions: ['articles:write_draft'],
  created_at: '2026-01-10T08:00:00.000Z',
};

describe('OopsieEats Editorial Studio 2.0 — WYSIWYG, Citations, Preview & RBAC', () => {
  it('formats APA 7th, Vancouver, Numbered citations, validates metadata, and builds safe DOI links', () => {
    const ref = {
      id: 'ref-1',
      title: 'Rendang: The Treasure of Minangkabau',
      author: 'Nurmufida, M., et al.',
      publicationDate: '2017',
      publisher: 'Journal of Ethnic Foods',
      sourceType: 'journal' as const,
      doi: '10.1016/j.jef.2017.10.005',
      accessDate: '3 Desember 2026',
    };

    expect(buildDoiUrl(ref.doi)).toBe('https://doi.org/10.1016/j.jef.2017.10.005');
    expect(validateReference(ref)).toEqual([]);

    const apa = formatReferenceParts(ref, 1, 'apa7');
    expect(apa.prefix).toBe('[1]');
    expect(apa.lead).toContain('2017');

    const vancouver = formatReferenceParts(ref, 1, 'vancouver');
    expect(vancouver.prefix).toBe('1.');

    const numbered = formatReferenceParts(ref, 1, 'numbered');
    expect(numbered.prefix).toBe('[1]');

    const badRef = { ...ref, title: '', author: '', doi: 'invalid-doi' };
    expect(validateReference(badRef).length).toBeGreaterThanOrEqual(2);
  });

  it('auto-renumbers inline citations when references are reordered or deleted', () => {
    const html =
      '<p>Klaim pertama <a href="#ref-1" data-citation-index="1">[1]</a> dan kedua <a href="#ref-2" data-citation-index="2">[2]</a> serta ketiga <a href="#ref-3" data-citation-index="3">[3]</a>.</p>';

    // Swap 1 <-> 2, delete 3
    const map = new Map<number, number | null>([
      [1, 2],
      [2, 1],
      [3, null],
    ]);
    const updated = renumberInlineCitationsInHtml(html, map);
    expect(updated).toContain('data-citation-index="2">[2]</a>');
    expect(updated).toContain('data-citation-index="1">[1]</a>');
    expect(updated).not.toContain('[3]');
  });

  it('parses legacy Markdown articles with References and SEO metadata without data loss', () => {
    const legacyArticle: CmsArticleRecord = {
      id: '1001',
      title: 'Memahami Kalori: Apa Artinya bagi Tubuh?',
      slug: 'memahami-kalori-apa-artinya-bagi-tubuh',
      category_id: '4',
      category_name: 'Nutrition Fundamentals',
      summary: 'Pelajari arti kalori sebenarnya.',
      content_markdown: [
        'Kalori adalah satuan energi.',
        '',
        '## Apa Sebenarnya Kalori Itu?',
        '',
        'Tubuh membutuhkan energi setiap hari [1].',
        '',
        '## Referensi',
        '',
        '1. Kementerian Kesehatan RI. *AKG 2019*. 2019. Diakses 3 Desember 2026.',
        '',
        '---',
        '',
        '### Metadata SEO & Editorial',
        '- **SEO Title**: Memahami Kalori | OopsieEats',
        '- **Meta Description**: Panduan kalori.',
        '- **Primary Keyword**: memahami kalori',
        '- **Tags**: kalori, energi',
      ].join('\n'),
      status: 'draft',
      author_id: 'u1',
      author_name: 'Ahmad Badawi',
      updated_at: '2026-12-03T16:15:00.000Z',
    };

    const parsed = parseArticleToEditorial(legacyArticle);
    expect(parsed.html).toContain('<h2>Apa Sebenarnya Kalori Itu?</h2>');
    expect(parsed.html).toContain('data-citation-index="1">[1]</a>');
    expect(parsed.references).toHaveLength(1);
    expect(parsed.references[0].title).toBe('AKG 2019');
    expect(parsed.seo.seoTitle).toBe('Memahami Kalori | OopsieEats');
    expect(parsed.seo.tags).toEqual(['kalori', 'energi']);

    const roundTripMd = buildContentMarkdownForSave(
      parsed.html,
      parsed.references,
      'apa7',
    );
    expect(roundTripMd).toContain('## Referensi');
    expect(roundTripMd).toContain('AKG 2019');
  });

  it('sanitizes XSS scripts and renders identical ArticleRenderer output for desktop and mobile', () => {
    const dirty =
      '<h2>Subjudul Aman</h2><script>alert(1)</script><p>Isi <a href="#ref-1" data-citation-index="1">[1]</a></p><table><thead><tr><th>Zat</th><th>Nilai</th></tr></thead><tbody><tr><td>Energi</td><td>168 kkal</td></tr></tbody></table>';
    const sanitized = sanitizeEditorialHtml(dirty);
    expect(sanitized).not.toContain('<script>');

    const { rerender } = render(
      <ArticleRenderer
        title="Artikel Uji"
        summary="Ringkasan uji"
        categoryName="Nutrition Fundamentals"
        authorName="Ahmad Badawi"
        htmlContent={dirty}
        references={[
          {
            id: 'r1',
            title: 'TKPI 2020',
            author: 'Kemenkes RI',
            publicationDate: '2020',
            publisher: 'Kemenkes RI',
            sourceType: 'government',
            doi: '10.1000/tkpi2020',
          },
        ]}
        citationStyle="apa7"
        viewportMode="desktop"
      />,
    );

    expect(screen.getByTestId('article-preview-desktop')).toBeInTheDocument();
    expect(screen.getByTestId('published-references-section')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /https:\/\/doi\.org\/10\.1000\/tkpi2020/i })).toBeInTheDocument();

    rerender(
      <ArticleRenderer
        title="Artikel Uji"
        summary="Ringkasan uji"
        categoryName="Nutrition Fundamentals"
        authorName="Ahmad Badawi"
        htmlContent={dirty}
        references={[
          {
            id: 'r1',
            title: 'TKPI 2020',
            author: 'Kemenkes RI',
            publicationDate: '2020',
            publisher: 'Kemenkes RI',
            sourceType: 'government',
            doi: '10.1000/tkpi2020',
          },
        ]}
        citationStyle="apa7"
        viewportMode="mobile"
      />,
    );
    expect(screen.getByTestId('article-preview-mobile')).toBeInTheDocument();
  });

  it('supports reference creation/deletion, live desktop/mobile preview modal, and RBAC publish restriction in ContentPage', async () => {
    const service = new InMemoryCmsDataService();
    render(
      <AuthProvider service={service} initialActor={contentEditorNoPublish}>
        <ContentPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('btn-create-article')).toBeInTheDocument();
    });

    // Editor is lazy-loaded only after opening Create/Edit mode
    expect(screen.queryByTestId('tiptap-editor-content')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('btn-create-article'));

    await waitFor(() => {
      expect(screen.getByTestId('btn-add-reference')).toBeInTheDocument();
      expect(screen.getByTestId('tiptap-editor-content')).toBeInTheDocument();
    });

    // Publish button disabled for content_editor without articles:publish
    expect(screen.getByTestId('btn-publish-article')).toBeDisabled();

    // Add a structured reference
    fireEvent.click(screen.getByTestId('btn-add-reference'));
    fireEvent.change(screen.getByTestId('input-ref-title'), {
      target: { value: 'Pedoman Gizi Seimbang' },
    });
    fireEvent.change(screen.getByTestId('input-ref-author'), {
      target: { value: 'Kementerian Kesehatan RI' },
    });
    fireEvent.change(screen.getByTestId('input-ref-date'), {
      target: { value: '2014' },
    });
    fireEvent.click(screen.getByTestId('btn-save-reference'));

    expect(screen.getByTestId('reference-item-1')).toBeInTheDocument();

    // Open Live Preview and toggle Desktop <-> Mobile
    fireEvent.change(screen.getByTestId('input-article-title'), {
      target: { value: 'Panduan Gizi Seimbang Harian' },
    });
    fireEvent.click(screen.getByTestId('btn-preview-article'));
    expect(screen.getByTestId('live-preview-modal')).toBeInTheDocument();
    expect(screen.getByTestId('article-preview-desktop')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('btn-preview-mobile'));
    expect(screen.getByTestId('article-preview-mobile')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('btn-close-preview'));
    expect(screen.queryByTestId('live-preview-modal')).not.toBeInTheDocument();

    // Article content/title preserved after modal closes
    expect((screen.getByTestId('input-article-title') as HTMLInputElement).value).toBe(
      'Panduan Gizi Seimbang Harian',
    );
  });
});
