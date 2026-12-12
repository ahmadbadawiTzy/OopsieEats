import 'dart:io';
import 'dart:typed_data';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:image/image.dart' as img;
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/features/account_deletion/data/datasources/remote/account_deletion_remote_datasource.dart';
import 'package:oopsieeats/features/account_deletion/data/repositories/account_deletion_repository_impl.dart';
import 'package:oopsieeats/features/account_deletion/presentation/pages/delete_account_screen.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart'
    as domain;
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:oopsieeats/features/food_scanning/presentation/providers/scan_flow_provider.dart';
import 'package:oopsieeats/features/meal_history/presentation/providers/meal_history_provider.dart';
import 'package:oopsieeats/features/profile/data/datasources/remote/profile_firestore_datasource.dart';
import 'package:oopsieeats/features/profile/data/repositories/profile_repository_impl.dart';
import 'package:oopsieeats/features/profile/presentation/providers/profile_provider.dart';
import 'package:oopsieeats/features/settings/presentation/pages/account_settings_screen.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';
import 'package:oopsieeats/infrastructure/supabase/supabase_storage_service.dart';
import 'package:provider/provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class MockSessionStorage extends Mock implements SessionStorage {}

class MockGoogleSignIn extends Mock implements GoogleSignIn {}

class MockFirebaseAuth extends Mock implements fb.FirebaseAuth {}

class MockUser extends Mock implements fb.User {}

class MockUserMetadata extends Mock implements fb.UserMetadata {}

class MockFirebaseFirestore extends Mock implements FirebaseFirestore {}

// ignore: subtype_of_sealed_class
class MockCollectionReference<T extends Object?> extends Mock
    implements CollectionReference<T> {}

// ignore: subtype_of_sealed_class
class MockDocumentReference<T extends Object?> extends Mock
    implements DocumentReference<T> {}

// ignore: subtype_of_sealed_class
class MockDocumentSnapshot<T extends Object?> extends Mock
    implements DocumentSnapshot<T> {}

// ignore: subtype_of_sealed_class
class MockQuerySnapshot<T extends Object?> extends Mock
    implements QuerySnapshot<T> {}

class MockSupabaseClient extends Mock implements SupabaseClient {}

class MockSupabaseStorageService extends Mock
    implements SupabaseStorageService {}

class MockAuthProvider extends Mock implements AuthProvider {}

class MockProfileProvider extends Mock implements ProfileProvider {}

class MockMealHistoryProvider extends Mock implements MealHistoryProvider {}

class MockDashboardProvider extends Mock implements DashboardProvider {}

class MockScanFlowProvider extends Mock implements ScanFlowProvider {}

