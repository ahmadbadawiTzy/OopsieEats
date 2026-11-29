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

class ArticleItem {
  final int id;
  final String title;
  final String slug;
  final String? excerpt;
  final String? coverImageUrl;
  final int? categoryId;
  final String? categoryName;
  final String? authorName;
  final String status;
  final String? contentMarkdown;
  final String? publishedAt;
  final String? createdAt;

  ArticleItem({
    required this.id,
    required this.title,
    required this.slug,
    this.excerpt,
    this.coverImageUrl,
    this.categoryId,
    this.categoryName,
    this.authorName,
    this.status = 'published',
    this.contentMarkdown,
    this.publishedAt,
    this.createdAt,
  });

  factory ArticleItem.fromJson(Map<String, dynamic> json) {
    return ArticleItem(
      id: _parseSafeInt(json['id']),
      title: json['title'] as String? ?? '',
      slug: json['slug'] as String? ?? '',
      excerpt: (json['excerpt'] ?? json['summary']) as String?,
      coverImageUrl: json['cover_image_url'] as String?,
      categoryId: _parseSafeNullableInt(json['category_id']),
      categoryName: json['category_name'] as String?,
      authorName: json['author_name'] as String?,
      status: json['status'] as String? ?? 'published',
      contentMarkdown: (json['content_markdown'] ?? json['content']) as String?,
      publishedAt: _parseSafeDateString(json['published_at']),
      createdAt: _parseSafeDateString(json['created_at']),
    );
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
