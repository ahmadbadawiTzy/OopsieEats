import DOMPurify from 'dompurify';
import {
  ArticleReference,
  ArticleSeoMetadata,
  CitationStyle,
  DEFAULT_ARTICLE_SEO,
  EditorialDocumentPayload,
} from '../types/editorial';
import { CmsArticleRecord } from '../types/models';
import { formatReferencePlainText } from './citationFormatter';

const ALLOWED_TAGS = [
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'hr',
  'a',
  'img',
  'figure',
  'figcaption',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'mark',
  'span',
];

const ALLOWED_ATTR = [
  'href',
  'target',
  'rel',
  'src',
  'alt',
  'title',
  'width',
  'height',
  'style',
  'class',
  'data-citation-index',
  'data-align',
  'colspan',
  'rowspan',
];

export function sanitizeEditorialHtml(rawHtml: string): string {
  const clean = DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
  });
  return clean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inlineMarkdownToHtml(line: string): string {
  let out = escapeHtml(line);
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\[(\d+)\]/g, '<a href="#ref-$1" data-citation-index="$1">[$1]</a>');
  return out;
}

/**
 * Converts legacy Markdown body (without References/SEO tail) into clean TipTap-compatible HTML.
 */
export function markdownBodyToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      htmlParts.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      htmlParts.push('</ol>');
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeLists();
      continue;
    }
    if (line === '---') {
      closeLists();
      htmlParts.push('<hr />');
      continue;
    }
    if (line.startsWith('### ')) {
      closeLists();
      htmlParts.push(`<h3>${inlineMarkdownToHtml(line.slice(4))}</h3>`);
      continue;
    }
    if (line.startsWith('## ')) {
      closeLists();
      htmlParts.push(`<h2>${inlineMarkdownToHtml(line.slice(3))}</h2>`);
      continue;
    }
    if (line.startsWith('# ')) {
      closeLists();
      htmlParts.push(`<h1>${inlineMarkdownToHtml(line.slice(2))}</h1>`);
      continue;
    }
    if (line.startsWith('> ')) {
      closeLists();
      htmlParts.push(`<blockquote><p>${inlineMarkdownToHtml(line.slice(2))}</p></blockquote>`);
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      if (inOl) {
        htmlParts.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        htmlParts.push('<ul>');
        inUl = true;
      }
      htmlParts.push(`<li>${inlineMarkdownToHtml(line.replace(/^[-*]\s+/, ''))}</li>`);
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      if (inUl) {
        htmlParts.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        htmlParts.push('<ol>');
        inOl = true;
      }
      htmlParts.push(`<li>${inlineMarkdownToHtml(line.replace(/^\d+\.\s+/, ''))}</li>`);
      continue;
    }
    closeLists();
    htmlParts.push(`<p>${inlineMarkdownToHtml(line)}</p>`);
  }
  closeLists();
  return htmlParts.join('');
}

function parseLegacyReferenceLine(raw: string, idx: number): ArticleReference {
  const cleaned = raw.replace(/^\d+\.\s+/, '').trim();
  const titleMatch = cleaned.match(/\*([^*]+)\*/);
  const title = titleMatch ? titleMatch[1].trim() : cleaned;
  const beforeTitle = titleMatch ? cleaned.slice(0, titleMatch.index).replace(/\.\s*$/, '').trim() : '';
  const afterTitle = titleMatch ? cleaned.slice((titleMatch.index ?? 0) + titleMatch[0].length).replace(/^\.\s*/, '').trim() : '';
  const yearMatch = afterTitle.match(/\b(19|20)\d{2}\b/);
  const accessMatch = afterTitle.match(/Diakses\s+([^.]+)/i);
  const urlMatch = cleaned.match(/https?:\/\/\S+/);
  const doiMatch = cleaned.match(/10\.\d{4,9}\/[^\s)]+/i);

  return {
    id: `ref-${Date.now()}-${idx}`,
    author: beforeTitle || 'Kementerian / Lembaga Resmi',
    title,
    publicationDate: yearMatch ? yearMatch[0] : '',
    publisher: afterTitle
      .replace(/Diakses\s+[^.]+/gi, '')
      .replace(/\b(19|20)\d{2}\b/g, '')
      .replace(/^[.,\s]+|[.,\s]+$/g, ''),
    sourceType: /who|fao/i.test(beforeTitle)
      ? 'organization'
      : /kementerian|bpom|badan/i.test(beforeTitle)
        ? 'government'
        : 'journal',
    doi: doiMatch ? doiMatch[0] : undefined,
    url: urlMatch ? urlMatch[0] : undefined,
    accessDate: accessMatch ? accessMatch[1].trim() : undefined,
  };
}

