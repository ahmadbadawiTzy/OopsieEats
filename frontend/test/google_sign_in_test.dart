import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/features/authentication/data/datasources/local/auth_local_datasource.dart';
import 'package:oopsieeats/features/authentication/data/datasources/remote/firebase_auth_remote_datasource.dart';
import 'package:oopsieeats/features/authentication/data/repositories/auth_repository_impl.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';

class MockSessionStorage extends Mock implements SessionStorage {}

class MockFirebaseAuth extends Mock implements fb.FirebaseAuth {}

class MockFirebaseFirestore extends Mock implements FirebaseFirestore {}

class MockGoogleSignIn extends Mock implements GoogleSignIn {}

class MockGoogleSignInAccount extends Mock implements GoogleSignInAccount {}

class MockGoogleSignInAuthentication extends Mock
    implements GoogleSignInAuthentication {}

class MockUserCredential extends Mock implements fb.UserCredential {}

class MockFbUser extends Mock implements fb.User {}

// ignore: subtype_of_sealed_class
class MockCollectionReference extends Mock
    implements CollectionReference<Map<String, dynamic>> {}

// ignore: subtype_of_sealed_class
class MockDocumentReference extends Mock
    implements DocumentReference<Map<String, dynamic>> {}

// ignore: subtype_of_sealed_class
class MockDocumentSnapshot extends Mock
    implements DocumentSnapshot<Map<String, dynamic>> {}

class FakeAuthCredential extends Fake implements fb.AuthCredential {}

