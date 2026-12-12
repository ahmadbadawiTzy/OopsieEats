import 'package:oopsieeats/features/articles/domain/services/editorial_content_parser.dart';

/// Pure-Dart Domain Entities for Educational Articles, Categories, and Announcements.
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

  const ArticleItem({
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
}

class CategoryItem {
  final int id;
  final String name;
  final String slug;
  final String? description;

  const CategoryItem({
    required this.id,
    required this.name,
    required this.slug,
    this.description,
  });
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

  const AnnouncementItem({
    required this.id,
    required this.title,
    required this.message,
    this.type = 'info',
    this.isActive = true,
    this.startsAt,
    this.endsAt,
    this.createdAt,
  });
}

/// Paginated article list domain result.
class ArticlePage {
  final List<ArticleItem> items;
  final int total;
  final int page;
  final int limit;

  const ArticlePage({
    required this.items,
    required this.total,
    required this.page,
    required this.limit,
  });

  Map<String, dynamic> toLegacyMap() => {
    'items': items,
    'total': total,
    'page': page,
    'limit': limit,
  };
}
