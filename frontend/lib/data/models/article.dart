import 'package:oopsieeats/features/article/utils/editorial_content_parser.dart';

int _parseSafeInt(dynamic raw, {int fallback = 0}) {
  if (raw is int) return raw;
  if (raw is num) return raw.toInt();
  if (raw is String) return int.tryParse(raw) ?? raw.hashCode.abs();
  return fallback;
}

int? _parseSafeNullableInt(dynamic raw) {
  if (raw == null) return null;
  if (raw is int) return raw;
  if (raw is num) return raw.toInt();
  if (raw is String) return int.tryParse(raw);
  return null;
}

String? _parseSafeDateString(dynamic raw) {
  if (raw == null) return null;
  if (raw is String) return raw;
  try {
    final dt = (raw as dynamic).toDate();
    if (dt is DateTime) return dt.toIso8601String();
  } catch (_) {}
  return raw.toString();
}

List<String> _parseStringList(dynamic raw) {
  if (raw is List) {
    return raw
        .map((e) => e.toString().trim())
        .where((e) => e.isNotEmpty)
        .toList();
  }
  if (raw is String && raw.trim().isNotEmpty) {
    return raw
        .split(',')
        .map((e) => e.trim())
        .where((e) => e.isNotEmpty)
        .toList();
  }
  return const [];
}

class ArticleItem {
  final int id;
  final String title;
  final String slug;
  final String? excerpt;
  final String? coverImageUrl;
  final String? coverImageAlt;
  final int? categoryId;
  final String? categoryName;
  final String? authorName;
  final String status;
  final String? contentMarkdown;
  final String? structuredContent;
  final int? readingTimeMinutes;
  final List<String> tags;
  final List<String> relatedSlugs;
  final String? publishedAt;
  final String? updatedAt;
  final String? createdAt;

  ArticleItem({
    required this.id,
    required this.title,
    required this.slug,
    this.excerpt,
    this.coverImageUrl,
    this.coverImageAlt,
    this.categoryId,
    this.categoryName,
    this.authorName,
    this.status = 'published',
    this.contentMarkdown,
    this.structuredContent,
    this.readingTimeMinutes,
    this.tags = const [],
    this.relatedSlugs = const [],
    this.publishedAt,
    this.updatedAt,
    this.createdAt,
  });

  bool get isPublished => status.toLowerCase() == 'published';

  /// Parses structured Editorial Studio 2.0 JSON or legacy Markdown into
  /// clean renderable blocks, references, tags, cover caption, and reading time.
  ParsedEditorialArticle parseEditorial() {
    return EditorialContentParser.parse(
      structuredContent: structuredContent,
      contentMarkdown: contentMarkdown,
      explicitReadingTimeMinutes: readingTimeMinutes,
      existingTags: tags,
      existingCoverAlt: coverImageAlt,
      existingRelatedSlugs: relatedSlugs,
    );
  }

  /// Reasonable estimated reading time in minutes (returns null only if body is empty
  /// and no explicit value exists).
  int? get estimatedReadingMinutes {
    if (readingTimeMinutes != null && readingTimeMinutes! > 0) {
      return readingTimeMinutes;
    }
    final hasBody =
        (structuredContent != null && structuredContent!.trim().isNotEmpty) ||
        (contentMarkdown != null && contentMarkdown!.trim().isNotEmpty);
    if (!hasBody) return null;
    return parseEditorial().estimatedReadingMinutes;
  }

