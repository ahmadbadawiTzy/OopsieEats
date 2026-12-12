import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';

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

/// Data-layer DTOs & JSON/Firestore mappers for CMS Articles, Categories, and Announcements.
class ArticleModel {
  final ArticleItem entity;

  const ArticleModel(this.entity);

  factory ArticleModel.fromJson(Map<String, dynamic> json) {
    final rawContent = json['content'] as String?;
    final rawMarkdown = json['content_markdown'] as String?;
    final isV2Content =
        rawContent != null && rawContent.trim().startsWith('{"version":2');
    final seoMap = json['seo'] is Map<String, dynamic>
        ? json['seo'] as Map<String, dynamic>
        : null;

    final rawTags = _parseStringList(json['tags'] ?? seoMap?['tags']);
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
      return ArticleModel(
        ArticleItem(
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
        ),
      );
    }
    return ArticleModel(item);
  }

  ArticleItem toEntity() => entity;
}

class CategoryModel {
  final CategoryItem entity;

  const CategoryModel(this.entity);

  factory CategoryModel.fromJson(Map<String, dynamic> json) {
    return CategoryModel(
      CategoryItem(
        id: _parseSafeInt(json['id']),
        name: json['name'] as String? ?? '',
        slug: json['slug'] as String? ?? '',
        description: json['description'] as String?,
      ),
    );
  }

  CategoryItem toEntity() => entity;
}

class AnnouncementModel {
  final AnnouncementItem entity;

  const AnnouncementModel(this.entity);

  factory AnnouncementModel.fromJson(Map<String, dynamic> json) {
    return AnnouncementModel(
      AnnouncementItem(
        id: _parseSafeInt(json['id']),
        title: json['title'] as String? ?? '',
        message: (json['message'] ?? json['body']) as String? ?? '',
        type: (json['type'] ?? json['severity']) as String? ?? 'info',
        isActive: json['is_active'] as bool? ?? true,
        startsAt: _parseSafeDateString(json['starts_at']),
        endsAt: _parseSafeDateString(json['ends_at']),
        createdAt: _parseSafeDateString(json['created_at']),
      ),
    );
  }

  AnnouncementItem toEntity() => entity;
}