function parseLegacySeoBlock(block: string): ArticleSeoMetadata {
  const get = (label: string) => {
    const m = block.match(new RegExp(`\\*\\*${label}\\*\\*:\\s*(.+)`, 'i'));
    return m ? m[1].trim().replace(/^`|`$/g, '') : '';
  };
  const splitList = (val: string) =>
    val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  return {
    seoTitle: get('SEO Title'),
    metaDescription: get('Meta Description'),
    primaryKeyword: get('Primary Keyword'),
    secondaryKeywords: splitList(get('Secondary Keywords')),
    imageAltText: get('Image Alt Text'),
    tags: splitList(get('Tags')),
    internalLinkingSuggestions: splitList(get('Internal Linking Suggestions')),
  };
}

export function parseArticleToEditorial(art?: CmsArticleRecord | null): EditorialDocumentPayload {
  if (!art) {
    return {
      version: 2,
      tiptapJson: { type: 'doc', content: [{ type: 'paragraph' }] },
      html: '<p></p>',
      references: [],
      citationStyle: 'apa7',
      seo: { ...DEFAULT_ARTICLE_SEO },
    };
  }

  if (art.structured_content && art.structured_content.trim().startsWith('{"version":2')) {
    try {
      const parsed = JSON.parse(art.structured_content) as EditorialDocumentPayload;
      if (parsed && parsed.version === 2) {
        return {
          ...parsed,
          references: Array.isArray(parsed.references) ? parsed.references : [],
          citationStyle: parsed.citationStyle ?? 'apa7',
          seo: { ...DEFAULT_ARTICLE_SEO, ...(parsed.seo ?? {}) },
        };
      }
    } catch {
      // Fallback to Markdown parser below
    }
  }

  const raw = art.content_markdown || '';
  const seoSplit = raw.split(/\n---\s*\n### Metadata SEO & Editorial/i);
  const withoutSeo = seoSplit[0] ?? raw;
  const seo = seoSplit[1] ? parseLegacySeoBlock(seoSplit[1]) : { ...DEFAULT_ARTICLE_SEO };

  const refSplit = withoutSeo.split(/\n## Referensi\s*\n/i);
  const mainBody = (refSplit[0] ?? withoutSeo).trim();
  const refBlock = refSplit[1] ?? '';

  const references: ArticleReference[] = refBlock
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^\d+\.\s+/.test(l))
    .map((l, idx) => parseLegacyReferenceLine(l, idx + 1));

  const html = mainBody ? markdownBodyToHtml(mainBody) : '<p></p>';

  return {
    version: 2,
    tiptapJson: { type: 'doc', content: [] },
    html,
    references,
    citationStyle: 'apa7',
    seo,
  };
}

/**
 * Converts TipTap HTML + structured References into clean readable Markdown/text
 * for mobile `content_markdown` compatibility.
 */
export function htmlToReadableMarkdown(html: string): string {
  let text = html;
  text = text.replace(/<h1[^>]*>(.*?)<\/h1>/gi, '# $1\n\n');
  text = text.replace(/<h2[^>]*>(.*?)<\/h2>/gi, '## $1\n\n');
  text = text.replace(/<h3[^>]*>(.*?)<\/h3>/gi, '### $1\n\n');
  text = text.replace(/<blockquote[^>]*>(.*?)<\/blockquote>/gis, (_, inner) => {
    const cleanInner = String(inner).replace(/<\/?p[^>]*>/gi, '').trim();
    return `> ${cleanInner}\n\n`;
  });
  text = text.replace(/<li[^>]*>(.*?)<\/li>/gis, '- $1\n');
  text = text.replace(/<\/(ul|ol)>/gi, '\n');
  text = text.replace(/<hr\s*\/?>/gi, '\n---\n\n');
  text = text.replace(/<strong[^>]*>(.*?)<\/strong>/gi, '**$1**');
  text = text.replace(/<b[^>]*>(.*?)<\/b>/gi, '**$1**');
  text = text.replace(/<em[^>]*>(.*?)<\/em>/gi, '*$1*');
  text = text.replace(/<i[^>]*>(.*?)<\/i>/gi, '*$1*');
  text = text.replace(/<code[^>]*>(.*?)<\/code>/gi, '`$1`');
  text = text.replace(/<a[^>]*data-citation-index="(\d+)"[^>]*>\[(\d+)\]<\/a>/gi, '[$1]');
  text = text.replace(/<a[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, '[$2]($1)');
  text = text.replace(/<img[^>]*alt="([^"]*)"[^>]*src="([^"]+)"[^>]*>/gi, '![$1]($2)\n\n');
  text = text.replace(/<p[^>]*>(.*?)<\/p>/gis, '$1\n\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<[^>]+>/g, '');
  text = text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text;
}

export function buildContentMarkdownForSave(
  html: string,
  references: ArticleReference[],
  citationStyle: CitationStyle,
): string {
  const bodyMd = htmlToReadableMarkdown(html);
  if (references.length === 0) return bodyMd;
  const refLines = references.map((ref, idx) =>
    `${idx + 1}. ${formatReferencePlainText(ref, idx + 1, citationStyle).replace(/^\[\d+\]\s*|^\d+\.\s*/, '')}`,
  );
  return `${bodyMd}\n\n## Referensi\n\n${refLines.join('\n')}`;
}
