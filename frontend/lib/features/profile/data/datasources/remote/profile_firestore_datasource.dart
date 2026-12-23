import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';

/// Remote DataSource encapsulating all Firestore reads/writes for `users/{uid}`
/// profile, biodata, avatar, and photo references.
class ProfileFirestoreDataSource {
  final FirebaseService _firebase;

  const ProfileFirestoreDataSource(this._firebase);

  bool get isReady => _firebase.isReady;

  String requireUid() {
    final uid = _firebase.currentUid;
    if (uid == null || uid.isEmpty) {
      throw AuthException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Pengguna belum terautentikasi.',
      );
    }
    return uid;
  }

  String? get currentUserEmail => _firebase.authOrNull?.currentUser?.email;
  String? get currentUserDisplayName =>
      _firebase.authOrNull?.currentUser?.displayName;

  Future<Map<String, dynamic>?> fetchUserDocument(String uid) async {
    final doc = await _firebase.requireFirestore
        .collection('users')
        .doc(uid)
        .get();
    if (!doc.exists || doc.data() == null) return null;
    return Map<String, dynamic>.from(doc.data()!);
  }

  Future<void> mergeUserDocument(String uid, Map<String, dynamic> data) async {
    await _firebase.requireFirestore
        .collection('users')
        .doc(uid)
        .set(data, SetOptions(merge: true));
  }

  Future<void> setPhotoReference({
    required String uid,
    required String photoPath,
    required String signedUrl,
  }) async {
    await _firebase.requireFirestore.collection('users').doc(uid).set({
      'photo_path': photoPath,
      'photo_url': signedUrl,
      'avatar_preset': FieldValue.delete(),
      'updated_at': DateTime.now().toIso8601String(),
    }, SetOptions(merge: true));
  }

  Future<void> clearPhotoReference(String uid) async {
    await _firebase.requireFirestore.collection('users').doc(uid).set({
      'photo_path': FieldValue.delete(),
      'photo_url': FieldValue.delete(),
      'avatar_preset': FieldValue.delete(),
      'updated_at': DateTime.now().toIso8601String(),
    }, SetOptions(merge: true));
  }

  Future<void> clearBiodata(String uid, {String? nextStatus}) async {
    await _firebase.requireFirestore.collection('users').doc(uid).update({
      'profile': FieldValue.delete(),
      'daily_target': FieldValue.delete(),
      if (nextStatus != null) 'status': nextStatus,
      'is_profile_complete': false,
      'updated_at': DateTime.now().toIso8601String(),
    });
  }

  Future<void> updateAuthPhotoUrl(String? url) async {
    try {
      await _firebase.authOrNull?.currentUser?.updatePhotoURL(url);
    } catch (_) {
      // Best-effort sync with Firebase Auth profile
    }
  }
}
