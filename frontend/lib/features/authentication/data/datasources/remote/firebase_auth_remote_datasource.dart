import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/biodata/data/models/user_profile_model.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/biodata/domain/value_objects/biodata_validator.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';

/// Remote DataSource encapsulating Firebase Authentication, Google Sign-In,
/// and Firestore user-record synchronization.
class FirebaseAuthRemoteDataSource {
  final FirebaseService _firebase;
  final GoogleSignIn _googleSignIn;
  bool _isGoogleSignInInitialized = false;

  FirebaseAuthRemoteDataSource({
    required FirebaseService firebase,
    GoogleSignIn? googleSignIn,
  }) : _firebase = firebase,
       _googleSignIn = googleSignIn ?? GoogleSignIn.instance;

  bool get isFirebaseReady => _firebase.isReady;
  fb.FirebaseAuth get auth => _firebase.requireAuth;
  GoogleSignIn get googleSignIn => _googleSignIn;

  UserProfile? _extractProfile(Map<String, dynamic>? data) {
    if (data == null || data['profile'] == null) return null;
    try {
      return UserProfileModel.fromJson(
        Map<String, dynamic>.from(data['profile'] as Map),
      ).toEntity();
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[FirebaseAuthRemoteDataSource] Gagal parse profile: $e');
      }
      return null;
    }
  }

  bool _extractProfileComplete(
    Map<String, dynamic>? data,
    UserProfile? profile,
  ) {
    if (data != null && data['is_profile_complete'] is bool) {
      return data['is_profile_complete'] as bool;
    }
    return BiodataValidator.isComplete(profile);
  }

  Future<void> ensureGoogleSignInInitialized() async {
    if (_isGoogleSignInInitialized) return;
    try {
      const serverClientId = String.fromEnvironment(
        'GOOGLE_SERVER_CLIENT_ID',
        defaultValue:
            '350308179098-rj47kjc7qkab0loht39si2ek37qj7gku.apps.googleusercontent.com',
      );
      await _googleSignIn.initialize(
        serverClientId: serverClientId.isNotEmpty ? serverClientId : null,
      );
      _isGoogleSignInInitialized = true;
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[FirebaseAuthRemoteDataSource] GoogleSignIn.initialize notice: $e',
        );
      }
    }
  }

  Future<({User user, String uid})> register({
    required String email,
    required String password,
    required String fullName,
  }) async {
    try {
      final fbAuth = _firebase.requireAuth;
      final db = _firebase.requireFirestore;

      final cred = await fbAuth.createUserWithEmailAndPassword(
        email: email.trim(),
        password: password,
      );

      final uid = cred.user?.uid ?? '';
      try {
        if (uid.isEmpty) {
          throw ApiException(
            statusCode: 500,
            code: 'REGISTER_FAILED',
            message: 'Gagal membuat profil pengguna. Silakan coba lagi.',
          );
        }
        await cred.user?.updateDisplayName(fullName);

        final userDoc = {
          'id': uid.hashCode.abs(),
          'uid': uid,
          'email': email.trim(),
          'full_name': fullName,
          'role': 'user',
          'status': AccountStatus.pendingProfile.value,
          'is_active': true,
          'is_profile_complete': false,
          'created_at': DateTime.now().toIso8601String(),
          'updated_at': DateTime.now().toIso8601String(),
        };

        await db.collection('users').doc(uid).set(userDoc);
      } catch (_) {
        await _rollbackCreatedAuthUser(fbAuth, cred.user);
        rethrow;
      }

      return (
        uid: uid,
        user: User(
          id: uid.hashCode.abs(),
          email: email.trim(),
          fullName: fullName,
          role: 'user',
          status: AccountStatus.pendingProfile.value,
          isActive: true,
          isProfileComplete: false,
        ),
      );
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'email-already-in-use') {
        throw AuthException(
          statusCode: 400,
          code: 'EMAIL_ALREADY_REGISTERED',
          message:
              'Email sudah terdaftar. Silakan gunakan email lain atau login.',
        );
      }
      if (e.code == 'weak-password') {
        throw ValidationException(
          statusCode: 422,
          code: 'VALIDATION_ERROR',
          message: 'Kata sandi minimal 8 karakter.',
        );
      }
      throw AuthException(
        statusCode: 400,
        code: 'REGISTER_FAILED',
        message: ApiException.sanitizeMessage(
          e.message,
          fallback:
              'Pendaftaran gagal. Silakan periksa data Anda dan coba lagi.',
        ),
      );
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: 'Terjadi kesalahan sistem saat mendaftar.',
      );
    }
  }

  Future<void> _rollbackCreatedAuthUser(
    fb.FirebaseAuth fbAuth,
    fb.User? createdUser,
  ) async {
    try {
      await createdUser?.delete();
    } catch (_) {
      try {
        await fbAuth.signOut();
      } catch (_) {}
    }
  }

  Future<({User user, String uid})> login({
    required String email,
    required String password,
    required Future<String?> Function() fallbackRole,
    required Future<String?> Function() fallbackName,
  }) async {
    try {
      final fbAuth = _firebase.requireAuth;
      final db = _firebase.requireFirestore;

      final cred = await fbAuth.signInWithEmailAndPassword(
        email: email.trim(),
        password: password,
      );

      final uid = cred.user?.uid ?? '';
      String role = 'user';
      String? rawStatus;
      String fullName = cred.user?.displayName ?? '';
      bool isActive = true;
      UserProfile? profile;
      bool isProfileComplete = false;

      if (uid.isNotEmpty) {
        try {
          final snapshot = await db.collection('users').doc(uid).get();
          if (snapshot.exists && snapshot.data() != null) {
            final data = snapshot.data()!;
            rawStatus = (data['status'] as String?)?.toLowerCase().trim();
            isActive =
                (data['is_active'] as bool? ?? true) &&
                rawStatus != AccountStatus.suspended.value &&
                rawStatus != AccountStatus.deleted.value;
            if (!isActive) {
              await fbAuth.signOut();
              throw AuthException(
                statusCode: 403,
                code: 'ACCOUNT_DEACTIVATED',
                message: 'Akun Anda telah dinonaktifkan oleh administrator.',
              );
            }
            role = (data['role'] as String?)?.toLowerCase().trim() ?? 'user';
            fullName = (data['full_name'] as String?)?.isNotEmpty == true
                ? data['full_name'] as String
                : fullName;
            profile = _extractProfile(data);
            isProfileComplete = _extractProfileComplete(data, profile);
          }
        } catch (e) {
          if (e is ApiException) rethrow;
          role = (await fallbackRole())?.toLowerCase().trim() ?? 'user';
          fullName = await fallbackName() ?? fullName;
        }
      }

      final resolvedName =
          fullName.isNotEmpty ? fullName : email.split('@').first;

      return (
        uid: uid,
        user: User(
          id: uid.hashCode.abs(),
          email: email.trim(),
          fullName: resolvedName,
          role: role,
          status: rawStatus,
          isActive: isActive,
          isProfileComplete: isProfileComplete,
          profile: profile,
        ),
      );
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'user-disabled') {
        throw AuthException(
          statusCode: 403,
          code: 'ACCOUNT_DEACTIVATED',
          message: 'Akun Anda telah dinonaktifkan.',
        );
      }
      throw AuthException(
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Email atau kata sandi yang Anda masukkan salah.',
      );
    } catch (e) {
      if (e is ApiException) rethrow;
      throw AuthException(
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Email atau kata sandi yang Anda masukkan salah.',
      );
    }
  }

  Future<({User user, String uid})?> loginWithGoogle() async {
    try {
      final fbAuth = _firebase.requireAuth;
      final db = _firebase.requireFirestore;

      await ensureGoogleSignInInitialized();

      final GoogleSignInAccount account;
      try {
        account = await _googleSignIn.authenticate();
      } on GoogleSignInException catch (e) {
        if (e.code == GoogleSignInExceptionCode.canceled ||
            e.code == GoogleSignInExceptionCode.interrupted) {
          return null;
        }
        if (e.code == GoogleSignInExceptionCode.clientConfigurationError) {
          throw ApiException(
            statusCode: 500,
            code: 'GOOGLE_CONFIG_ERROR',
            message:
                'Konfigurasi Google Sign-In tidak valid. Pastikan SHA-1 fingerprint terdaftar di Firebase Console.',
          );
        }
        throw AuthException(
          statusCode: 400,
          code: 'GOOGLE_SIGN_IN_FAILED',
          message: 'Gagal melakukan autentikasi Google. Silakan coba lagi.',
        );
      }

      final idToken = account.authentication.idToken;
      if (idToken == null || idToken.isEmpty) {
        throw AuthException(
          statusCode: 400,
          code: 'MISSING_ID_TOKEN',
          message: 'Gagal memperoleh token autentikasi Google.',
        );
      }

      final credential = fb.GoogleAuthProvider.credential(idToken: idToken);
      final cred = await fbAuth.signInWithCredential(credential);
      final fbUser = cred.user;
      final uid = fbUser?.uid ?? '';

      if (uid.isEmpty) {
        throw AuthException(
          statusCode: 400,
          code: 'AUTH_FAILED',
          message: 'Autentikasi gagal.',
        );
      }

      final userDocRef = db.collection('users').doc(uid);
      final snapshot = await userDocRef.get();

      String role = 'user';
      String? rawStatus;
      String fullName = fbUser?.displayName ?? '';
      bool isActive = true;
      UserProfile? profile;
      bool isProfileComplete = false;

      if (!snapshot.exists || snapshot.data() == null) {
        final email = fbUser?.email ?? '';
        if (fullName.isEmpty) {
          fullName = email.isNotEmpty ? email.split('@').first : 'User';
        }
        rawStatus = AccountStatus.pendingProfile.value;
        await userDocRef.set({
          'id': uid.hashCode.abs(),
          'uid': uid,
          'email': email.trim(),
          'full_name': fullName,
          'role': 'user',
          'status': AccountStatus.pendingProfile.value,
          'is_active': true,
          'is_profile_complete': false,
          'created_at': DateTime.now().toIso8601String(),
          'updated_at': DateTime.now().toIso8601String(),
        });
      } else {
        final data = snapshot.data()!;
        rawStatus = (data['status'] as String?)?.toLowerCase().trim();
        isActive =
            (data['is_active'] as bool? ?? true) &&
            rawStatus != AccountStatus.suspended.value &&
            rawStatus != AccountStatus.deleted.value;
        if (!isActive) {
          await fbAuth.signOut();
          try {
            await _googleSignIn.signOut();
          } catch (_) {}
          throw AuthException(
            statusCode: 403,
            code: 'ACCOUNT_DEACTIVATED',
            message: 'Akun Anda telah dinonaktifkan oleh administrator.',
          );
        }
        role = (data['role'] as String?)?.toLowerCase().trim() ?? 'user';
        final storedName = data['full_name'] as String?;
        if (storedName != null && storedName.isNotEmpty) {
          fullName = storedName;
        } else if (fullName.isEmpty) {
          fullName = (fbUser?.email ?? '').split('@').first;
        }
        profile = _extractProfile(data);
        isProfileComplete = _extractProfileComplete(data, profile);
      }

      final cleanEmail = (fbUser?.email ?? '').trim();
      final resolvedName =
          fullName.isNotEmpty ? fullName : cleanEmail.split('@').first;

      return (
        uid: uid,
        user: User(
          id: uid.hashCode.abs(),
          email: cleanEmail,
          fullName: resolvedName,
          role: role,
          status: rawStatus,
          isActive: isActive,
          isProfileComplete: isProfileComplete,
          profile: profile,
        ),
      );
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'account-exists-with-different-credential') {
        throw AuthException(
          statusCode: 409,
          code: 'ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL',
          message:
              'Email ini sudah terdaftar menggunakan kata sandi. Silakan masuk menggunakan email dan kata sandi.',
        );
      }
      if (e.code == 'user-disabled') {
        throw AuthException(
          statusCode: 403,
          code: 'ACCOUNT_DEACTIVATED',
          message: 'Akun Anda telah dinonaktifkan.',
        );
      }
      if (e.code == 'network-request-failed') {
        throw NetworkException(
          code: 'NETWORK_ERROR',
          message: 'Koneksi jaringan bermasalah. Periksa koneksi internet Anda.',
        );
      }
      throw AuthException(
        statusCode: 400,
        code: 'AUTH_FAILED',
        message: ApiException.sanitizeMessage(
          e.message,
          fallback: 'Autentikasi gagal. Silakan coba lagi.',
        ),
      );
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: 'Terjadi kesalahan sistem saat masuk dengan Google.',
      );
    }
  }

  Future<void> signOut() async {
    try {
      await _firebase.authOrNull?.signOut();
    } finally {
      try {
        await ensureGoogleSignInInitialized();
        await _googleSignIn.signOut();
      } catch (_) {}
    }
  }

  Future<void> sendPasswordResetEmail(String email) async {
    final cleanEmail = email.trim();
    if (cleanEmail.isEmpty) {
      throw ValidationException(
        statusCode: 400,
        code: 'EMPTY_EMAIL',
        message: 'Email wajib diisi.',
      );
    }
    if (!cleanEmail.contains('@') || !cleanEmail.contains('.')) {
      throw ValidationException(
        statusCode: 422,
        code: 'INVALID_EMAIL_FORMAT',
        message: 'Format email tidak valid.',
      );
    }

    try {
      await _firebase.requireAuth.sendPasswordResetEmail(email: cleanEmail);
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'user-not-found') return;
      if (e.code == 'invalid-email') {
        throw ValidationException(
          statusCode: 422,
          code: 'INVALID_EMAIL',
          message: 'Format email tidak valid.',
        );
      }
      if (e.code == 'too-many-requests') {
        throw ApiException(
          statusCode: 429,
          code: 'RATE_LIMIT_EXCEEDED',
          message:
              'Terlalu banyak permintaan. Silakan tunggu beberapa saat sebelum mencoba kembali.',
        );
      }
      if (e.code == 'network-request-failed') {
        throw NetworkException(
          code: 'NETWORK_ERROR',
          message:
              'Koneksi internet bermasalah. Periksa jaringan Anda dan coba lagi.',
        );
      }
      throw ApiException(
        statusCode: 400,
        code: 'RESET_FAILED',
        message: ApiException.sanitizeMessage(
          e.message,
          fallback: 'Gagal mengirim instruksi pemulihan kata sandi.',
        ),
      );
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message:
            'Terjadi kesalahan sistem saat memproses pemulihan kata sandi.',
      );
    }
  }

  List<String> getSignInProviders() {
    final user = _firebase.authOrNull?.currentUser;
    if (user == null) return const [];
    return user.providerData.map((info) => info.providerId).toList();
  }

  bool hasPasswordProvider() => getSignInProviders().contains('password');
  bool hasGoogleProvider() => getSignInProviders().contains('google.com');

  String getPrimaryProviderId() {
    final providers = getSignInProviders();
    if (providers.contains('google.com') && !providers.contains('password')) {
      return 'google.com';
    }
    if (providers.contains('password')) return 'password';
    return providers.isNotEmpty ? providers.first : 'password';
  }

  fb.User? get currentFirebaseUser => _firebase.authOrNull?.currentUser;

  Future<
    ({
      String? role,
      String? fullName,
      String? email,
      bool isDeactivated,
      bool? isProfileComplete,
    })
  >
  fetchServerRoleSnapshot() async {
    final user = _firebase.authOrNull?.currentUser;
    if (user == null) {
      return (
        role: null,
        fullName: null,
        email: null,
        isDeactivated: false,
        isProfileComplete: null,
      );
    }
    final db = _firebase.firestoreOrNull;
    if (db == null) {
      return (
        role: null,
        fullName: null,
        email: null,
        isDeactivated: false,
        isProfileComplete: null,
      );
    }

    final doc = await db.collection('users').doc(user.uid).get();
    if (!doc.exists || doc.data() == null) {
      return (
        role: null,
        fullName: null,
        email: null,
        isDeactivated: false,
        isProfileComplete: null,
      );
    }
    final data = doc.data()!;
    final rawStatus = (data['status'] as String?)?.toLowerCase().trim();
    final isActive =
        (data['is_active'] as bool? ?? true) &&
        rawStatus != AccountStatus.suspended.value &&
        rawStatus != AccountStatus.deleted.value;
    if (!isActive) {
      await _firebase.authOrNull?.signOut();
      return (
        role: null,
        fullName: null,
        email: null,
        isDeactivated: true,
        isProfileComplete: null,
      );
    }

    final serverRole = (data['role'] as String?)?.toLowerCase().trim();
    final name = (data['full_name'] as String?)?.isNotEmpty == true
        ? data['full_name'] as String
        : (user.displayName ?? '');
    final profile = _extractProfile(data);
    final isProfileComplete = _extractProfileComplete(data, profile);
    return (
      role: serverRole,
      fullName: name,
      email: user.email ?? '',
      isDeactivated: false,
      isProfileComplete: isProfileComplete,
    );
  }
}
