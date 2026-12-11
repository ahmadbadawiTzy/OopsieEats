import 'dart:async';
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:oopsieeats/core/error_handler.dart';
import 'package:oopsieeats/core/profile_photo_logger.dart';
import 'package:oopsieeats/data/api_client.dart';
import 'package:oopsieeats/data/models/profile.dart';
import 'package:oopsieeats/data/models/user.dart';
import 'package:oopsieeats/data/services/supabase_storage_service.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show FunctionException;

class AuthRepository {
  final ApiClient _apiClient;
  final fb.FirebaseAuth? _customAuth;
  final FirebaseFirestore? _customFirestore;
  final GoogleSignIn _googleSignIn;
  final SupabaseStorageService? _storageService;
  bool _isGoogleSignInInitialized = false;

  UserProfile? _extractProfile(Map<String, dynamic>? data) {
    if (data == null || data['profile'] == null) return null;
    try {
      return UserProfile.fromJson(
        Map<String, dynamic>.from(data['profile'] as Map),
      );
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[AuthRepository] Gagal parse profile: $e');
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
    if (profile == null) return false;
    return profile.heightCm >= 50 &&
        profile.weightKg >= 20 &&
        (profile.birthDate != null || profile.age > 0) &&
        profile.sex.isNotEmpty &&
        profile.activityLevel.isNotEmpty;
  }

  AuthRepository([
    ApiClient? apiClient,
    fb.FirebaseAuth? auth,
    FirebaseFirestore? firestore,
    GoogleSignIn? googleSignIn,
    SupabaseStorageService? storageService,
  ]) : _apiClient = apiClient ?? ApiClient(),
       _customAuth = auth,
       _customFirestore = firestore,
       _googleSignIn = googleSignIn ?? GoogleSignIn.instance,
       _storageService = storageService;

  /// Explicit initialization state check for Firebase dependencies.
  bool get isFirebaseReady =>
      (_customAuth != null && _customFirestore != null) ||
      Firebase.apps.isNotEmpty;

  fb.FirebaseAuth get _auth {
    if (_customAuth != null) return _customAuth;
    if (Firebase.apps.isNotEmpty) return fb.FirebaseAuth.instance;
    throw ApiException(
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Layanan autentikasi belum siap. Silakan mulai ulang aplikasi.',
    );
  }

  FirebaseFirestore get _firestore {
    if (_customFirestore != null) return _customFirestore;
    if (Firebase.apps.isNotEmpty) return FirebaseFirestore.instance;
    throw ApiException(
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Layanan database belum siap. Silakan mulai ulang aplikasi.',
    );
  }

  ApiClient get apiClient => _apiClient;
  fb.FirebaseAuth get auth => _auth;
  FirebaseFirestore get firestore => _firestore;
  GoogleSignIn get googleSignIn => _googleSignIn;
  SupabaseStorageService? get storageService => _storageService;

  /// Sanitizes any raw error message to prevent leaking internal stack traces,
  /// Firestore/SQL query syntax, internal URLs, or API keys to the presentation layer.
  static String sanitizeErrorMessage(
    String? raw, {
    String fallback = 'Terjadi kesalahan pada sistem. Silakan coba lagi.',
  }) {
    return ApiException.sanitizeMessage(raw, fallback: fallback);
  }

  Future<User> register({
    required String email,
    required String password,
    required String fullName,
  }) async {
    try {
      final cred = await _auth.createUserWithEmailAndPassword(
        email: email.trim(),
        password: password,
      );

      final uid = cred.user?.uid ?? '';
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

      if (uid.isNotEmpty) {
        await _firestore.collection('users').doc(uid).set(userDoc);
      }

      await _apiClient.saveToken(uid);
      await _apiClient.saveUserSession(
        role: 'user',
        name: fullName,
        email: email.trim(),
      );

      return User(
        id: uid.hashCode.abs(),
        email: email.trim(),
        fullName: fullName,
        role: 'user',
        status: AccountStatus.pendingProfile.value,
        isActive: true,
        isProfileComplete: false,
      );
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'email-already-in-use') {
        throw ApiException(
          statusCode: 400,
          code: 'EMAIL_ALREADY_REGISTERED',
          message:
              'Email sudah terdaftar. Silakan gunakan email lain atau login.',
        );
      } else if (e.code == 'weak-password') {
        throw ApiException(
          statusCode: 422,
          code: 'VALIDATION_ERROR',
          message: 'Kata sandi minimal 8 karakter.',
        );
      } else {
        throw ApiException(
          statusCode: 400,
          code: 'REGISTER_FAILED',
          message: sanitizeErrorMessage(
            e.message,
            fallback: 'Pendaftaran gagal. Silakan periksa data Anda dan coba lagi.',
          ),
        );
      }
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: 'Terjadi kesalahan sistem saat mendaftar.',
      );
    }
  }

  Future<User> login({required String email, required String password}) async {
    try {
      final cred = await _auth.signInWithEmailAndPassword(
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
          final snapshot = await _firestore.collection('users').doc(uid).get();
          if (snapshot.exists && snapshot.data() != null) {
            final data = snapshot.data()!;
            rawStatus = (data['status'] as String?)?.toLowerCase().trim();
            isActive =
                (data['is_active'] as bool? ?? true) &&
                rawStatus != AccountStatus.suspended.value &&
                rawStatus != AccountStatus.deleted.value;
            if (!isActive) {
              await _auth.signOut();
              throw ApiException(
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
          // Fallback to offline cached role if Firestore fetch fails
          role = (await _apiClient.getRole())?.toLowerCase().trim() ?? 'user';
          fullName = await _apiClient.getUserName() ?? fullName;
        }
      }

      await _apiClient.saveToken(uid);
      await _apiClient.saveUserSession(
        role: role,
        name: fullName.isNotEmpty ? fullName : email.split('@').first,
        email: email.trim(),
      );

      return User(
        id: uid.hashCode.abs(),
        email: email.trim(),
        fullName: fullName.isNotEmpty ? fullName : email.split('@').first,
        role: role,
        status: rawStatus,
        isActive: isActive,
        isProfileComplete: isProfileComplete,
        profile: profile,
      );
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'user-disabled') {
        throw ApiException(
          statusCode: 403,
          code: 'ACCOUNT_DEACTIVATED',
          message: 'Akun Anda telah dinonaktifkan.',
        );
      }
      throw ApiException(
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Email atau kata sandi yang Anda masukkan salah.',
      );
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Email atau kata sandi yang Anda masukkan salah.',
      );
    }
  }

  Future<void> _ensureGoogleSignInInitialized() async {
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
        debugPrint('[AuthRepository] GoogleSignIn.initialize notice: $e');
      }
    }
  }

  Future<User?> loginWithGoogle() async {
    try {
      await _ensureGoogleSignInInitialized();

      final GoogleSignInAccount account;
      try {
        account = await _googleSignIn.authenticate();
      } on GoogleSignInException catch (e) {
        if (e.code == GoogleSignInExceptionCode.canceled ||
            e.code == GoogleSignInExceptionCode.interrupted) {
          // User intentionally cancelled account picker
          return null;
        }
        if (e.code == GoogleSignInExceptionCode.clientConfigurationError) {
          throw ApiException(
            statusCode: 500,
            code: 'GOOGLE_CONFIG_ERROR',
            message: 'Konfigurasi Google Sign-In tidak valid. Pastikan SHA-1 fingerprint terdaftar di Firebase Console.',
          );
        }
        throw ApiException(
          statusCode: 400,
          code: 'GOOGLE_SIGN_IN_FAILED',
          message: 'Gagal melakukan autentikasi Google. Silakan coba lagi.',
        );
      }

      final googleAuth = account.authentication;
      final idToken = googleAuth.idToken;

      if (idToken == null || idToken.isEmpty) {
        throw ApiException(
          statusCode: 400,
          code: 'MISSING_ID_TOKEN',
          message: 'Gagal memperoleh token autentikasi Google.',
        );
      }

      final credential = fb.GoogleAuthProvider.credential(idToken: idToken);
      final cred = await _auth.signInWithCredential(credential);
      final fbUser = cred.user;
      final uid = fbUser?.uid ?? '';

      if (uid.isEmpty) {
        throw ApiException(
          statusCode: 400,
          code: 'AUTH_FAILED',
          message: 'Autentikasi gagal.',
        );
      }

      final userDocRef = _firestore.collection('users').doc(uid);
      final snapshot = await userDocRef.get();

      String role = 'user';
      String? rawStatus;
      String fullName = fbUser?.displayName ?? '';
      bool isActive = true;
      UserProfile? profile;
      bool isProfileComplete = false;

      if (!snapshot.exists || snapshot.data() == null) {
        // First-time Google user: initialize initial profile record
        final email = fbUser?.email ?? '';
        if (fullName.isEmpty) {
          fullName = email.isNotEmpty ? email.split('@').first : 'User';
        }
        rawStatus = AccountStatus.pendingProfile.value;
        final newUserDoc = {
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
        await userDocRef.set(newUserDoc);
      } else {
        // Returning user: strictly preserve existing profile and role
        final data = snapshot.data()!;
        rawStatus = (data['status'] as String?)?.toLowerCase().trim();
        isActive =
            (data['is_active'] as bool? ?? true) &&
            rawStatus != AccountStatus.suspended.value &&
            rawStatus != AccountStatus.deleted.value;
        if (!isActive) {
          await _auth.signOut();
          try {
            await _googleSignIn.signOut();
          } catch (_) {}
          throw ApiException(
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

      await _apiClient.saveToken(uid);
      await _apiClient.saveUserSession(
        role: role,
        name: fullName.isNotEmpty
            ? fullName
            : (fbUser?.email ?? '').split('@').first,
        email: (fbUser?.email ?? '').trim(),
      );

      return User(
        id: uid.hashCode.abs(),
        email: (fbUser?.email ?? '').trim(),
        fullName: fullName.isNotEmpty
            ? fullName
            : (fbUser?.email ?? '').split('@').first,
        role: role,
        status: rawStatus,
        isActive: isActive,
        isProfileComplete: isProfileComplete,
        profile: profile,
      );
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'account-exists-with-different-credential') {
        throw ApiException(
          statusCode: 409,
          code: 'ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL',
          message: 'Email ini sudah terdaftar menggunakan kata sandi. Silakan masuk menggunakan email dan kata sandi.',
        );
      } else if (e.code == 'user-disabled') {
        throw ApiException(
          statusCode: 403,
          code: 'ACCOUNT_DEACTIVATED',
          message: 'Akun Anda telah dinonaktifkan.',
        );
      } else if (e.code == 'network-request-failed') {
        throw ApiException(
          statusCode: 503,
          code: 'NETWORK_ERROR',
          message:
              'Koneksi jaringan bermasalah. Periksa koneksi internet Anda.',
        );
      } else {
        throw ApiException(
          statusCode: 400,
          code: 'AUTH_FAILED',
          message: sanitizeErrorMessage(
            e.message,
            fallback: 'Autentikasi gagal. Silakan coba lagi.',
          ),
        );
      }
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: 'Terjadi kesalahan sistem saat masuk dengan Google.',
      );
    }
  }

  Future<void> logout() async {
    try {
      await _auth.signOut();
    } finally {
      try {
        await _ensureGoogleSignInInitialized();
        await _googleSignIn.signOut();
      } catch (_) {}
      await clearLegacyBiometricData();
      await _apiClient.clearToken();
    }
  }

  /// Safely removes legacy biometric keys from older app versions without
  /// touching Firebase Auth credentials or active session state.
  Future<void> clearLegacyBiometricData() async {
    try {
      await _apiClient.clearLegacyBiometricData();
    } catch (_) {}
  }

  Future<void> sendPasswordResetEmail(String email) async {
    final cleanEmail = email.trim();
    if (cleanEmail.isEmpty) {
      throw ApiException(
        statusCode: 400,
        code: 'EMPTY_EMAIL',
        message: 'Email wajib diisi.',
      );
    }
    if (!cleanEmail.contains('@') || !cleanEmail.contains('.')) {
      throw ApiException(
        statusCode: 422,
        code: 'INVALID_EMAIL_FORMAT',
        message: 'Format email tidak valid.',
      );
    }

    try {
      await _auth.sendPasswordResetEmail(email: cleanEmail);
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'user-not-found') {
        // Anti-Account Enumeration: do not leak non-registered emails
        return;
      } else if (e.code == 'invalid-email') {
        throw ApiException(
          statusCode: 422,
          code: 'INVALID_EMAIL',
          message: 'Format email tidak valid.',
        );
      } else if (e.code == 'too-many-requests') {
        throw ApiException(
          statusCode: 429,
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Terlalu banyak permintaan. Silakan tunggu beberapa saat sebelum mencoba kembali.',
        );
      } else if (e.code == 'network-request-failed') {
        throw ApiException(
          statusCode: 503,
          code: 'NETWORK_ERROR',
          message: 'Koneksi internet bermasalah. Periksa jaringan Anda dan coba lagi.',
        );
      } else {
        throw ApiException(
          statusCode: 400,
          code: 'RESET_FAILED',
          message: sanitizeErrorMessage(
            e.message,
            fallback: 'Gagal mengirim instruksi pemulihan kata sandi.',
          ),
        );
      }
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
    final user = _auth.currentUser;
    if (user == null) return const [];
    return user.providerData.map((info) => info.providerId).toList();
  }

  bool hasPasswordProvider() {
    final providers = getSignInProviders();
    return providers.contains('password');
  }

  bool hasGoogleProvider() {
    final providers = getSignInProviders();
    return providers.contains('google.com');
  }

  String getPrimaryProviderId() {
    final providers = getSignInProviders();
    if (providers.contains('google.com') && !providers.contains('password')) {
      return 'google.com';
    }
    if (providers.contains('password')) {
      return 'password';
    }
    return providers.isNotEmpty ? providers.first : 'password';
  }

  Future<void> reauthenticateWithGoogle() async {
    final user = _auth.currentUser;
    if (user == null) {
      throw ApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Pengguna belum terautentikasi.',
      );
    }

    await _ensureGoogleSignInInitialized();
    final GoogleSignInAccount account;
    try {
      account = await _googleSignIn.authenticate();
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled ||
          e.code == GoogleSignInExceptionCode.interrupted) {
        throw ApiException(
          statusCode: 401,
          code: 'AUTH_CANCELLED',
          message: 'Autentikasi Google dibatalkan.',
        );
      }
      throw ApiException(
        statusCode: 400,
        code: 'GOOGLE_SIGN_IN_FAILED',
        message: sanitizeErrorMessage(
          e.description ?? e.code.name,
          fallback: 'Gagal melakukan autentikasi Google. Silakan coba lagi.',
        ),
      );
    }

    final googleAuth = account.authentication;
    final idToken = googleAuth.idToken;
    if (idToken == null || idToken.isEmpty) {
      throw ApiException(
        statusCode: 400,
        code: 'MISSING_ID_TOKEN',
        message: 'Gagal memperoleh token autentikasi Google.',
      );
    }

    final credential = fb.GoogleAuthProvider.credential(idToken: idToken);
    try {
      await user.reauthenticateWithCredential(credential);
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'user-mismatch') {
        throw ApiException(
          statusCode: 403,
          code: 'USER_MISMATCH',
          message:
              'Akun Google yang dipilih berbeda dengan akun yang sedang aktif.',
        );
      }
      throw ApiException(
        statusCode: 400,
        code: e.code,
        message: sanitizeErrorMessage(
          e.message,
          fallback: 'Verifikasi Google gagal.',
        ),
      );
    }
  }

  Future<void> reauthenticateWithPassword(String password) async {
    final user = _auth.currentUser;
    if (user == null) {
      throw ApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Pengguna belum terautentikasi.',
      );
    }
    final email = user.email;
    if (email == null || email.isEmpty) {
      throw ApiException(
        statusCode: 400,
        code: 'NO_EMAIL',
        message: 'Akun tidak memiliki email terdaftar untuk verifikasi.',
      );
    }
    try {
      final credential = fb.EmailAuthProvider.credential(
        email: email,
        password: password,
      );
      await user.reauthenticateWithCredential(credential);
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'wrong-password' || e.code == 'invalid-credential') {
        throw ApiException(
          statusCode: 401,
          code: 'WRONG_PASSWORD',
          message: 'Kata sandi salah. Verifikasi gagal.',
        );
      }
      throw ApiException(
        statusCode: 400,
        code: e.code,
        message: sanitizeErrorMessage(
          e.message,
          fallback: 'Verifikasi kata sandi gagal.',
        ),
      );
    }
  }

  Future<void> deleteAccount({
    String? password,
    bool useGoogleReauth = false,
  }) async {
    final user = _auth.currentUser;
    if (user == null) {
      if (kDebugMode) {
        debugPrint(
          '[AccountDeletion] No active Firebase Auth user found. Clearing local token.',
        );
      }
      await _apiClient.clearToken();
      return;
    }

    final uid = user.uid;
    final maskedUid = ProfilePhotoLogger.maskUid(uid);
    if (kDebugMode) {
      debugPrint(
        '[AccountDeletion] Initiating account deletion workflow for UID: $maskedUid',
      );
    }

    // 1. Reauthentication handling
    if (useGoogleReauth) {
      if (kDebugMode) {
        debugPrint(
          '[AccountDeletion] Stage 1: Reauthenticating with Google credentials.',
        );
      }
      await reauthenticateWithGoogle();
    } else if (password != null && password.isNotEmpty) {
      if (kDebugMode) {
        debugPrint(
          '[AccountDeletion] Stage 1: Reauthenticating with provided password credentials.',
        );
      }
      await reauthenticateWithPassword(password);
    } else {
      final lastSignIn = user.metadata.lastSignInTime;
      final sessionAge = lastSignIn != null
          ? DateTime.now().difference(lastSignIn)
          : null;
      // Reject stale (> 3 mins) or skewed future clock (< -30s) timestamps
      if (lastSignIn == null ||
          sessionAge == null ||
          sessionAge > const Duration(minutes: 3) ||
          sessionAge < const Duration(seconds: -30)) {
        if (kDebugMode) {
          debugPrint(
            '[AccountDeletion] Stage 1: Session is stale or skewed. Prompting re-auth.',
          );
        }
        throw ApiException(
          statusCode: 401,
          code: 'REQUIRES_RECENT_LOGIN',
          message: hasGoogleProvider() && !hasPasswordProvider()
              ? 'Demi keamanan, lakukan verifikasi ulang dengan akun Google Anda.'
              : 'Demi keamanan, masukkan kata sandi akun Anda untuk konfirmasi penghapusan.',
        );
      }

      // Verify Firebase Auth session is still valid on server before deleting Firestore data
      try {
        await user.getIdToken(true);
      } on fb.FirebaseAuthException catch (e) {
        if (e.code == 'user-disabled') {
          await _auth.signOut();
          await clearLegacyBiometricData();
          await _apiClient.clearToken();
          throw ApiException(
            statusCode: 403,
            code: 'ACCOUNT_DEACTIVATED',
            message: 'Akun Anda telah dinonaktifkan oleh administrator.',
          );
        }
        if (e.code == 'user-token-expired' ||
            e.code == 'invalid-user-token' ||
            e.code == 'requires-recent-login') {
          throw ApiException(
            statusCode: 401,
            code: 'REQUIRES_RECENT_LOGIN',
            message: hasGoogleProvider() && !hasPasswordProvider()
                ? 'Demi keamanan, lakukan verifikasi ulang dengan akun Google Anda.'
                : 'Demi keamanan, masukkan kata sandi akun Anda untuk konfirmasi penghapusan.',
          );
        }
      } catch (e) {
        if (e is ApiException) rethrow;
      }
    }

    var authDeletedByBackend = false;

    if (_storageService != null && _storageService.canUseAccountEdgeFunction) {
      if (kDebugMode) {
        debugPrint('[AccountDeletion] Stage 2: Executing backend account deletion for $maskedUid.');
      }
      try {
        final backendResult = await _storageService.deleteAccountBackend(uid);
        authDeletedByBackend = backendResult.authDeleted;
        if (kDebugMode) {
          debugPrint(
            '[AccountDeletion] Backend cleanup complete: meals=${backendResult.deletedMeals}, storage=${backendResult.deletedStorageObjects}, authDeleted=$authDeletedByBackend',
          );
        }
      } on FunctionException catch (e) {
        final details = e.details;
        final serverMsg = details is Map ? details['error']?.toString() : null;
        if (e.status == 401) {
          throw ApiException(
            statusCode: 401,
            code: 'REQUIRES_RECENT_LOGIN',
            message: hasGoogleProvider() && !hasPasswordProvider()
                ? 'Demi keamanan, lakukan verifikasi ulang dengan akun Google Anda.'
                : 'Demi keamanan, masukkan kata sandi akun Anda untuk konfirmasi penghapusan.',
          );
        }
        if (e.status == 403) {
          throw ApiException(
            statusCode: 403,
            code: 'ACCOUNT_DELETE_FORBIDDEN',
            message: serverMsg ?? 'Akun Anda tidak memiliki izin penghapusan mandiri.',
          );
        }
        throw ApiException(
          statusCode: e.status,
          code: 'ACCOUNT_DELETE_FAILED',
          message: serverMsg ?? 'Gagal menghapus data akun di server. Silakan coba lagi.',
        );
      } on TimeoutException {
        throw ApiException(
          statusCode: 503,
          code: 'NETWORK_ERROR',
          message: 'Koneksi timeout saat menghapus akun. Periksa internet Anda dan coba lagi.',
        );
      } on SocketException {
        throw ApiException(
          statusCode: 503,
          code: 'NETWORK_ERROR',
          message: 'Tidak ada koneksi internet. Penghapusan akun membutuhkan koneksi aktif.',
        );
      } catch (e) {
        if (e is ApiException) rethrow;
        throw ApiException(
          statusCode: 500,
          code: 'ACCOUNT_DELETE_FAILED',
          message: 'Gagal menghapus data akun di server. Penghapusan dibatalkan demi keamanan.',
        );
      }
    } else {
      // Fallback / unit-test path: Delete Firestore FIRST, then Storage, then Auth
      if (kDebugMode) {
        debugPrint('[AccountDeletion] Stage 2a: Cleaning up Firestore collections.');
      }
      try {
        const batchLimit = 450;
        int totalDeletedMeals = 0;
        while (true) {
          final mealsSnapshot = await _firestore
              .collection('users')
              .doc(uid)
              .collection('meals')
              .limit(batchLimit)
              .get();

          if (mealsSnapshot.docs.isEmpty) {
            break;
          }

          final batch = _firestore.batch();
          for (final doc in mealsSnapshot.docs) {
            batch.delete(doc.reference);
          }
          await batch.commit();
          totalDeletedMeals += mealsSnapshot.docs.length;

          if (mealsSnapshot.docs.length < batchLimit) {
            break;
          }
        }
        if (kDebugMode) {
          debugPrint(
            '[AccountDeletion] Cleared $totalDeletedMeals meal record(s) for $maskedUid.',
          );
        }

        try {
          await _firestore.collection('users').doc(uid).delete();
        } on fb.FirebaseException catch (e) {
          if (e.code != 'not-found') rethrow;
        }

        try {
          await _firestore.collection('profiles').doc(uid).delete();
        } catch (_) {}
      } on fb.FirebaseException catch (e) {
        if (kDebugMode) {
          debugPrint(
            '[AccountDeletion] Firestore cleanup failed: [${e.plugin}/${e.code}]',
          );
        }
        throw ApiException(
          statusCode: e.code == 'permission-denied' ? 403 : 500,
          code: e.code == 'permission-denied'
              ? 'PERMISSION_DENIED'
              : 'FIRESTORE_CLEANUP_FAILED',
          message: e.code == 'permission-denied'
              ? 'Izin penghapusan data akun ditolak. Hubungi dukungan jika masalah berlanjut.'
              : 'Gagal membersihkan data akun di server. Penghapusan dibatalkan demi keamanan.',
        );
      } catch (e) {
        if (e is ApiException) rethrow;
        if (kDebugMode) {
          debugPrint(
            '[AccountDeletion] Unexpected error during Firestore cleanup for $maskedUid.',
          );
        }
        throw ApiException(
          statusCode: 500,
          code: 'FIRESTORE_CLEANUP_FAILED',
          message: 'Gagal membersihkan data akun di server. Penghapusan dibatalkan demi keamanan.',
        );
      }

      if (_storageService != null) {
        if (kDebugMode) {
          debugPrint('[AccountDeletion] Stage 2b: Purging Supabase Storage for $maskedUid.');
        }
        try {
          await _storageService.deleteUserFoodImages(uid);
        } on TimeoutException {
          throw ApiException(
            statusCode: 503,
            code: 'NETWORK_ERROR',
            message: 'Koneksi timeout saat menghapus media akun. Periksa internet Anda dan coba lagi.',
          );
        } on SocketException {
          throw ApiException(
            statusCode: 503,
            code: 'NETWORK_ERROR',
            message: 'Tidak ada koneksi internet. Penghapusan akun membutuhkan koneksi aktif.',
          );
        } catch (e) {
          if (e is ApiException) rethrow;
          throw ApiException(
            statusCode: 500,
            code: 'STORAGE_CLEANUP_FAILED',
            message: 'Gagal menghapus file media akun di server. Penghapusan dibatalkan demi keamanan.',
          );
        }
      }
    }

    // 3. Delete Firebase Auth user (if not already deleted by backend)
    if (!authDeletedByBackend) {
      try {
        await user.delete();
      } on fb.FirebaseAuthException catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[AccountDeletion] Firebase Auth user.delete failed: [${e.code}]',
        );
      }
      if (e.code == 'requires-recent-login') {
        throw ApiException(
          statusCode: 401,
          code: 'REQUIRES_RECENT_LOGIN',
          message: hasGoogleProvider() && !hasPasswordProvider()
              ? 'Demi keamanan, lakukan verifikasi ulang dengan akun Google Anda.'
              : 'Demi keamanan, masukkan kata sandi akun Anda untuk konfirmasi penghapusan.',
        );
      }
      throw ApiException(
        statusCode: 400,
        code: 'DELETE_ACCOUNT_FAILED',
        message: sanitizeErrorMessage(
          e.message,
          fallback: 'Gagal menghapus akun autentikasi.',
        ),
      );
      }
    }

    // 4. Session cleanup ONLY upon successful deletion!
    try {
      await _ensureGoogleSignInInitialized();
      await _googleSignIn.signOut();
    } catch (_) {}
    await clearLegacyBiometricData();
    await _apiClient.clearToken();
    if (kDebugMode) {
      debugPrint(
        '[AccountDeletion] Account deletion workflow completed for $maskedUid.',
      );
    }
  }

  Future<bool> isLoggedIn() async {
    if (_auth.currentUser != null) return true;
    final token = await _apiClient.getToken();
    return token != null && token.isNotEmpty;
  }

  Future<String?> getRole() async {
    if (_auth.currentUser != null) {
      final uid = _auth.currentUser!.uid;
      try {
        final doc = await _firestore.collection('users').doc(uid).get();
        if (doc.exists && doc.data() != null) {
          final data = doc.data()!;
          final rawStatus = (data['status'] as String?)?.toLowerCase().trim();
          final isActive =
              (data['is_active'] as bool? ?? true) &&
              rawStatus != AccountStatus.suspended.value &&
              rawStatus != AccountStatus.deleted.value;
          if (!isActive) {
            await _auth.signOut();
            await clearLegacyBiometricData();
            await _apiClient.clearToken();
            throw ApiException(
              statusCode: 403,
              code: 'ACCOUNT_DEACTIVATED',
              message: 'Akun Anda telah dinonaktifkan oleh administrator.',
            );
          }

          final serverRole = (data['role'] as String?)?.toLowerCase().trim();
          if (serverRole != null && serverRole.isNotEmpty) {
            await _apiClient.saveUserSession(
              role: serverRole,
              name: (data['full_name'] as String?)?.isNotEmpty == true
                  ? data['full_name'] as String
                  : (_auth.currentUser!.displayName ?? ''),
              email: _auth.currentUser!.email ?? '',
            );
            return serverRole;
          }
        }
      } on ApiException {
        rethrow;
      } catch (_) {
        // Fallback to locally stored session role
      }
    }
    return await _apiClient.getRole();
  }

  Future<String?> getUserName() async {
    return _auth.currentUser?.displayName ?? await _apiClient.getUserName();
  }

  Future<String?> getUserEmail() async {
    return _auth.currentUser?.email ?? await _apiClient.getUserEmail();
  }
}
