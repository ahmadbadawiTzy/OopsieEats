import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';

/// Remote DataSource querying the Firestore `foods` nutrition catalog with 10-min TTL caching.
class FoodFirestoreDataSource {
  final FirebaseService _firebase;

  List<Map<String, dynamic>>? _cachedAllFoods;
  DateTime? _cacheTime;
  static const Duration _cacheTtl = Duration(minutes: 10);

  FoodFirestoreDataSource(this._firebase);

  void invalidateCache() {
    _cachedAllFoods = null;
    _cacheTime = null;
  }

  Future<List<Map<String, dynamic>>?> fetchActiveFoods({
    bool forceRefresh = false,
  }) async {
    if (!forceRefresh &&
        _cachedAllFoods != null &&
        _cacheTime != null &&
        DateTime.now().difference(_cacheTime!) < _cacheTtl) {
      return _cachedAllFoods;
    }

    final db = _firebase.firestoreOrNull;
    if (db == null) return null;

    final snapshot = await db
        .collection('foods')
        .where('is_active', isEqualTo: true)
        .get();

    final list = snapshot.docs.map((doc) {
      final data = Map<String, dynamic>.from(doc.data());
      if (!data.containsKey('id')) {
        data['id'] = int.tryParse(doc.id) ?? doc.id.hashCode.abs();
      }
      return data;
    }).toList();

    _cachedAllFoods = list;
    _cacheTime = DateTime.now();
    return list;
  }
}
