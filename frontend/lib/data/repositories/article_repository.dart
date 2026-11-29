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
            .get();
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
          .where((a) => a['status'] == 'published')
          .toList();

      if (categoryId != null) {
        filtered = filtered
            .where((a) => a['category_id'] == categoryId)
            .toList();
      }

      if (search != null && search.trim().isNotEmpty) {
        final cleanSearch = search.trim().toLowerCase();
        filtered = filtered.where((a) {
          final title = (a['title'] as String? ?? '').toLowerCase();
          final excerpt = (a['excerpt'] as String? ?? '').toLowerCase();
          return title.contains(cleanSearch) || excerpt.contains(cleanSearch);
        }).toList();
      }

      filtered.sort((a, b) {
        final da = a['published_at'] ?? a['created_at'] ?? '';
        final dbVal = b['published_at'] ?? b['created_at'] ?? '';
        return dbVal.toString().compareTo(da.toString());
      });

      final total = filtered.length;
      final start = (page - 1) * limit;
      final paginated = start >= total
          ? <Map<String, dynamic>>[]
          : filtered.skip(start).take(limit).toList();

      final items = paginated.map((j) => ArticleItem.fromJson(j)).toList();

      return {'items': items, 'total': total, 'page': page, 'limit': limit};
    } catch (_) {
      return {
        'items': <ArticleItem>[],
        'total': 0,
        'page': page,
        'limit': limit,
      };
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
