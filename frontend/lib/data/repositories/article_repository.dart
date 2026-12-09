import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:oopsieeats/core/error_handler.dart';
import 'package:oopsieeats/data/api_client.dart';
import 'package:oopsieeats/data/models/article.dart';

class ArticleRepository {
  final FirebaseFirestore? _customFirestore;

  ArticleRepository({ApiClient? client, FirebaseFirestore? firestore})
    : _customFirestore = firestore;

  FirebaseFirestore? get _firestore {
    if (_customFirestore != null) return _customFirestore;
    if (Firebase.apps.isNotEmpty) return FirebaseFirestore.instance;
    return null;
  }

  List<Map<String, dynamic>>? _cachedArticles;
  DateTime? _articlesCacheTime;

  Future<Map<String, dynamic>> getArticles({
    int? categoryId,
    String? search,
    int page = 1,
    int limit = 10,
    bool forceRefresh = false,
  }) async {
    final db = _firestore;
    if (db == null) {
      return {
        'items': <ArticleItem>[],
        'total': 0,
        'page': page,
        'limit': limit,
      };
    }

    try {
      List<Map<String, dynamic>> allArticles;
      if (!forceRefresh &&
          _cachedArticles != null &&
          _articlesCacheTime != null &&
          DateTime.now().difference(_articlesCacheTime!) < _cmsCacheTtl) {
        allArticles = _cachedArticles!;
      } else {
        final snapshot = await db
            .collection('cms_articles')
            .where('status', isEqualTo: 'published')
            .get(forceRefresh ? const GetOptions(source: Source.server) : null);
        allArticles = snapshot.docs.map((doc) {
          final data = Map<String, dynamic>.from(doc.data());
          if (!data.containsKey('id')) {
            data['id'] = int.tryParse(doc.id) ?? doc.id.hashCode.abs();
          }
          return data;
        }).toList();
        _cachedArticles = allArticles;
        _articlesCacheTime = DateTime.now();
      }

      var filtered = allArticles
          .where((a) => (a['status'] as String? ?? '').toLowerCase() == 'published')
          .toList();

      if (categoryId != null) {
        filtered = filtered.where((a) {
          final rawCat = a['category_id'];
          final parsedCat = rawCat is int
              ? rawCat
              : (rawCat is num
                    ? rawCat.toInt()
                    : int.tryParse(rawCat?.toString() ?? ''));
          return parsedCat == categoryId;
        }).toList();
      }

      filtered.sort((a, b) {
        final da = a['published_at'] ?? a['created_at'] ?? '';
        final dbVal = b['published_at'] ?? b['created_at'] ?? '';
        return dbVal.toString().compareTo(da.toString());
      });

      var mappedItems = filtered.map((j) => ArticleItem.fromJson(j)).toList();

      if (search != null && search.trim().isNotEmpty) {
        final cleanSearch = search.trim().toLowerCase();
        mappedItems = mappedItems.where((art) {
          final title = art.title.toLowerCase();
          final excerpt = (art.excerpt ?? '').toLowerCase();
          final category = (art.categoryName ?? '').toLowerCase();
          final tagsMatch = art.tags.any(
            (t) => t.toLowerCase().contains(cleanSearch),
          );
          return title.contains(cleanSearch) ||
              excerpt.contains(cleanSearch) ||
              category.contains(cleanSearch) ||
              tagsMatch;
        }).toList();
      }

      final total = mappedItems.length;
      final start = (page - 1) * limit;
      final items = start >= total
          ? <ArticleItem>[]
          : mappedItems.skip(start).take(limit).toList();

      return {'items': items, 'total': total, 'page': page, 'limit': limit};
    } catch (_) {
      if (forceRefresh) rethrow;
      return {
        'items': <ArticleItem>[],
        'total': 0,
        'page': page,
        'limit': limit,
      };
    }
  }

  /// Returns up to [limit] published related articles for [current], prioritizing
  /// CMS `internalLinkingSuggestions` slugs first, then same-category articles,
  /// and finally latest published articles.
  Future<List<ArticleItem>> getRelatedArticles(
    ArticleItem current, {
    int limit = 3,
  }) async {
    try {
      final result = await getArticles(limit: 50);
      final all = (result['items'] as List<ArticleItem>)
          .where((a) => a.isPublished && a.id != current.id && a.slug != current.slug)
          .toList();
      if (all.isEmpty) return const [];

      final picked = <ArticleItem>[];
      final seenIds = <int>{};

      // 1. Prioritize CMS internalLinkingSuggestions slugs
      if (current.relatedSlugs.isNotEmpty) {
        final slugSet = current.relatedSlugs
            .map((s) => s.trim().toLowerCase())
            .toSet();
        for (final art in all) {
          if (picked.length >= limit) break;
          if (slugSet.contains(art.slug.trim().toLowerCase()) &&
              seenIds.add(art.id)) {
            picked.add(art);
          }
        }
      }

      // 2. Fill with same-category published articles
      if (picked.length < limit && current.categoryId != null) {
        for (final art in all) {
          if (picked.length >= limit) break;
          if (art.categoryId == current.categoryId && seenIds.add(art.id)) {
            picked.add(art);
          }
        }
      }

      // 3. Fill remaining slots with latest published articles
      if (picked.length < limit) {
        for (final art in all) {
          if (picked.length >= limit) break;
          if (seenIds.add(art.id)) {
            picked.add(art);
          }
        }
      }

      return picked;
    } catch (_) {
      return const [];
    }
  }

