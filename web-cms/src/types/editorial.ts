export type CitationStyle = 'apa7' | 'vancouver' | 'numbered';

export type ReferenceSourceType =
  | 'journal'
  | 'government'
  | 'organization'
  | 'book'
  | 'web';

export interface ArticleReference {
  id: string;
  title: string;
  author: string;
  publicationDate: string;
  publisher: string;
  sourceType: ReferenceSourceType;
  doi?: string;
  url?: string;
  accessDate?: string;
  description?: string;
}

export interface ArticleSeoMetadata {
  seoTitle: string;
  metaDescription: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  imageAltText: string;
  tags: string[];
  internalLinkingSuggestions: string[];
}

export interface EditorialDocumentPayload {
  version: 2;
  tiptapJson: Record<string, unknown>;
  html: string;
  references: ArticleReference[];
  citationStyle: CitationStyle;
  seo: ArticleSeoMetadata;
  scheduledAt?: string;
}

export const DEFAULT_ARTICLE_SEO: ArticleSeoMetadata = {
  seoTitle: '',
  metaDescription: '',
  primaryKeyword: '',
  secondaryKeywords: [],
  imageAltText: '',
  tags: [],
  internalLinkingSuggestions: [],
};
