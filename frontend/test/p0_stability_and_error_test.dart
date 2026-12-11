import 'package:flutter_test/flutter_test.dart';
import 'package:oopsieeats/core/error_handler.dart';
import 'package:oopsieeats/data/repositories/auth_repository.dart';
import 'package:oopsieeats/data/repositories/profile_repository.dart';

void main() {
  group('P0 — Firebase Lazy Initialization & Error Sanitization', () {
    test('AuthRepository can be constructed safely without Firebase initialized', () {
      final repo = AuthRepository();
      expect(repo.isFirebaseReady, isFalse);
      expect(
        () => repo.auth,
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', 'SERVICE_UNAVAILABLE')
              .having((e) => e.statusCode, 'statusCode', 503),
        ),
      );
      expect(
        () => repo.firestore,
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', 'SERVICE_UNAVAILABLE')
              .having((e) => e.statusCode, 'statusCode', 503),
        ),
      );
    });

    test('ProfileRepository can be constructed safely without Firebase initialized', () {
      final repo = ProfileRepository();
      expect(repo.isFirebaseReady, isFalse);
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
        AuthRepository.sanitizeErrorMessage('[cloud_firestore/permission-denied]'),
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
