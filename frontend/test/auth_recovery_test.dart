import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/features/authentication/data/datasources/local/auth_local_datasource.dart';
import 'package:oopsieeats/features/authentication/data/datasources/remote/firebase_auth_remote_datasource.dart';
import 'package:oopsieeats/features/authentication/data/repositories/auth_repository_impl.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';

class MockSessionStorage extends Mock implements SessionStorage {}

class MockFirebaseAuth extends Mock implements fb.FirebaseAuth {}

class MockFirebaseFirestore extends Mock implements FirebaseFirestore {}

class MockGoogleSignIn extends Mock implements GoogleSignIn {}

class MockAuthRepository extends Mock implements IAuthRepository {}

void main() {
  group('AuthRepositoryImpl - Password Reset & Remember Me', () {
    late MockSessionStorage mockSessionStorage;
    late MockFirebaseAuth mockAuth;
    late MockFirebaseFirestore mockFirestore;
    late MockGoogleSignIn mockGoogleSignIn;
    late AuthRepositoryImpl repository;

    setUp(() {
      mockSessionStorage = MockSessionStorage();
      mockAuth = MockFirebaseAuth();
      mockFirestore = MockFirebaseFirestore();
      mockGoogleSignIn = MockGoogleSignIn();
      repository = AuthRepositoryImpl(
        remoteDataSource: FirebaseAuthRemoteDataSource(
          firebase: FirebaseService(auth: mockAuth, firestore: mockFirestore),
          googleSignIn: mockGoogleSignIn,
        ),
        localDataSource: AuthLocalDataSource(mockSessionStorage),
      );
    });

    group('sendPasswordResetEmail', () {
      test('returns EMPTY_EMAIL failure when email is empty or whitespace', () async {
        final emptyResult = await repository.sendPasswordResetEmail('');
        expect(emptyResult.isFailure, isTrue);
        expect(
          emptyResult.failureOrNull,
          isA<ValidationFailure>().having((f) => f.code, 'code', 'EMPTY_EMAIL'),
        );

        final whitespaceResult = await repository.sendPasswordResetEmail('   ');
        expect(whitespaceResult.isFailure, isTrue);
        expect(
          whitespaceResult.failureOrNull,
          isA<ValidationFailure>().having((f) => f.code, 'code', 'EMPTY_EMAIL'),
        );
      });

      test(
        'returns INVALID_EMAIL_FORMAT failure when email format is invalid',
        () async {
          final invalidResult1 = await repository.sendPasswordResetEmail(
            'invalid-email',
          );
          expect(invalidResult1.isFailure, isTrue);
          expect(
            invalidResult1.failureOrNull,
            isA<ValidationFailure>().having(
              (f) => f.code,
              'code',
              'INVALID_EMAIL_FORMAT',
            ),
          );

          final invalidResult2 = await repository.sendPasswordResetEmail(
            'user@domain',
          );
          expect(invalidResult2.isFailure, isTrue);
          expect(
            invalidResult2.failureOrNull,
            isA<ValidationFailure>().having(
              (f) => f.code,
              'code',
              'INVALID_EMAIL_FORMAT',
            ),
          );
        },
      );

      test(
        'calls _auth.sendPasswordResetEmail on valid email and succeeds',
        () async {
          when(
            () => mockAuth.sendPasswordResetEmail(email: any(named: 'email')),
          ).thenAnswer((_) async {});

          final result = await repository.sendPasswordResetEmail(
            'test@example.com',
          );

          expect(result.isSuccess, isTrue);
          verify(
            () => mockAuth.sendPasswordResetEmail(email: 'test@example.com'),
          ).called(1);
        },
      );

      test('anti-account enumeration: swallows user-not-found cleanly without failing', () async {
        when(() => mockAuth.sendPasswordResetEmail(email: any(named: 'email')))
            .thenThrow(
              fb.FirebaseAuthException(
                code: 'user-not-found',
                message:
                    'There is no user record corresponding to this identifier.',
              ),
            );

        // Should complete normally to prevent enumeration attacks
        final result = await repository.sendPasswordResetEmail(
          'nonexistent@example.com',
        );

        expect(result.isSuccess, isTrue);
        verify(
          () =>
              mockAuth.sendPasswordResetEmail(email: 'nonexistent@example.com'),
        ).called(1);
      });

      test(
        'returns RATE_LIMIT_EXCEEDED failure when too-many-requests occurs',
        () async {
          when(
            () => mockAuth.sendPasswordResetEmail(email: any(named: 'email')),
          ).thenThrow(
            fb.FirebaseAuthException(
              code: 'too-many-requests',
              message: 'Too many requests.',
            ),
          );

          final result = await repository.sendPasswordResetEmail(
            'user@example.com',
          );

          expect(result.isFailure, isTrue);
          expect(
            result.failureOrNull,
            isA<ServerFailure>().having(
              (f) => f.code,
              'code',
              'RATE_LIMIT_EXCEEDED',
            ),
          );
        },
      );

      test('returns NETWORK_ERROR failure when network-request-failed occurs', () async {
        when(() => mockAuth.sendPasswordResetEmail(email: any(named: 'email')))
            .thenThrow(
              fb.FirebaseAuthException(
                code: 'network-request-failed',
                message: 'Network error.',
              ),
            );

        final result = await repository.sendPasswordResetEmail(
          'user@example.com',
        );

        expect(result.isFailure, isTrue);
        expect(
          result.failureOrNull,
          isA<NetworkFailure>().having((f) => f.code, 'code', 'NETWORK_ERROR'),
        );
      });

      test('returns INVALID_EMAIL failure when invalid-email occurs', () async {
        when(() => mockAuth.sendPasswordResetEmail(email: any(named: 'email')))
            .thenThrow(
              fb.FirebaseAuthException(
                code: 'invalid-email',
                message: 'The email address is badly formatted.',
              ),
            );

        final result = await repository.sendPasswordResetEmail(
          'user@example.com',
        );

        expect(result.isFailure, isTrue);
        expect(
          result.failureOrNull,
          isA<ValidationFailure>().having(
            (f) => f.code,
            'code',
            'INVALID_EMAIL',
          ),
        );
      });
    });
  });

  group('AuthProvider - Password Reset & Session Handling', () {
    late MockAuthRepository mockRepo;
    late AuthProvider provider;

    setUp(() {
      mockRepo = MockAuthRepository();
      provider = AuthProvider(mockRepo);
      when(() => mockRepo.clearLegacyBiometricData()).thenAnswer((_) async {});
    });

    test('sendPasswordResetEmail handles success and loading states', () async {
      when(() => mockRepo.sendPasswordResetEmail(any()))
          .thenAnswer((_) async => const Success(null));

      expect(provider.isResetPasswordLoading, isFalse);

      final future = provider.sendPasswordResetEmail('test@example.com');
      expect(provider.isResetPasswordLoading, isTrue);

      final result = await future;
      expect(result, isTrue);
      expect(provider.isResetPasswordLoading, isFalse);
      expect(provider.errorMessage, isNull);
    });

    test(
      'sendPasswordResetEmail handles error and updates errorMessage',
      () async {
        when(() => mockRepo.sendPasswordResetEmail(any())).thenAnswer(
          (_) async => const Err(
            ServerFailure(
              statusCode: 429,
              code: 'RATE_LIMIT_EXCEEDED',
              message: 'Terlalu banyak permintaan. Silakan tunggu.',
            ),
          ),
        );

        final result = await provider.sendPasswordResetEmail(
          'test@example.com',
        );
        expect(result, isFalse);
        expect(provider.isResetPasswordLoading, isFalse);
        expect(provider.errorMessage, contains('Terlalu banyak permintaan'));
      },
    );

    test('checkAuthStatus preserves session naturally on cold launch when logged in', () async {
      when(() => mockRepo.isLoggedIn())
          .thenAnswer((_) async => const Success(true));
      when(() => mockRepo.getRole()).thenAnswer((_) async => 'user');
      when(() => mockRepo.getUserName()).thenAnswer((_) async => 'Test User');
      when(() => mockRepo.getUserEmail())
          .thenAnswer((_) async => 'user@example.com');

      await provider.checkAuthStatus();

      expect(provider.isLoggedIn, isTrue);
      expect(provider.name, equals('Test User'));
      expect(provider.email, equals('user@example.com'));
      expect(provider.role, equals('user'));
      verifyNever(() => mockRepo.logout());
    });
  });
}