  Future<ArticleItem> getArticleDetail(String slug) async {
    final db = _firestore;
    if (db == null) {
      throw ApiException(
        statusCode: 404,
        code: 'ARTICLE_NOT_FOUND',
        message: 'Artikel tidak ditemukan.',
      );
    }

    final query = await db
        .collection('cms_articles')
        .where('slug', isEqualTo: slug)
        .where('status', isEqualTo: 'published')
        .limit(1)
        .get();

    if (query.docs.isNotEmpty) {
      final data = Map<String, dynamic>.from(query.docs.first.data());
      if (!data.containsKey('id')) {
        data['id'] =
            int.tryParse(query.docs.first.id) ??
            query.docs.first.id.hashCode.abs();
      }
      return ArticleItem.fromJson(data);
    }

    // Try by document ID (only return published articles)
    final doc = await db.collection('cms_articles').doc(slug).get();
    if (doc.exists &&
        doc.data() != null &&
        doc.data()!['status'] == 'published') {
      final data = Map<String, dynamic>.from(doc.data()!);
      if (!data.containsKey('id')) {
        data['id'] = int.tryParse(doc.id) ?? doc.id.hashCode.abs();
      }
      return ArticleItem.fromJson(data);
    }

    throw ApiException(
      statusCode: 404,
      code: 'ARTICLE_NOT_FOUND',
      message: 'Artikel tidak ditemukan.',
    );
  }

  List<CategoryItem>? _cachedCategories;
  DateTime? _categoriesCacheTime;

  List<AnnouncementItem>? _cachedAnnouncements;
  DateTime? _announcementsCacheTime;
  static const Duration _cmsCacheTtl = Duration(minutes: 5);

  void invalidateCache() {
    _cachedArticles = null;
    _articlesCacheTime = null;
    _cachedCategories = null;
    _categoriesCacheTime = null;
    _cachedAnnouncements = null;
    _announcementsCacheTime = null;
  }

  Future<List<CategoryItem>> getCategories({bool forceRefresh = false}) async {
    if (!forceRefresh &&
        _cachedCategories != null &&
        _categoriesCacheTime != null &&
        DateTime.now().difference(_categoriesCacheTime!) < _cmsCacheTtl) {
      return _cachedCategories!;
    }

    final db = _firestore;
    if (db == null) return _cachedCategories ?? [];

    try {
      final snapshot = await db.collection('cms_categories').get();
      _cachedCategories = snapshot.docs.map((doc) {
        final data = Map<String, dynamic>.from(doc.data());
        if (!data.containsKey('id')) {
          data['id'] = int.tryParse(doc.id) ?? doc.id.hashCode.abs();
        }
        return CategoryItem.fromJson(data);
      }).toList();
      _categoriesCacheTime = DateTime.now();
      return _cachedCategories!;
    } catch (_) {
      return _cachedCategories ?? [];
    }
  }

  Future<List<AnnouncementItem>> getActiveAnnouncements({
    bool forceRefresh = false,
  }) async {
    if (!forceRefresh &&
        _cachedAnnouncements != null &&
        _announcementsCacheTime != null &&
        DateTime.now().difference(_announcementsCacheTime!) < _cmsCacheTtl) {
      return _cachedAnnouncements!;
    }

    final db = _firestore;
    if (db == null) return _cachedAnnouncements ?? [];

    try {
      final snapshot = await db
          .collection('cms_announcements')
          .where('is_active', isEqualTo: true)
          .get();

      _cachedAnnouncements = snapshot.docs.map((doc) {
        final data = Map<String, dynamic>.from(doc.data());
        if (!data.containsKey('id')) {
          data['id'] = int.tryParse(doc.id) ?? doc.id.hashCode.abs();
        }
        return AnnouncementItem.fromJson(data);
      }).toList();
      _announcementsCacheTime = DateTime.now();
      return _cachedAnnouncements!;
    } catch (_) {
      return _cachedAnnouncements ?? [];
    }
  }
}
