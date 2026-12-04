import { ArticleReference, CitationStyle } from '../types/editorial';

export function buildDoiUrl(doi?: string): string | null {
  if (!doi) return null;
  const clean = doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
  if (!clean || !/^10\.\d{4,9}\/\S+$/i.test(clean)) return null;
  return `https://doi.org/${clean}`;
}

export function isSafeReferenceUrl(url?: string): boolean {
  if (!url || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateReference(ref: ArticleReference): string[] {
  const issues: string[] = [];
  if (!ref.title.trim()) issues.push('Judul sumber wajib diisi.');
  if (!ref.author.trim()) issues.push('Penulis atau organisasi wajib diisi.');
  if (!ref.publicationDate.trim() && !ref.accessDate?.trim()) {
    issues.push('Cantumkan tahun/tanggal publikasi atau tanggal akses.');
  }
  if (ref.doi?.trim() && !buildDoiUrl(ref.doi)) {
    issues.push('Format DOI tidak valid (contoh: 10.1000/xyz123).');
  }
  if (ref.url?.trim() && !isSafeReferenceUrl(ref.url)) {
    issues.push('URL sumber harus memakai http:// atau https:// yang valid.');
  }
  return issues;
}

export function formatReferenceParts(
  ref: ArticleReference,
  index: number,
  style: CitationStyle,
): {
  prefix: string;
  lead: string;
  title: string;
  tail: string;
  linkUrl: string | null;
  doiUrl: string | null;
} {
  const author = ref.author.trim() || 'Penulis tidak tercantum';
  const yearOrDate = ref.publicationDate.trim() || 'n.d.';
  const publisher = ref.publisher.trim();
  const access = ref.accessDate?.trim() ? `Diakses ${ref.accessDate.trim()}.` : '';
  const doiUrl = buildDoiUrl(ref.doi);
  const directUrl = isSafeReferenceUrl(ref.url) ? ref.url!.trim() : null;
  const linkUrl = doiUrl ?? directUrl;

  if (style === 'vancouver') {
    const pubPart = publisher ? `${publisher}; ${yearOrDate}.` : `${yearOrDate}.`;
    return {
      prefix: `${index}.`,
      lead: `${author}.`,
      title: ref.title.trim(),
      tail: [pubPart, access].filter(Boolean).join(' '),
      linkUrl,
      doiUrl,
    };
  }

  if (style === 'numbered') {
    const meta = [publisher, yearOrDate !== 'n.d.' ? yearOrDate : '']
      .filter(Boolean)
      .join(', ');
    return {
      prefix: `[${index}]`,
      lead: `${author}${meta ? ` (${meta})` : ''}.`,
      title: ref.title.trim(),
      tail: access,
      linkUrl,
      doiUrl,
    };
  }

  // APA 7th edition
  return {
    prefix: `[${index}]`,
    lead: `${author} (${yearOrDate}).`,
    title: ref.title.trim(),
    tail: [publisher ? `${publisher}.` : '', access].filter(Boolean).join(' '),
    linkUrl,
    doiUrl,
  };
}

export function formatReferencePlainText(
  ref: ArticleReference,
  index: number,
  style: CitationStyle,
): string {
  const parts = formatReferenceParts(ref, index, style);
  return [parts.prefix, parts.lead, `${parts.title}.`, parts.tail, parts.linkUrl ?? '']
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Rewrites inline citations `[n]` inside HTML content according to `indexMap`
 * (1-based old index -> 1-based new index, or `null` if deleted).
 */
export function renumberInlineCitationsInHtml(
  html: string,
  indexMap: Map<number, number | null>,
): string {
  return html.replace(
    /<a([^>]*data-citation-index="(\d+)"[^>]*)>\[(\d+)\]<\/a>|\[(\d+)\]/g,
    (match, attrs, attrIdx, linkNum, bareNum) => {
      const oldIdx = Number(attrIdx || linkNum || bareNum);
      if (!indexMap.has(oldIdx)) return match;
      const nextIdx = indexMap.get(oldIdx);
      if (nextIdx === null || nextIdx === undefined) {
        return '';
      }
      if (attrs) {
        const updatedAttrs = String(attrs)
          .replace(/data-citation-index="\d+"/, `data-citation-index="${nextIdx}"`)
          .replace(/href="#ref-\d+"/, `href="#ref-${nextIdx}"`);
        return `<a${updatedAttrs}>[${nextIdx}]</a>`;
      }
      return `[${nextIdx}]`;
    },
  );
}
