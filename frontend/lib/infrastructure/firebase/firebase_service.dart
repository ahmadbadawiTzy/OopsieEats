import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:firebase_core/firebase_core.dart';
import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';

/// Infrastructure wrapper isolating lazy Firebase SDK access and authenticated
/// UID/ID-token resolution across remote DataSources.
class FirebaseService {
  final fb.FirebaseAuth? _customAuth;
  final FirebaseFirestore? _customFirestore;

  const FirebaseService({
    fb.FirebaseAuth? auth,
    FirebaseFirestore? firestore,
  }) : _customAuth = auth,
       _customFirestore = firestore;

  bool get isReady =>
      _customAuth != null || _customFirestore != null || Firebase.apps.isNotEmpty;

  fb.FirebaseAuth? get authOrNull {
    if (_customAuth != null) return _customAuth;
    if (Firebase.apps.isNotEmpty) return fb.FirebaseAuth.instance;
    return null;
  }

  FirebaseFirestore? get firestoreOrNull {
    if (_customFirestore != null) return _customFirestore;
    if (Firebase.apps.isNotEmpty) return FirebaseFirestore.instance;
    return null;
  }

  fb.FirebaseAuth get requireAuth {
    final instance = authOrNull;
    if (instance != null) return instance;
    throw NetworkException(
      code: 'SERVICE_UNAVAILABLE',
      message: 'Layanan autentikasi sedang tidak tersedia. Silakan coba lagi.',
    );
  }

  FirebaseFirestore get requireFirestore {
    final instance = firestoreOrNull;
    if (instance != null) return instance;
    throw NetworkException(
      code: 'SERVICE_UNAVAILABLE',
      message: 'Layanan database sedang tidak tersedia. Silakan coba lagi.',
    );
  }

  String? get currentUid => authOrNull?.currentUser?.uid;

  Future<String?> getIdToken({bool forceRefresh = false}) async {
    final user = authOrNull?.currentUser;
    if (user == null) return null;
    return user.getIdToken(forceRefresh);
  }

  /// Resolves the active user UID from Firebase Auth with fallback to cached
  /// session storage token (eliminates duplicated `_getUid()` across 4 repos).
  Future<String> resolveUid(SessionStorage sessionStorage) async {
    final uid = currentUid;
    if (uid != null && uid.isNotEmpty) {
      return uid;
    }
    final token = await sessionStorage.getToken();
    if (token != null && token.isNotEmpty) {
      return token;
    }
    throw AuthException(
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Pengguna belum terautentikasi.',
    );
  }
}
