import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';

/// Remote DataSource encapsulating all Firestore queries & caching for CMS Articles,
/// Categories, and Announcements.
class ArticleFirestoreDataSource {
  final FirebaseService _firebase;

  List<Map<String, dynamic>>? _cachedArticles;
  DateTime? _articlesCacheTime;
  List<Map<String, dynamic>>? _cachedCategories;
  DateTime? _categoriesCacheTime;
  List<Map<String, dynamic>>? _cachedAnnouncements;
  DateTime? _announcementsCacheTime;

  static const Duration _cacheTtl = Duration(minutes: 5);

  ArticleFirestoreDataSource(this._firebase);

  void invalidateCache() {
    _cachedArticles = null;
    _articlesCacheTime = null;
    _cachedCategories = null;
    _categoriesCacheTime = null;
    _cachedAnnouncements = null;
    _announcementsCacheTime = null;
  }

  Future<List<Map<String, dynamic>>> fetchPublishedArticles({
    bool forceRefresh = false,
  }) async {
    final db = _firebase.firestoreOrNull;
    if (db == null) return const [];

    if (!forceRefresh &&
        _cachedArticles != null &&
        _articlesCacheTime != null &&
        DateTime.now().difference(_articlesCacheTime!) < _cacheTtl) {
      return _cachedArticles!;
    }

    final snapshot = await db
        .collection('cms_articles')
        .where('status', isEqualTo: 'published')
        .get(forceRefresh ? const GetOptions(source: Source.server) : null);

    final list = snapshot.docs.map((doc) {
      final data = Map<String, dynamic>.from(doc.data());
      if (!data.containsKey('id')) {
        data['id'] = int.tryParse(doc.id) ?? doc.id.hashCode.abs();
      }
      return data;
    }).toList();

    _cachedArticles = list;
    _articlesCacheTime = DateTime.now();
    return list;
  }

  Future<Map<String, dynamic>?> fetchArticleBySlug(String slug) async {
    final db = _firebase.firestoreOrNull;
    if (db == null) return null;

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
      return data;
    }

    try {
      final doc = await db.collection('cms_articles').doc(slug).get();
      if (doc.exists &&
          doc.data() != null &&
          doc.data()!['status'] == 'published') {
        final data = Map<String, dynamic>.from(doc.data()!);
        if (!data.containsKey('id')) {
          data['id'] = int.tryParse(doc.id) ?? doc.id.hashCode.abs();
        }
        return data;
      }
    } on FirebaseException catch (e) {
      if (e.code == 'permission-denied' || e.code == 'not-found') {
        return null;
      }
      rethrow;
    }

    return null;
  }

  Future<List<Map<String, dynamic>>> fetchCategories({
    bool forceRefresh = false,
  }) async {
    if (!forceRefresh &&
        _cachedCategories != null &&
        _categoriesCacheTime != null &&
        DateTime.now().difference(_categoriesCacheTime!) < _cacheTtl) {
      return _cachedCategories!;
    }

    final db = _firebase.firestoreOrNull;
    if (db == null) return _cachedCategories ?? const [];

    final snapshot = await db.collection('cms_categories').get();
    final list = snapshot.docs.map((doc) {
      final data = Map<String, dynamic>.from(doc.data());
      if (!data.containsKey('id')) {
        data['id'] = int.tryParse(doc.id) ?? doc.id.hashCode.abs();
      }
      return data;
    }).toList();

    _cachedCategories = list;
    _categoriesCacheTime = DateTime.now();
    return list;
  }

  Future<List<Map<String, dynamic>>> fetchActiveAnnouncements({
    bool forceRefresh = false,
  }) async {
    if (!forceRefresh &&
        _cachedAnnouncements != null &&
        _announcementsCacheTime != null &&
        DateTime.now().difference(_announcementsCacheTime!) < _cacheTtl) {
      return _cachedAnnouncements!;
    }

    final db = _firebase.firestoreOrNull;
    if (db == null) return _cachedAnnouncements ?? const [];

    final snapshot = await db
        .collection('cms_announcements')
        .where('is_active', isEqualTo: true)
        .get();

    final list = snapshot.docs.map((doc) {
      final data = Map<String, dynamic>.from(doc.data());
      if (!data.containsKey('id')) {
        data['id'] = int.tryParse(doc.id) ?? doc.id.hashCode.abs();
      }
      return data;
    }).toList();

    _cachedAnnouncements = list;
    _announcementsCacheTime = DateTime.now();
    return list;
  }
}
