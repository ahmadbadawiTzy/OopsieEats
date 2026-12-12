import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';

/// Raw remote payload returned by [DashboardRemoteDataSource].
class DashboardRawSnapshot {
  final int mealCount;
  final double consumedCalories;
  final double consumedProtein;
  final double consumedCarbs;
  final double consumedFat;
  final Map<String, dynamic>? userData;

  const DashboardRawSnapshot({
    required this.mealCount,
    required this.consumedCalories,
    required this.consumedProtein,
    required this.consumedCarbs,
    required this.consumedFat,
    this.userData,
  });
}

/// Remote DataSource encapsulating Firestore reads & 15-min target caching
/// for the Daily Dashboard.
class DashboardRemoteDataSource {
  final FirebaseService _firebase;
  final SessionStorage _sessionStorage;

  Map<String, dynamic>? _cachedUserData;
  String? _cachedUserUid;
  DateTime? _cachedUserTime;
  static const Duration _userTargetTtl = Duration(minutes: 15);

  DashboardRemoteDataSource({
    required FirebaseService firebase,
    required SessionStorage sessionStorage,
  }) : _firebase = firebase,
       _sessionStorage = sessionStorage;

  void invalidateUserCache() {
    _cachedUserData = null;
    _cachedUserUid = null;
    _cachedUserTime = null;
  }

  Future<DashboardRawSnapshot> fetchDailySnapshot(
    String dateStr, {
    bool forceRefresh = false,
  }) async {
    if (forceRefresh) {
      invalidateUserCache();
    }

    final uid = await _firebase.resolveUid(_sessionStorage);
    final db = _firebase.firestoreOrNull;

    double consumedCalories = 0.0;
    double consumedProtein = 0.0;
    double consumedCarbs = 0.0;
    double consumedFat = 0.0;
    int mealCount = 0;
    Map<String, dynamic>? userData;

    if (db != null) {
      final mealsSnapshot = await db
          .collection('users')
          .doc(uid)
          .collection('meals')
          .where('consumed_date', isEqualTo: dateStr)
          .get();

      mealCount = mealsSnapshot.docs.length;
      for (final doc in mealsSnapshot.docs) {
        final rawTotals = doc.data()['totals'];
        final totals = rawTotals is Map
            ? Map<String, dynamic>.from(rawTotals)
            : const <String, dynamic>{};
        consumedCalories +=
            (totals['calories_kcal'] as num?)?.toDouble() ?? 0.0;
        consumedProtein += (totals['protein_g'] as num?)?.toDouble() ?? 0.0;
        consumedCarbs += (totals['carbs_g'] as num?)?.toDouble() ?? 0.0;
        consumedFat += (totals['fat_g'] as num?)?.toDouble() ?? 0.0;
      }

      if (_cachedUserData != null &&
          _cachedUserUid == uid &&
          _cachedUserTime != null &&
          DateTime.now().difference(_cachedUserTime!) < _userTargetTtl) {
        userData = _cachedUserData;
      } else {
        final userDoc = await db.collection('users').doc(uid).get();
        if (userDoc.exists && userDoc.data() != null) {
          userData = userDoc.data()!;
          _cachedUserData = userData;
          _cachedUserUid = uid;
          _cachedUserTime = DateTime.now();
        }
      }
    }

    return DashboardRawSnapshot(
      mealCount: mealCount,
      consumedCalories: consumedCalories,
      consumedProtein: consumedProtein,
      consumedCarbs: consumedCarbs,
      consumedFat: consumedFat,
      userData: userData,
    );
  }
}