void main() {
  setUpAll(() {
    registerFallbackValue(FakeAuthCredential());
  });

  late MockSessionStorage mockSessionStorage;
  late MockFirebaseAuth mockAuth;
  late MockFirebaseFirestore mockFirestore;
  late MockGoogleSignIn mockGoogleSignIn;
  late MockGoogleSignInAccount mockAccount;
  late MockGoogleSignInAuthentication mockAuthTokens;
  late MockUserCredential mockUserCredential;
  late MockFbUser mockFbUser;
  late MockCollectionReference mockCollection;
  late MockDocumentReference mockDocRef;
  late MockDocumentSnapshot mockSnapshot;

  late AuthRepositoryImpl repository;
  late AuthProvider provider;

  setUp(() {
    mockSessionStorage = MockSessionStorage();
    mockAuth = MockFirebaseAuth();
    mockFirestore = MockFirebaseFirestore();
    mockGoogleSignIn = MockGoogleSignIn();
    mockAccount = MockGoogleSignInAccount();
    mockAuthTokens = MockGoogleSignInAuthentication();
    mockUserCredential = MockUserCredential();
    mockFbUser = MockFbUser();
    mockCollection = MockCollectionReference();
    mockDocRef = MockDocumentReference();
    mockSnapshot = MockDocumentSnapshot();

    when(
      () => mockGoogleSignIn.initialize(
        clientId: any(named: 'clientId'),
        serverClientId: any(named: 'serverClientId'),
        nonce: any(named: 'nonce'),
        hostedDomain: any(named: 'hostedDomain'),
      ),
    ).thenAnswer((_) async {});

    when(() => mockGoogleSignIn.signOut()).thenAnswer((_) async {});
    when(() => mockAuth.signOut()).thenAnswer((_) async {});
    when(() => mockSessionStorage.clearToken()).thenAnswer((_) async {});
    when(() => mockSessionStorage.clearLegacyBiometricData())
        .thenAnswer((_) async {});
    when(() => mockSessionStorage.saveToken(any())).thenAnswer((_) async {});
    when(
      () => mockSessionStorage.saveUserSession(
        role: any(named: 'role'),
        name: any(named: 'name'),
        email: any(named: 'email'),
      ),
    ).thenAnswer((_) async {});

    repository = AuthRepositoryImpl(
      remoteDataSource: FirebaseAuthRemoteDataSource(
        firebase: FirebaseService(auth: mockAuth, firestore: mockFirestore),
        googleSignIn: mockGoogleSignIn,
      ),
      localDataSource: AuthLocalDataSource(mockSessionStorage),
    );
    provider = AuthProvider(repository);
  });

  group('AuthRepositoryImpl.loginWithGoogle()', () {
    const testUid = 'google_uid_123';
    const testEmail = 'user@google.com';
    const testName = 'Google User';
    const testIdToken = 'mock_id_token_xyz';

    test('successfully authenticates a brand new user and creates document in users/{uid}', () async {
      when(() => mockGoogleSignIn.authenticate())
          .thenAnswer((_) async => mockAccount);
      when(() => mockAccount.authentication).thenReturn(mockAuthTokens);
      when(() => mockAuthTokens.idToken).thenReturn(testIdToken);

      when(() => mockAuth.signInWithCredential(any()))
          .thenAnswer((_) async => mockUserCredential);
      when(() => mockUserCredential.user).thenReturn(mockFbUser);
      when(() => mockFbUser.uid).thenReturn(testUid);
      when(() => mockFbUser.email).thenReturn(testEmail);
      when(() => mockFbUser.displayName).thenReturn(testName);

      when(() => mockFirestore.collection('users')).thenReturn(mockCollection);
      when(() => mockCollection.doc(testUid)).thenReturn(mockDocRef);
      when(() => mockDocRef.get()).thenAnswer((_) async => mockSnapshot);
      when(() => mockSnapshot.exists).thenReturn(false);
      when(() => mockSnapshot.data()).thenReturn(null);
      when(() => mockDocRef.set(any())).thenAnswer((_) async {});

      final result = await repository.loginWithGoogle();

      expect(result.isSuccess, isTrue);
      final user = result.dataOrNull;
      expect(user, isNotNull);
      expect(user!.email, equals(testEmail));
      expect(user.fullName, equals(testName));
      expect(user.role, equals('user'));
      expect(user.isActive, isTrue);

      verify(() => mockDocRef.set(any(that: isA<Map<String, dynamic>>())))
          .called(1);
      verify(() => mockSessionStorage.saveToken(testUid)).called(1);
      verify(
        () => mockSessionStorage.saveUserSession(
          role: 'user',
          name: testName,
          email: testEmail,
        ),
      ).called(1);
    });

    test('successfully authenticates returning user and preserves existing profile & role', () async {
      when(() => mockGoogleSignIn.authenticate())
          .thenAnswer((_) async => mockAccount);
      when(() => mockAccount.authentication).thenReturn(mockAuthTokens);
      when(() => mockAuthTokens.idToken).thenReturn(testIdToken);

      when(() => mockAuth.signInWithCredential(any()))
          .thenAnswer((_) async => mockUserCredential);
      when(() => mockUserCredential.user).thenReturn(mockFbUser);
      when(() => mockFbUser.uid).thenReturn(testUid);
      when(() => mockFbUser.email).thenReturn(testEmail);
      when(() => mockFbUser.displayName).thenReturn(testName);

      when(() => mockFirestore.collection('users')).thenReturn(mockCollection);
      when(() => mockCollection.doc(testUid)).thenReturn(mockDocRef);
      when(() => mockDocRef.get()).thenAnswer((_) async => mockSnapshot);
      when(() => mockSnapshot.exists).thenReturn(true);
      when(() => mockSnapshot.data()).thenReturn({
        'uid': testUid,
        'email': testEmail,
        'full_name': 'Custom Name In DB',
        'role': 'admin',
        'is_active': true,
      });

      final result = await repository.loginWithGoogle();

      expect(result.isSuccess, isTrue);
      final user = result.dataOrNull;
      expect(user, isNotNull);
      expect(user!.email, equals(testEmail));
      expect(user.fullName, equals('Custom Name In DB'));
      expect(user.role, equals('admin'));
      expect(user.isActive, isTrue);

      // Verify no overwrite on existing doc
      verifyNever(() => mockDocRef.set(any()));
      verify(() => mockSessionStorage.saveToken(testUid)).called(1);
      verify(
        () => mockSessionStorage.saveUserSession(
          role: 'admin',
          name: 'Custom Name In DB',
          email: testEmail,
        ),
      ).called(1);
    });

    test(
      'returns ACCOUNT_DEACTIVATED failure if account is marked is_active: false',
      () async {
        when(() => mockGoogleSignIn.authenticate())
            .thenAnswer((_) async => mockAccount);
        when(() => mockAccount.authentication).thenReturn(mockAuthTokens);
        when(() => mockAuthTokens.idToken).thenReturn(testIdToken);

        when(() => mockAuth.signInWithCredential(any()))
            .thenAnswer((_) async => mockUserCredential);
        when(() => mockUserCredential.user).thenReturn(mockFbUser);
        when(() => mockFbUser.uid).thenReturn(testUid);
        when(() => mockFbUser.email).thenReturn(testEmail);
        when(() => mockFbUser.displayName).thenReturn(testName);

        when(() => mockFirestore.collection('users'))
            .thenReturn(mockCollection);
        when(() => mockCollection.doc(testUid)).thenReturn(mockDocRef);
        when(() => mockDocRef.get()).thenAnswer((_) async => mockSnapshot);
        when(() => mockSnapshot.exists).thenReturn(true);
        when(() => mockSnapshot.data()).thenReturn({
          'uid': testUid,
          'email': testEmail,
          'role': 'user',
          'is_active': false,
        });

        final result = await repository.loginWithGoogle();

        expect(result.isFailure, isTrue);
        expect(
          result.failureOrNull,
          isA<AuthFailure>().having(
            (f) => f.code,
            'code',
            equals('ACCOUNT_DEACTIVATED'),
          ),
        );

        // Verify sign out cleanup triggered
        verify(() => mockAuth.signOut()).called(1);
        verify(() => mockGoogleSignIn.signOut()).called(1);
      },
    );

    test(
      'returns Success(null) when user cancels account picker (cancellation handling)',
      () async {
        when(() => mockGoogleSignIn.authenticate()).thenThrow(
          const GoogleSignInException(
            code: GoogleSignInExceptionCode.canceled,
            description: 'User canceled dialog',
          ),
        );

        final result = await repository.loginWithGoogle();
        expect(result.isSuccess, isTrue);
        expect(result.dataOrNull, isNull);
        verifyNever(() => mockAuth.signInWithCredential(any()));
      },
    );

    test(
      'returns GOOGLE_CONFIG_ERROR failure when clientConfigurationError occurs',
      () async {
        when(() => mockGoogleSignIn.authenticate()).thenThrow(
          const GoogleSignInException(
            code: GoogleSignInExceptionCode.clientConfigurationError,
            description: 'SHA-1 missing',
          ),
        );

        final result = await repository.loginWithGoogle();
        expect(result.isFailure, isTrue);
        expect(
          result.failureOrNull,
          isA<ServerFailure>().having(
            (f) => f.code,
            'code',
            equals('GOOGLE_CONFIG_ERROR'),
          ),
        );
      },
    );

    test(
      'returns MISSING_ID_TOKEN failure when authentication tokens lack idToken',
      () async {
        when(() => mockGoogleSignIn.authenticate())
            .thenAnswer((_) async => mockAccount);
        when(() => mockAccount.authentication).thenReturn(mockAuthTokens);
        when(() => mockAuthTokens.idToken).thenReturn(null);

        final result = await repository.loginWithGoogle();
        expect(result.isFailure, isTrue);
        expect(
          result.failureOrNull,
          isA<AuthFailure>().having(
            (f) => f.code,
            'code',
            equals('MISSING_ID_TOKEN'),
          ),
        );
      },
    );

    test('handles account-exists-with-different-credential cleanly', () async {
      when(() => mockGoogleSignIn.authenticate())
          .thenAnswer((_) async => mockAccount);
      when(() => mockAccount.authentication).thenReturn(mockAuthTokens);
      when(() => mockAuthTokens.idToken).thenReturn(testIdToken);

      when(() => mockAuth.signInWithCredential(any())).thenThrow(
        fb.FirebaseAuthException(
          code: 'account-exists-with-different-credential',
          message: 'Account exists',
        ),
      );

      final result = await repository.loginWithGoogle();
      expect(result.isFailure, isTrue);
      expect(
        result.failureOrNull,
        isA<AuthFailure>().having(
          (f) => f.code,
          'code',
          equals('ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL'),
        ),
      );
    });

    test('handles network-request-failed cleanly', () async {
      when(() => mockGoogleSignIn.authenticate())
          .thenAnswer((_) async => mockAccount);
      when(() => mockAccount.authentication).thenReturn(mockAuthTokens);
      when(() => mockAuthTokens.idToken).thenReturn(testIdToken);

      when(() => mockAuth.signInWithCredential(any())).thenThrow(
        fb.FirebaseAuthException(
          code: 'network-request-failed',
          message: 'Connection timed out',
        ),
      );

      final result = await repository.loginWithGoogle();
      expect(result.isFailure, isTrue);
      expect(
        result.failureOrNull,
        isA<NetworkFailure>().having(
          (f) => f.code,
          'code',
          equals('NETWORK_ERROR'),
        ),
      );
    });

    test('logout signs out both Firebase Auth and GoogleSignIn', () async {
      final result = await repository.logout();

      expect(result.isSuccess, isTrue);
      verify(() => mockAuth.signOut()).called(1);
      verify(() => mockGoogleSignIn.signOut()).called(1);
      verify(() => mockSessionStorage.clearToken()).called(1);
    });
  });

  group('AuthProvider.loginWithGoogle()', () {
    test('updates state and user upon successful Google login', () async {
      when(() => mockGoogleSignIn.authenticate())
          .thenAnswer((_) async => mockAccount);
      when(() => mockAccount.authentication).thenReturn(mockAuthTokens);
      when(() => mockAuthTokens.idToken).thenReturn('valid_token');
      when(() => mockAuth.signInWithCredential(any()))
          .thenAnswer((_) async => mockUserCredential);
      when(() => mockUserCredential.user).thenReturn(mockFbUser);
      when(() => mockFbUser.uid).thenReturn('uid999');
      when(() => mockFbUser.email).thenReturn('test@domain.com');
      when(() => mockFbUser.displayName).thenReturn('Test User');
      when(() => mockFirestore.collection('users')).thenReturn(mockCollection);
      when(() => mockCollection.doc('uid999')).thenReturn(mockDocRef);
      when(() => mockDocRef.get()).thenAnswer((_) async => mockSnapshot);
      when(() => mockSnapshot.exists).thenReturn(true);
      when(() => mockSnapshot.data()).thenReturn({
        'uid': 'uid999',
        'email': 'test@domain.com',
        'full_name': 'Test User',
        'role': 'user',
        'is_active': true,
      });

      expect(provider.isGoogleLoading, isFalse);
      expect(provider.isLoading, isFalse);

      final user = await provider.loginWithGoogle();

      expect(user, isNotNull);
      expect(provider.isLoggedIn, isTrue);
      expect(provider.currentUser?.email, equals('test@domain.com'));
      expect(provider.isGoogleLoading, isFalse);
      expect(provider.isLoading, isFalse);
      expect(provider.errorMessage, isNull);
    });

    test('resets loading and does not set error on cancellation', () async {
      when(() => mockGoogleSignIn.authenticate()).thenThrow(
        const GoogleSignInException(code: GoogleSignInExceptionCode.canceled),
      );

      final user = await provider.loginWithGoogle();

      expect(user, isNull);
      expect(provider.isLoggedIn, isFalse);
      expect(provider.isGoogleLoading, isFalse);
      expect(provider.errorMessage, isNull);
    });

    test('sets friendly error message on failure', () async {
      when(() => mockGoogleSignIn.authenticate()).thenThrow(
        const GoogleSignInException(
          code: GoogleSignInExceptionCode.clientConfigurationError,
        ),
      );

      final user = await provider.loginWithGoogle();

      expect(user, isNull);
      expect(provider.isLoggedIn, isFalse);
      expect(provider.isGoogleLoading, isFalse);
      expect(provider.errorMessage, isNotNull);
      expect(provider.errorMessage, contains('Google Sign-In tidak valid'));
    });
  });
}
