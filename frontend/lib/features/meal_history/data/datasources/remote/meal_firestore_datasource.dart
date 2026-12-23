import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';

/// Remote DataSource encapsulating all Firestore CRUD operations for `users/{uid}/meals`.
class MealFirestoreDataSource {
  final FirebaseService _firebase;
  final SessionStorage _sessionStorage;

  const MealFirestoreDataSource({
    required FirebaseService firebase,
    required SessionStorage sessionStorage,
  }) : _firebase = firebase,
       _sessionStorage = sessionStorage;

  Future<String> resolveUserId() => _firebase.resolveUid(_sessionStorage);

  Future<void> saveMeal({
    required String uid,
    required int mealId,
    required Map<String, dynamic> mealData,
  }) async {
    final db = _firebase.requireFirestore;
    await db
        .collection('users')
        .doc(uid)
        .collection('meals')
        .doc(mealId.toString())
        .set(mealData);
  }

  /// Deletes the meal document and returns its image path (if any) for storage cascade cleanup.
  Future<String?> deleteMealAndReturnImagePath({
    required String uid,
    required int mealId,
  }) async {
    final db = _firebase.requireFirestore;

    final docRef = db
        .collection('users')
        .doc(uid)
        .collection('meals')
        .doc(mealId.toString());
    final snapshot = await docRef.get();
    String? imagePath;
    if (snapshot.exists && snapshot.data() != null) {
      final data = snapshot.data()!;
      if (data['image'] != null && data['image'] is Map) {
        final imgMap = Map<String, dynamic>.from(data['image'] as Map);
        imagePath = imgMap['path'] as String?;
      }
    }

    await docRef.delete();
    return imagePath;
  }

  Future<List<Map<String, dynamic>>> fetchMeals({
    required String uid,
    String? exactDateStr,
    String? dateFromStr,
    String? dateToStr,
    int? limitCount,
  }) async {
    final db = _firebase.firestoreOrNull;
    if (db == null) return const [];

    final mealsCollection = db.collection('users').doc(uid).collection('meals');
    var query = exactDateStr != null
        ? mealsCollection
              .where('consumed_date', isEqualTo: exactDateStr)
              .orderBy('consumed_at', descending: true)
        : (dateFromStr != null || dateToStr != null)
        ? (() {
            var q = mealsCollection.orderBy('consumed_date', descending: true);
            if (dateFromStr != null) {
              q = q.where('consumed_date', isGreaterThanOrEqualTo: dateFromStr);
            }
            if (dateToStr != null) {
              q = q.where('consumed_date', isLessThanOrEqualTo: dateToStr);
            }
            return q;
          })()
        : mealsCollection.orderBy('consumed_at', descending: true);

    final effectiveLimit = limitCount ?? (exactDateStr == null ? 50 : null);
    if (effectiveLimit != null && effectiveLimit > 0) {
      query = query.limit(effectiveLimit);
    }

    final snapshot = await query.get();

    return snapshot.docs
        .map((doc) => Map<String, dynamic>.from(doc.data()))
        .toList();
  }

  Future<Map<String, dynamic>> fetchMealById({
    required String uid,
    required int mealId,
  }) async {
    final db = _firebase.firestoreOrNull;
    if (db == null) {
      throw NotFoundException(
        code: 'MEAL_NOT_FOUND',
        message: 'Data makanan tidak ditemukan.',
      );
    }

    final doc = await db
        .collection('users')
        .doc(uid)
        .collection('meals')
        .doc(mealId.toString())
        .get();

    if (doc.exists && doc.data() != null) {
      return Map<String, dynamic>.from(doc.data()!);
    }

    final query = await db
        .collection('users')
        .doc(uid)
        .collection('meals')
        .where('id', isEqualTo: mealId)
        .limit(1)
        .get();

    if (query.docs.isEmpty) {
      throw NotFoundException(
        code: 'MEAL_NOT_FOUND',
        message: 'Data makanan tidak ditemukan.',
      );
    }

    return Map<String, dynamic>.from(query.docs.first.data());
  }
}