  factory ArticleItem.fromJson(Map<String, dynamic> json) {
    final rawContent = json['content'] as String?;
    final rawMarkdown = json['content_markdown'] as String?;
    final isV2Content =
        rawContent != null && rawContent.trim().startsWith('{"version":2');
    final seoMap = json['seo'] is Map<String, dynamic>
        ? json['seo'] as Map<String, dynamic>
        : null;

    final rawTags = _parseStringList(
      json['tags'] ?? seoMap?['tags'],
    );
    final rawRelated = _parseStringList(
      json['related_slugs'] ??
          seoMap?['internal_linking_suggestions'] ??
          seoMap?['internalLinkingSuggestions'],
    );
    final rawCoverAlt =
        (json['cover_image_alt'] ??
                seoMap?['image_alt_text'] ??
                seoMap?['imageAltText'])
            as String?;

    final item = ArticleItem(
      id: _parseSafeInt(json['id']),
      title: json['title'] as String? ?? '',
      slug: json['slug'] as String? ?? '',
      excerpt: (json['excerpt'] ?? json['summary']) as String?,
      coverImageUrl: json['cover_image_url'] as String?,
      coverImageAlt: rawCoverAlt?.trim().isEmpty == true
          ? null
          : rawCoverAlt?.trim(),
      categoryId: _parseSafeNullableInt(json['category_id']),
      categoryName: json['category_name'] as String?,
      authorName: json['author_name'] as String?,
      status: json['status'] as String? ?? 'published',
      contentMarkdown: rawMarkdown ?? (isV2Content ? null : rawContent),
      structuredContent: isV2Content ? rawContent : null,
      readingTimeMinutes: _parseSafeNullableInt(json['reading_time_minutes']),
      tags: rawTags,
      relatedSlugs: rawRelated,
      publishedAt: _parseSafeDateString(json['published_at']),
      updatedAt: _parseSafeDateString(json['updated_at']),
      createdAt: _parseSafeDateString(json['created_at']),
    );

    if (item.tags.isEmpty ||
        item.coverImageAlt == null ||
        item.relatedSlugs.isEmpty) {
      final parsed = item.parseEditorial();
      return ArticleItem(
        id: item.id,
        title: item.title,
        slug: item.slug,
        excerpt: item.excerpt,
        coverImageUrl: item.coverImageUrl,
        coverImageAlt: item.coverImageAlt ?? parsed.coverImageAlt,
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        authorName: item.authorName,
        status: item.status,
        contentMarkdown: item.contentMarkdown,
        structuredContent: item.structuredContent,
        readingTimeMinutes: item.readingTimeMinutes,
        tags: item.tags.isNotEmpty ? item.tags : parsed.tags,
        relatedSlugs: item.relatedSlugs.isNotEmpty
            ? item.relatedSlugs
            : parsed.relatedSlugs,
        publishedAt: item.publishedAt,
        updatedAt: item.updatedAt,
        createdAt: item.createdAt,
      );
    }
    return item;
  }
}

class CategoryItem {
  final int id;
  final String name;
  final String slug;
  final String? description;

  CategoryItem({
    required this.id,
    required this.name,
    required this.slug,
    this.description,
  });

  factory CategoryItem.fromJson(Map<String, dynamic> json) {
    return CategoryItem(
      id: _parseSafeInt(json['id']),
      name: json['name'] as String? ?? '',
      slug: json['slug'] as String? ?? '',
      description: json['description'] as String?,
    );
  }
}

class AnnouncementItem {
  final int id;
  final String title;
  final String message;
  final String type;
  final bool isActive;
  final String? startsAt;
  final String? endsAt;
  final String? createdAt;

  AnnouncementItem({
    required this.id,
    required this.title,
    required this.message,
    this.type = 'info',
    this.isActive = true,
    this.startsAt,
    this.endsAt,
    this.createdAt,
  });

  factory AnnouncementItem.fromJson(Map<String, dynamic> json) {
    return AnnouncementItem(
      id: _parseSafeInt(json['id']),
      title: json['title'] as String? ?? '',
      message: (json['message'] ?? json['body']) as String? ?? '',
      type: (json['type'] ?? json['severity']) as String? ?? 'info',
      isActive: json['is_active'] as bool? ?? true,
      startsAt: _parseSafeDateString(json['starts_at']),
      endsAt: _parseSafeDateString(json['ends_at']),
      createdAt: _parseSafeDateString(json['created_at']),
    );
  }
}