void main() {
  setUpAll(() {
    registerFallbackValue(Uint8List(0));
    registerFallbackValue(SetOptions(merge: true));
  });

  group('Profile Photo Validation, Error Handling & Safe Replacement', () {
    test('isSupportedImageFormat accepts valid JPEG/PNG and rejects text/corrupt bytes', () {
      final pngBytes = Uint8List.fromList(
        img.encodePng(img.Image(width: 4, height: 4)),
      );
      final jpgBytes = Uint8List.fromList(
        img.encodeJpg(img.Image(width: 4, height: 4)),
      );
      final invalidBytes = Uint8List.fromList('NOT_AN_IMAGE_PAYLOAD'.codeUnits);

      expect(SupabaseStorageService.isSupportedImageFormat(pngBytes), isTrue);
      expect(SupabaseStorageService.isSupportedImageFormat(jpgBytes), isTrue);
      expect(SupabaseStorageService.isSupportedImageFormat(invalidBytes), isFalse);
      expect(SupabaseStorageService.isSupportedImageFormat(Uint8List(0)), isFalse);
    });

    test('uploadProfilePhoto rejects unsupported format and oversized (>5MB) files', () async {
      final storage = SupabaseStorageService(client: MockSupabaseClient());
      final invalidBytes = Uint8List.fromList('NOT_AN_IMAGE'.codeUnits);
      final oversizedBytes = Uint8List(5 * 1024 * 1024 + 10);

      await expectLater(
        () => storage.uploadProfilePhoto(
          userId: 'uid_valid_123',
          imageBytes: invalidBytes,
        ),
        throwsA(isA<FormatException>()),
      );

      await expectLater(
        () => storage.uploadProfilePhoto(
          userId: 'uid_valid_123',
          imageBytes: oversizedBytes,
        ),
        throwsA(isA<FormatException>()),
      );
    });

    test('ProfileRepositoryImpl.updateProfilePhoto maps network/offline error and preserves old photo', () async {
      final mockSession = MockSessionStorage();
      final mockAuth = MockFirebaseAuth();
      final mockUser = MockUser();
      final mockFirestore = MockFirebaseFirestore();
      final mockUsersCol = MockCollectionReference<Map<String, dynamic>>();
      final mockUserDoc = MockDocumentReference<Map<String, dynamic>>();
      final mockDocSnap = MockDocumentSnapshot<Map<String, dynamic>>();
      final mockStorage = MockSupabaseStorageService();

      when(() => mockAuth.currentUser).thenReturn(mockUser);
      when(() => mockUser.uid).thenReturn('uid_123');
      when(() => mockFirestore.collection('users')).thenReturn(mockUsersCol);
      when(() => mockUsersCol.doc('uid_123')).thenReturn(mockUserDoc);
      when(() => mockUserDoc.get()).thenAnswer((_) async => mockDocSnap);
      when(() => mockDocSnap.exists).thenReturn(true);
      when(() => mockDocSnap.data()).thenReturn({
        'photo_path': 'uid_123/profile/profile_old.jpg',
      });
      when(
        () => mockStorage.uploadProfilePhoto(
          userId: 'uid_123',
          imageBytes: any(named: 'imageBytes'),
        ),
      ).thenThrow(const SocketException('No route to host'));

      final repo = ProfileRepositoryImpl(
        firestoreDataSource: ProfileFirestoreDataSource(
          FirebaseService(auth: mockAuth, firestore: mockFirestore),
        ),
        sessionStorage: mockSession,
        storageGateway: mockStorage,
      );

      final result = await repo.updateProfilePhoto(
        Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0]),
      );

      expect(
        result,
        isA<Err<domain.User>>().having(
          (e) => e.failure,
          'failure',
          isA<NetworkFailure>().having((f) => f.code, 'code', 'NETWORK_ERROR'),
        ),
      );

      // Old photo MUST NOT be deleted when new upload fails
      verifyNever(() => mockStorage.deleteProfilePhoto(any()));
    });

    test('ProfileRepositoryImpl.updateProfilePhoto maps StateError (session/config) cleanly', () async {
      final mockSession = MockSessionStorage();
      final mockAuth = MockFirebaseAuth();
      final mockUser = MockUser();
      final mockFirestore = MockFirebaseFirestore();
      final mockUsersCol = MockCollectionReference<Map<String, dynamic>>();
      final mockUserDoc = MockDocumentReference<Map<String, dynamic>>();
      final mockDocSnap = MockDocumentSnapshot<Map<String, dynamic>>();
      final mockStorage = MockSupabaseStorageService();

      when(() => mockAuth.currentUser).thenReturn(mockUser);
      when(() => mockUser.uid).thenReturn('uid_123');
      when(() => mockFirestore.collection('users')).thenReturn(mockUsersCol);
      when(() => mockUsersCol.doc('uid_123')).thenReturn(mockUserDoc);
      when(() => mockUserDoc.get()).thenAnswer((_) async => mockDocSnap);
      when(() => mockDocSnap.exists).thenReturn(true);
      when(() => mockDocSnap.data()).thenReturn({});
      when(
        () => mockStorage.uploadProfilePhoto(
          userId: 'uid_123',
          imageBytes: any(named: 'imageBytes'),
        ),
      ).thenThrow(StateError('Sesi autentikasi Firebase tidak aktif.'));

      final repo = ProfileRepositoryImpl(
        firestoreDataSource: ProfileFirestoreDataSource(
          FirebaseService(auth: mockAuth, firestore: mockFirestore),
        ),
        sessionStorage: mockSession,
        storageGateway: mockStorage,
      );

      final result = await repo.updateProfilePhoto(
        Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0]),
      );

      expect(
        result,
        isA<Err<domain.User>>().having(
          (e) => e.failure,
          'failure',
          isA<AuthFailure>().having((f) => f.code, 'code', 'UNAUTHORIZED'),
        ),
      );
    });
  });

  group('Account Deletion Firestore-First & Idempotency Tests', () {
    test('aborts account deletion without deleting Auth user if storage cleanup fails', () async {
      final mockSession = MockSessionStorage();
      final mockGoogleSignIn = MockGoogleSignIn();
      final mockAuth = MockFirebaseAuth();
      final mockUser = MockUser();
      final mockMeta = MockUserMetadata();
      final mockFirestore = MockFirebaseFirestore();
      final mockUsersCol = MockCollectionReference<Map<String, dynamic>>();
      final mockUserDoc = MockDocumentReference<Map<String, dynamic>>();
      final mockMealsCol = MockCollectionReference<Map<String, dynamic>>();
      final mockMealsSnap = MockQuerySnapshot<Map<String, dynamic>>();
      final mockProfilesCol = MockCollectionReference<Map<String, dynamic>>();
      final mockProfileDoc = MockDocumentReference<Map<String, dynamic>>();
      final mockStorage = MockSupabaseStorageService();

      when(() => mockAuth.currentUser).thenReturn(mockUser);
      when(() => mockUser.uid).thenReturn('uid_del_1');
      when(() => mockUser.providerData).thenReturn([]);
      when(() => mockUser.metadata).thenReturn(mockMeta);
      when(() => mockMeta.lastSignInTime)
          .thenReturn(DateTime.now().subtract(const Duration(minutes: 1)));
      when(() => mockUser.getIdToken(true)).thenAnswer((_) async => 'token');

      when(() => mockFirestore.collection('users')).thenReturn(mockUsersCol);
      when(() => mockUsersCol.doc('uid_del_1')).thenReturn(mockUserDoc);
      when(() => mockUserDoc.collection('meals')).thenReturn(mockMealsCol);
      when(() => mockMealsCol.limit(any())).thenReturn(mockMealsCol);
      when(() => mockMealsCol.get()).thenAnswer((_) async => mockMealsSnap);
      when(() => mockMealsSnap.docs).thenReturn([]);
      when(() => mockUserDoc.delete()).thenAnswer((_) async {});
      when(() => mockFirestore.collection('profiles')).thenReturn(mockProfilesCol);
      when(() => mockProfilesCol.doc('uid_del_1')).thenReturn(mockProfileDoc);
      when(() => mockProfileDoc.delete()).thenAnswer((_) async {});

      when(() => mockStorage.canUseAccountEdgeFunction).thenReturn(false);
      when(() => mockStorage.deleteUserFoodImages('uid_del_1'))
          .thenThrow(const SocketException('Offline'));

      final repo = AccountDeletionRepositoryImpl(
        AccountDeletionRemoteDataSource(
          firebase: FirebaseService(auth: mockAuth, firestore: mockFirestore),
          sessionStorage: mockSession,
          googleSignIn: mockGoogleSignIn,
          storageGateway: mockStorage,
        ),
      );

      final result = await repo.deleteAccount();

      expect(
        result,
        isA<Err<void>>().having(
          (e) => e.failure,
          'failure',
          isA<NetworkFailure>().having((f) => f.code, 'code', 'NETWORK_ERROR'),
        ),
      );

      verifyNever(() => mockUser.delete());
    });

    test('retry succeeds idempotently when Firestore user doc is already not-found', () async {
      final mockSession = MockSessionStorage();
      final mockGoogleSignIn = MockGoogleSignIn();
      final mockAuth = MockFirebaseAuth();
      final mockUser = MockUser();
      final mockMeta = MockUserMetadata();
      final mockFirestore = MockFirebaseFirestore();
      final mockUsersCol = MockCollectionReference<Map<String, dynamic>>();
      final mockUserDoc = MockDocumentReference<Map<String, dynamic>>();
      final mockMealsCol = MockCollectionReference<Map<String, dynamic>>();
      final mockMealsSnap = MockQuerySnapshot<Map<String, dynamic>>();
      final mockProfilesCol = MockCollectionReference<Map<String, dynamic>>();
      final mockProfileDoc = MockDocumentReference<Map<String, dynamic>>();
      final mockStorage = MockSupabaseStorageService();

      when(() => mockAuth.currentUser).thenReturn(mockUser);
      when(() => mockUser.uid).thenReturn('uid_retry_1');
      when(() => mockUser.providerData).thenReturn([]);
      when(() => mockUser.metadata).thenReturn(mockMeta);
      when(() => mockMeta.lastSignInTime)
          .thenReturn(DateTime.now().subtract(const Duration(minutes: 1)));
      when(() => mockUser.getIdToken(true)).thenAnswer((_) async => 'token');
      when(() => mockUser.delete()).thenAnswer((_) async {});
      when(() => mockStorage.canUseAccountEdgeFunction).thenReturn(false);
      when(() => mockStorage.deleteUserFoodImages('uid_retry_1'))
          .thenAnswer((_) async {});

      when(() => mockFirestore.collection('users')).thenReturn(mockUsersCol);
      when(() => mockUsersCol.doc('uid_retry_1')).thenReturn(mockUserDoc);
      when(() => mockUserDoc.collection('meals')).thenReturn(mockMealsCol);
      when(() => mockMealsCol.limit(any())).thenReturn(mockMealsCol);
      when(() => mockMealsCol.get()).thenAnswer((_) async => mockMealsSnap);
      when(() => mockMealsSnap.docs).thenReturn([]);
      when(() => mockUserDoc.delete()).thenThrow(
        fb.FirebaseException(plugin: 'cloud_firestore', code: 'not-found'),
      );
      when(() => mockFirestore.collection('profiles')).thenReturn(mockProfilesCol);
      when(() => mockProfilesCol.doc('uid_retry_1')).thenReturn(mockProfileDoc);
      when(() => mockProfileDoc.delete()).thenAnswer((_) async {});
      when(
        () => mockGoogleSignIn.initialize(
          serverClientId: any(named: 'serverClientId'),
        ),
      ).thenAnswer((_) async {});
      when(() => mockGoogleSignIn.signOut()).thenAnswer((_) async {});
      when(() => mockSession.clearLegacyBiometricData()).thenAnswer((_) async {});
      when(() => mockSession.clearToken()).thenAnswer((_) async {});

      final repo = AccountDeletionRepositoryImpl(
        AccountDeletionRemoteDataSource(
          firebase: FirebaseService(auth: mockAuth, firestore: mockFirestore),
          sessionStorage: mockSession,
          googleSignIn: mockGoogleSignIn,
          storageGateway: mockStorage,
        ),
      );
      final result = await repo.deleteAccount();

      expect(result.isSuccess, isTrue);
      verify(() => mockStorage.deleteUserFoodImages('uid_retry_1')).called(1);
      verify(() => mockUser.delete()).called(1);
      verify(() => mockSession.clearToken()).called(1);
    });
  });

  group('AccountSettingsScreen & DeleteAccountScreen Widget Tests', () {
    Widget buildApp({
      required MockAuthProvider mockAuth,
      required MockProfileProvider mockProfile,
      required MockMealHistoryProvider mockMeals,
      required MockDashboardProvider mockDash,
      required MockScanFlowProvider mockScan,
      required Widget home,
    }) {
      return MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthProvider>.value(value: mockAuth),
          ChangeNotifierProvider<ProfileProvider>.value(value: mockProfile),
          ChangeNotifierProvider<MealHistoryProvider>.value(value: mockMeals),
          ChangeNotifierProvider<DashboardProvider>.value(value: mockDash),
          ChangeNotifierProvider<ScanFlowProvider>.value(value: mockScan),
        ],
        child: MaterialApp(
          home: home,
          routes: {
            AppRoutes.deleteAccount: (_) => const DeleteAccountScreen(),
            AppRoutes.login: (_) => const Scaffold(body: Text('LOGIN_PAGE')),
          },
        ),
      );
    }

    testWidgets('AccountSettingsScreen navigates to DeleteAccountScreen', (tester) async {
      final mockAuth = MockAuthProvider();
      final mockProfile = MockProfileProvider();
      when(() => mockAuth.currentUser).thenReturn(null);
      when(() => mockAuth.hasGoogleProvider).thenReturn(false);
      when(() => mockAuth.hasPasswordProvider).thenReturn(true);
      when(() => mockProfile.user).thenReturn(null);

      await tester.pumpWidget(
        buildApp(
          mockAuth: mockAuth,
          mockProfile: mockProfile,
          mockMeals: MockMealHistoryProvider(),
          mockDash: MockDashboardProvider(),
          mockScan: MockScanFlowProvider(),
          home: const AccountSettingsScreen(),
        ),
      );

      expect(find.text('Pengaturan Akun'), findsOneWidget);
      await tester.tap(find.text('Lanjutkan ke Penghapusan Akun'));
      await tester.pumpAndSettle();

      expect(find.text('Hapus Akun Secara Permanen'), findsOneWidget);
    });

    testWidgets('DeleteAccountScreen requires explicit checkbox + HAPUS text and redirects on confirm', (tester) async {
      final mockAuth = MockAuthProvider();
      final mockProfile = MockProfileProvider();
      final mockMeals = MockMealHistoryProvider();
      final mockDash = MockDashboardProvider();
      final mockScan = MockScanFlowProvider();

      when(() => mockAuth.deleteAccount()).thenAnswer((_) async => true);
      when(() => mockAuth.errorCode).thenReturn(null);
      when(() => mockAuth.errorMessage).thenReturn(null);
      when(() => mockProfile.clear()).thenReturn(null);
      when(() => mockMeals.clear()).thenReturn(null);
      when(() => mockDash.clear()).thenReturn(null);
      when(() => mockScan.reset()).thenReturn(null);

      await tester.pumpWidget(
        buildApp(
          mockAuth: mockAuth,
          mockProfile: mockProfile,
          mockMeals: mockMeals,
          mockDash: mockDash,
          mockScan: mockScan,
          home: const DeleteAccountScreen(),
        ),
      );

      // Tapping delete before confirming should NOT call deleteAccount
      await tester.ensureVisible(find.text('Hapus Akun Secara Permanen'));
      await tester.tap(find.text('Hapus Akun Secara Permanen'));
      await tester.pump();
      verifyNever(() => mockAuth.deleteAccount());

      // Check the agreement checkbox and type HAPUS
      await tester.ensureVisible(find.byType(Checkbox));
      await tester.tap(find.byType(Checkbox));
      await tester.pump();

      await tester.enterText(find.byType(TextField), 'HAPUS');
      await tester.pump();

      await tester.ensureVisible(find.text('Hapus Akun Secara Permanen'));
      await tester.tap(find.text('Hapus Akun Secara Permanen'));
      await tester.pumpAndSettle();

      verify(() => mockAuth.deleteAccount()).called(1);
      verify(() => mockProfile.clear()).called(1);
      verify(() => mockMeals.clear()).called(1);
      verify(() => mockDash.clear()).called(1);
      verify(() => mockScan.reset()).called(1);
      expect(find.text('LOGIN_PAGE'), findsOneWidget);
    });
  });
}
