import 'dart:async';
import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/core/profile_photo_logger.dart';
import 'package:oopsieeats/core/storage/media_storage_gateway.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show FunctionException;

/// Remote DataSource encapsulating the full self-service account deletion workflow:
/// 1. Re-authentication (Password or Google) or recent-session freshness check
/// 2. Server-side deletion via `user-account-service` Edge Function OR direct Firestore+Storage cleanup
/// 3. Firebase Auth account deletion
/// 4. Local session & Google sign-out cleanup ONLY after deletion succeeds.
class AccountDeletionRemoteDataSource {
  final FirebaseService _firebase;
  final SessionStorage _sessionStorage;
  final GoogleSignIn _googleSignIn;
  final MediaStorageGateway? _storageGateway;
  bool _isGoogleSignInInitialized = false;

  AccountDeletionRemoteDataSource({
    required FirebaseService firebase,
    required SessionStorage sessionStorage,
    GoogleSignIn? googleSignIn,
    MediaStorageGateway? storageGateway,
  }) : _firebase = firebase,
       _sessionStorage = sessionStorage,
       _googleSignIn = googleSignIn ?? GoogleSignIn.instance,
       _storageGateway = storageGateway;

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
    } catch (_) {}
  }

  List<String> _getSignInProviders(fb.User user) =>
      user.providerData.map((info) => info.providerId).toList();

  bool _isGoogleOnly(fb.User user) {
    final providers = _getSignInProviders(user);
    return providers.contains('google.com') && !providers.contains('password');
  }

  Future<void> _reauthenticateWithGoogle(fb.User user) async {
    await _ensureGoogleSignInInitialized();
    final GoogleSignInAccount account;
    try {
      account = await _googleSignIn.authenticate();
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled ||
          e.code == GoogleSignInExceptionCode.interrupted) {
        throw AuthException(
          statusCode: 401,
          code: 'AUTH_CANCELLED',
          message: 'Autentikasi Google dibatalkan.',
        );
      }
      throw AuthException(
        statusCode: 400,
        code: 'GOOGLE_SIGN_IN_FAILED',
        message: ApiException.sanitizeMessage(
          e.description ?? e.code.name,
          fallback: 'Gagal melakukan autentikasi Google. Silakan coba lagi.',
        ),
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
    try {
      await user.reauthenticateWithCredential(credential);
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'user-mismatch') {
        throw AuthException(
          statusCode: 403,
          code: 'USER_MISMATCH',
          message:
              'Akun Google yang dipilih berbeda dengan akun yang sedang aktif.',
        );
      }
      throw AuthException(
        statusCode: 400,
        code: e.code,
        message: ApiException.sanitizeMessage(
          e.message,
          fallback: 'Verifikasi Google gagal.',
        ),
      );
    }
  }

  Future<void> _reauthenticateWithPassword(
    fb.User user,
    String password,
  ) async {
    final email = user.email;
    if (email == null || email.isEmpty) {
      throw ValidationException(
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
        throw AuthException(
          statusCode: 401,
          code: 'WRONG_PASSWORD',
          message: 'Kata sandi salah. Verifikasi gagal.',
        );
      }
      throw AuthException(
        statusCode: 400,
        code: e.code,
        message: ApiException.sanitizeMessage(
          e.message,
          fallback: 'Verifikasi kata sandi gagal.',
        ),
      );
    }
  }

  Future<void> executeAccountDeletion({
    String? password,
    bool useGoogleReauth = false,
  }) async {
    final fbAuth = _firebase.requireAuth;
    final user = fbAuth.currentUser;
    if (user == null) {
      await _sessionStorage.clearToken();
      return;
    }

    final uid = user.uid;
    final maskedUid = ProfilePhotoLogger.maskUid(uid);
    final googleOnly = _isGoogleOnly(user);

    if (kDebugMode) {
      debugPrint(
        '[AccountDeletion] Initiating account deletion workflow for UID: $maskedUid',
      );
    }

    // 1. Reauthentication
    if (useGoogleReauth) {
      await _reauthenticateWithGoogle(user);
    } else if (password != null && password.isNotEmpty) {
      await _reauthenticateWithPassword(user, password);
    } else {
      final lastSignIn = user.metadata.lastSignInTime;
      final sessionAge =
          lastSignIn != null ? DateTime.now().difference(lastSignIn) : null;
      if (lastSignIn == null ||
          sessionAge == null ||
          sessionAge > const Duration(minutes: 3) ||
          sessionAge < const Duration(seconds: -30)) {
        throw AuthException(
          statusCode: 401,
          code: 'REQUIRES_RECENT_LOGIN',
          message: googleOnly
              ? 'Demi keamanan, lakukan verifikasi ulang dengan akun Google Anda.'
              : 'Demi keamanan, masukkan kata sandi akun Anda untuk konfirmasi penghapusan.',
        );
      }

      try {
        await user.getIdToken(true);
      } on fb.FirebaseAuthException catch (e) {
        if (e.code == 'user-disabled') {
          await fbAuth.signOut();
          await _sessionStorage.clearLegacyBiometricData();
          await _sessionStorage.clearToken();
          throw AuthException(
            statusCode: 403,
            code: 'ACCOUNT_DEACTIVATED',
            message: 'Akun Anda telah dinonaktifkan oleh administrator.',
          );
        }
        if (e.code == 'user-token-expired' ||
            e.code == 'invalid-user-token' ||
            e.code == 'requires-recent-login') {
          throw AuthException(
            statusCode: 401,
            code: 'REQUIRES_RECENT_LOGIN',
            message: googleOnly
                ? 'Demi keamanan, lakukan verifikasi ulang dengan akun Google Anda.'
                : 'Demi keamanan, masukkan kata sandi akun Anda untuk konfirmasi penghapusan.',
          );
        }
      } catch (e) {
        if (e is ApiException) rethrow;
      }
    }

    // 2. Backend or direct Firestore + Storage cleanup
    var authDeletedByBackend = false;
    if (_storageGateway != null && _storageGateway.canUseAccountEdgeFunction) {
      try {
        final backendResult = await _storageGateway.deleteAccountBackend(uid);
        authDeletedByBackend = backendResult.authDeleted;
      } on FunctionException catch (e) {
        final details = e.details;
        final serverMsg = details is Map ? details['error']?.toString() : null;
        if (e.status == 401) {
          throw AuthException(
            statusCode: 401,
            code: 'REQUIRES_RECENT_LOGIN',
            message: googleOnly
                ? 'Demi keamanan, lakukan verifikasi ulang dengan akun Google Anda.'
                : 'Demi keamanan, masukkan kata sandi akun Anda untuk konfirmasi penghapusan.',
          );
        }
        if (e.status == 403) {
          throw AuthException(
            statusCode: 403,
            code: 'ACCOUNT_DELETE_FORBIDDEN',
            message:
                serverMsg ?? 'Akun Anda tidak memiliki izin penghapusan mandiri.',
          );
        }
        throw ApiException(
          statusCode: e.status,
          code: 'ACCOUNT_DELETE_FAILED',
          message:
              serverMsg ?? 'Gagal menghapus data akun di server. Silakan coba lagi.',
        );
      } on TimeoutException {
        throw NetworkException(
          code: 'NETWORK_ERROR',
          message:
              'Koneksi timeout saat menghapus akun. Periksa internet Anda dan coba lagi.',
        );
      } on SocketException {
        throw NetworkException(
          code: 'NETWORK_ERROR',
          message:
              'Tidak ada koneksi internet. Penghapusan akun membutuhkan koneksi aktif.',
        );
      } catch (e) {
        if (e is ApiException) rethrow;
        throw ApiException(
          statusCode: 500,
          code: 'ACCOUNT_DELETE_FAILED',
          message:
              'Gagal menghapus data akun di server. Penghapusan dibatalkan demi keamanan.',
        );
      }
    } else {
      final db = _firebase.requireFirestore;
      try {
        const batchLimit = 450;
        while (true) {
          final mealsSnapshot = await db
              .collection('users')
              .doc(uid)
              .collection('meals')
              .limit(batchLimit)
              .get();

          if (mealsSnapshot.docs.isEmpty) break;

          final batch = db.batch();
          for (final doc in mealsSnapshot.docs) {
            batch.delete(doc.reference);
          }
          await batch.commit();

          if (mealsSnapshot.docs.length < batchLimit) break;
        }

        try {
          await db.collection('users').doc(uid).delete();
        } on fb.FirebaseException catch (e) {
          if (e.code != 'not-found') rethrow;
        }

        try {
          await db.collection('profiles').doc(uid).delete();
        } catch (_) {}
      } on fb.FirebaseException catch (e) {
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
        throw ApiException(
          statusCode: 500,
          code: 'FIRESTORE_CLEANUP_FAILED',
          message:
              'Gagal membersihkan data akun di server. Penghapusan dibatalkan demi keamanan.',
        );
      }

      if (_storageGateway != null) {
        try {
          await _storageGateway.deleteUserFoodImages(uid);
        } on TimeoutException {
          throw NetworkException(
            code: 'NETWORK_ERROR',
            message:
                'Koneksi timeout saat menghapus media akun. Periksa internet Anda dan coba lagi.',
          );
        } on SocketException {
          throw NetworkException(
            code: 'NETWORK_ERROR',
            message:
                'Tidak ada koneksi internet. Penghapusan akun membutuhkan koneksi aktif.',
          );
        } catch (e) {
          if (e is ApiException) rethrow;
          throw StorageException(
            statusCode: 500,
            code: 'STORAGE_CLEANUP_FAILED',
            message:
                'Gagal menghapus file media akun di server. Penghapusan dibatalkan demi keamanan.',
          );
        }
      }
    }

    // 3. Delete Firebase Auth account if not already removed server-side
    if (!authDeletedByBackend) {
      try {
        await user.delete();
      } on fb.FirebaseAuthException catch (e) {
        if (e.code == 'requires-recent-login') {
          throw AuthException(
            statusCode: 401,
            code: 'REQUIRES_RECENT_LOGIN',
            message: googleOnly
                ? 'Demi keamanan, lakukan verifikasi ulang dengan akun Google Anda.'
                : 'Demi keamanan, masukkan kata sandi akun Anda untuk konfirmasi penghapusan.',
          );
        }
        throw AuthException(
          statusCode: 400,
          code: 'DELETE_ACCOUNT_FAILED',
          message: ApiException.sanitizeMessage(
            e.message,
            fallback: 'Gagal menghapus akun autentikasi.',
          ),
        );
      }
    }

    // 4. Local cleanup ONLY upon confirmed deletion
    try {
      await _ensureGoogleSignInInitialized();
      await _googleSignIn.signOut();
    } catch (_) {}
    await _sessionStorage.clearLegacyBiometricData();
    await _sessionStorage.clearToken();
  }
}
