import 'package:flutter_test/flutter_test.dart';
import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/features/authentication/data/datasources/local/auth_local_datasource.dart';
import 'package:oopsieeats/features/authentication/data/datasources/remote/firebase_auth_remote_datasource.dart';
import 'package:oopsieeats/features/authentication/data/repositories/auth_repository_impl.dart';
import 'package:oopsieeats/features/profile/data/datasources/remote/profile_firestore_datasource.dart';
import 'package:oopsieeats/features/profile/data/repositories/profile_repository_impl.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';
import 'package:oopsieeats/infrastructure/local/secure_session_storage.dart';
import 'package:oopsieeats/infrastructure/supabase/supabase_storage_service.dart';

void main() {
  group('P0 — Firebase Lazy Initialization & Error Sanitization', () {
    test('AuthRepository can be constructed safely without Firebase initialized', () {
      const firebase = FirebaseService();
      final remoteDataSource = FirebaseAuthRemoteDataSource(firebase: firebase);
      final repo = AuthRepositoryImpl(
        remoteDataSource: remoteDataSource,
        localDataSource: AuthLocalDataSource(SecureSessionStorage()),
      );

      expect(repo, isNotNull);
      expect(firebase.isReady, isFalse);
      expect(remoteDataSource.isFirebaseReady, isFalse);
      expect(
        () => remoteDataSource.auth,
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', 'SERVICE_UNAVAILABLE')
              .having((e) => e.statusCode, 'statusCode', 503),
        ),
      );
      expect(
        () => firebase.requireFirestore,
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', 'SERVICE_UNAVAILABLE')
              .having((e) => e.statusCode, 'statusCode', 503),
        ),
      );
    });

    test('ProfileRepository can be constructed safely without Firebase initialized', () {
      const firebase = FirebaseService();
      final dataSource = ProfileFirestoreDataSource(firebase);
      final repo = ProfileRepositoryImpl(
        firestoreDataSource: dataSource,
        sessionStorage: SecureSessionStorage(),
        storageGateway: SupabaseStorageService(),
      );

      expect(repo, isNotNull);
      expect(dataSource.isReady, isFalse);
    });

    test('ApiException.sanitizeMessage filters sensitive patterns consistently', () {
      const fallback = 'Terjadi kesalahan pada sistem. Silakan coba lagi.';

      expect(
        ApiException.sanitizeMessage('Exception: stack #0 main.dart'),
        fallback,
      );
      expect(
        ApiException.sanitizeMessage('SELECT * FROM users WHERE id = 1'),
        fallback,
      );
      expect(
        ApiException.sanitizeMessage('Key AIzaSyD12345678901234567890123456789012345'),
        fallback,
      );
      expect(
        ApiException.sanitizeMessage('Token sb_publishable_12345678901234567890'),
        fallback,
      );
      expect(
        ApiException.sanitizeMessage('[firebase_auth/user-not-found] raw'),
        fallback,
      );
      expect(
        ApiException.sanitizeMessage('https://internal.supabase.co/storage'),
        fallback,
      );
      expect(
        ApiException.sanitizeMessage('Koneksi terputus. Silakan coba lagi.'),
        'Koneksi terputus. Silakan coba lagi.',
      );
      expect(
        ErrorMapper.sanitizeMessage('[cloud_firestore/permission-denied]'),
        fallback,
      );
    });

    test('SERVICE_UNAVAILABLE maps to user-friendly message', () {
      final ex = ApiException(
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Raw internal error',
      );
      expect(
        ex.friendlyMessage,
        'Layanan sedang tidak tersedia. Periksa koneksi Anda dan coba lagi.',
      );
    });
  });
}
