import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/core/theme.dart';
import 'package:oopsieeats/features/account_deletion/data/datasources/remote/account_deletion_remote_datasource.dart';
import 'package:oopsieeats/features/account_deletion/data/repositories/account_deletion_repository_impl.dart';
import 'package:oopsieeats/features/account_deletion/domain/repositories/account_deletion_repository_contract.dart';
import 'package:oopsieeats/features/account_deletion/presentation/pages/delete_account_screen.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/dashboard/domain/repositories/dashboard_repository_contract.dart';
import 'package:oopsieeats/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:oopsieeats/features/food_scanning/presentation/providers/scan_flow_provider.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';
import 'package:oopsieeats/features/meal_history/presentation/providers/meal_history_provider.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';
import 'package:oopsieeats/features/profile/domain/repositories/profile_repository_contract.dart';
import 'package:oopsieeats/features/profile/presentation/pages/profile_screen.dart';
import 'package:oopsieeats/features/profile/presentation/providers/profile_provider.dart';
import 'package:oopsieeats/features/settings/presentation/pages/account_settings_screen.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';
import 'package:oopsieeats/shared/neo/neo_button.dart';

// --- Mocks ---
class MockSessionStorage extends Mock implements SessionStorage {}

class MockGoogleSignIn extends Mock implements GoogleSignIn {}

class MockFirebaseAuth extends Mock implements fb.FirebaseAuth {}

class MockFirebaseFirestore extends Mock implements FirebaseFirestore {}

class MockUser extends Mock implements fb.User {}

class MockUserMetadata extends Mock implements fb.UserMetadata {}

class MockAuthCredential extends Mock implements fb.AuthCredential {}

// ignore: subtype_of_sealed_class
class MockCollectionReference<T extends Object?> extends Mock
    implements CollectionReference<T> {}

// ignore: subtype_of_sealed_class
class MockDocumentReference<T extends Object?> extends Mock
    implements DocumentReference<T> {}

// ignore: subtype_of_sealed_class
class MockQuerySnapshot<T extends Object?> extends Mock
    implements QuerySnapshot<T> {}

// ignore: subtype_of_sealed_class
class MockQueryDocumentSnapshot<T extends Object?> extends Mock
    implements QueryDocumentSnapshot<T> {}

class MockWriteBatch extends Mock implements WriteBatch {}

class MockAuthRepository extends Mock implements IAuthRepository {}

class MockAccountDeletionRepository extends Mock
    implements IAccountDeletionRepository {}

class MockProfileRepository extends Mock implements IProfileRepository {}

class MockMealRepository extends Mock implements IMealRepository {}

class MockDashboardRepository extends Mock implements IDashboardRepository {}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('id_ID', null);
    registerFallbackValue(MockAuthCredential());
    registerFallbackValue(MockDocumentReference<Map<String, dynamic>>());
  });

  group('AccountDeletionRepositoryImpl.deleteAccount Unit Tests', () {
    late MockSessionStorage mockSessionStorage;
    late MockGoogleSignIn mockGoogleSignIn;
    late MockFirebaseAuth mockAuth;
    late MockFirebaseFirestore mockFirestore;
    late MockUser mockUser;
    late MockUserMetadata mockMetadata;
    late MockCollectionReference<Map<String, dynamic>> mockUsersCollection;
    late MockDocumentReference<Map<String, dynamic>> mockUserDoc;
    late MockCollectionReference<Map<String, dynamic>> mockMealsCollection;
    late MockCollectionReference<Map<String, dynamic>> mockProfilesCollection;
    late MockDocumentReference<Map<String, dynamic>> mockProfileDoc;
    late MockQuerySnapshot<Map<String, dynamic>> mockMealsSnapshot;
    late MockWriteBatch mockWriteBatch;
    late AccountDeletionRepositoryImpl accountDeletionRepository;

    const testUid = 'user_abc_123';
    const testEmail = 'user@example.com';

    setUp(() {
      mockSessionStorage = MockSessionStorage();
      mockGoogleSignIn = MockGoogleSignIn();
      mockAuth = MockFirebaseAuth();
      mockFirestore = MockFirebaseFirestore();
      mockUser = MockUser();
      mockMetadata = MockUserMetadata();
      mockUsersCollection = MockCollectionReference<Map<String, dynamic>>();
      mockUserDoc = MockDocumentReference<Map<String, dynamic>>();
      mockMealsCollection = MockCollectionReference<Map<String, dynamic>>();
      mockProfilesCollection = MockCollectionReference<Map<String, dynamic>>();
      mockProfileDoc = MockDocumentReference<Map<String, dynamic>>();
      mockMealsSnapshot = MockQuerySnapshot<Map<String, dynamic>>();
      mockWriteBatch = MockWriteBatch();

      when(() => mockSessionStorage.clearToken()).thenAnswer((_) async {});
      when(
        () => mockSessionStorage.clearLegacyBiometricData(),
      ).thenAnswer((_) async {});
      when(
        () => mockGoogleSignIn.initialize(
          serverClientId: any(named: 'serverClientId'),
        ),
      ).thenAnswer((_) async {});
      when(() => mockGoogleSignIn.signOut()).thenAnswer((_) async {});

      when(() => mockUser.uid).thenReturn(testUid);
      when(() => mockUser.email).thenReturn(testEmail);
      when(() => mockUser.metadata).thenReturn(mockMetadata);
      when(() => mockUser.getIdToken(any())).thenAnswer((_) async => 'token');
      when(() => mockUser.delete()).thenAnswer((_) async {});
      when(() => mockUser.providerData).thenReturn([]);

      when(() => mockAuth.currentUser).thenReturn(mockUser);

      when(
        () => mockFirestore.collection('users'),
      ).thenReturn(mockUsersCollection);
      when(
        () => mockFirestore.collection('profiles'),
      ).thenReturn(mockProfilesCollection);
      when(() => mockUsersCollection.doc(testUid)).thenReturn(mockUserDoc);
      when(
        () => mockProfilesCollection.doc(testUid),
      ).thenReturn(mockProfileDoc);
      when(
        () => mockUserDoc.collection('meals'),
      ).thenReturn(mockMealsCollection);

      when(
        () => mockMealsCollection.limit(any()),
      ).thenReturn(mockMealsCollection);
      when(
        () => mockMealsCollection.get(),
      ).thenAnswer((_) async => mockMealsSnapshot);
      when(() => mockMealsSnapshot.docs).thenReturn([]);
      when(() => mockUserDoc.delete()).thenAnswer((_) async {});
      when(() => mockProfileDoc.delete()).thenAnswer((_) async {});

      when(() => mockFirestore.batch()).thenReturn(mockWriteBatch);
      when(() => mockWriteBatch.commit()).thenAnswer((_) async {});

      final dataSource = AccountDeletionRemoteDataSource(
        firebase: FirebaseService(auth: mockAuth, firestore: mockFirestore),
        sessionStorage: mockSessionStorage,
        googleSignIn: mockGoogleSignIn,
      );
      accountDeletionRepository = AccountDeletionRepositoryImpl(dataSource);
    });

    test(
      'deletes account and cleans data when session is fresh (< 3 mins)',
      () async {
        // Last sign in: 1 minute ago
        when(
          () => mockMetadata.lastSignInTime,
        ).thenReturn(DateTime.now().subtract(const Duration(minutes: 1)));

        final mockMealDoc = MockQueryDocumentSnapshot<Map<String, dynamic>>();
        final mockMealDocRef = MockDocumentReference<Map<String, dynamic>>();
        when(() => mockMealDoc.reference).thenReturn(mockMealDocRef);
        when(() => mockMealsSnapshot.docs).thenReturn([mockMealDoc]);
        // ignore: void_checks
        when(() => mockWriteBatch.delete(mockMealDocRef)).thenReturn(null);

        final result = await accountDeletionRepository.deleteAccount();

        expect(result.isSuccess, isTrue);
        // Verify meals deleted in paginated batch
        verify(() => mockMealsCollection.limit(450)).called(1);
        verify(() => mockWriteBatch.delete(mockMealDocRef)).called(1);
        verify(() => mockWriteBatch.commit()).called(1);
        // Verify user document deleted
        verify(() => mockUserDoc.delete()).called(1);
        // Verify auth user deleted
        verify(() => mockUser.delete()).called(1);
        // Verify token cleared
        verify(() => mockSessionStorage.clearToken()).called(1);
      },
    );

    test(
      'returns REQUIRES_RECENT_LOGIN failure and preserves data if session > 3 mins without password',
      () async {
        // Last sign in: 10 minutes ago
        when(
          () => mockMetadata.lastSignInTime,
        ).thenReturn(DateTime.now().subtract(const Duration(minutes: 10)));

        final result = await accountDeletionRepository.deleteAccount();

        expect(
          result,
          isA<Err<void>>().having(
            (e) => e.failure,
            'failure',
            isA<AuthFailure>().having(
              (f) => f.code,
              'code',
              'REQUIRES_RECENT_LOGIN',
            ),
          ),
        );

        // Verify NO data was deleted
        verifyNever(() => mockUserDoc.delete());
        verifyNever(() => mockUser.delete());
        // Verify local token was NOT prematurely wiped
        verifyNever(() => mockSessionStorage.clearToken());
      },
    );

    test(
      'returns REQUIRES_RECENT_LOGIN failure when device clock is skewed in the past relative to lastSignInTime',
      () async {
        // Future lastSignInTime (clock skew attack)
        when(
          () => mockMetadata.lastSignInTime,
        ).thenReturn(DateTime.now().add(const Duration(minutes: 5)));

        final result = await accountDeletionRepository.deleteAccount();

        expect(
          result,
          isA<Err<void>>().having(
            (e) => e.failure,
            'failure',
            isA<AuthFailure>().having(
              (f) => f.code,
              'code',
              'REQUIRES_RECENT_LOGIN',
            ),
          ),
        );

        verifyNever(() => mockUserDoc.delete());
        verifyNever(() => mockUser.delete());
      },
    );

    test(
      'reauthenticates and deletes data when password is provided',
      () async {
        when(
          () => mockUser.reauthenticateWithCredential(any()),
        ).thenAnswer((_) async => MockUserCredential());

        final result = await accountDeletionRepository.deleteAccount(
          password: 'MyValidPassword123!',
        );

        expect(result.isSuccess, isTrue);
        verify(() => mockUser.reauthenticateWithCredential(any())).called(1);
        verify(() => mockUserDoc.delete()).called(1);
        verify(() => mockUser.delete()).called(1);
        verify(() => mockSessionStorage.clearToken()).called(1);
      },
    );

    test(
      'returns WRONG_PASSWORD failure and preserves data if reauthentication fails',
      () async {
        when(
          () => mockUser.reauthenticateWithCredential(any()),
        ).thenThrow(fb.FirebaseAuthException(code: 'wrong-password'));

        final result = await accountDeletionRepository.deleteAccount(
          password: 'WrongPassword',
        );

        expect(
          result,
          isA<Err<void>>().having(
            (e) => e.failure,
            'failure',
            isA<AuthFailure>().having((f) => f.code, 'code', 'WRONG_PASSWORD'),
          ),
        );

        verifyNever(() => mockUserDoc.delete());
        verifyNever(() => mockUser.delete());
        verifyNever(() => mockSessionStorage.clearToken());
      },
    );

    test(
      'aborts without deleting auth user if Firestore cleanup fails',
      () async {
        when(() => mockMetadata.lastSignInTime).thenReturn(DateTime.now());
        when(
          () => mockUserDoc.delete(),
        ).thenThrow(Exception('Firestore error'));

        final result = await accountDeletionRepository.deleteAccount();

        expect(
          result,
          isA<Err<void>>().having(
            (e) => e.failure,
            'failure',
            isA<ServerFailure>().having(
              (f) => f.code,
              'code',
              'FIRESTORE_CLEANUP_FAILED',
            ),
          ),
        );

        verifyNever(() => mockUser.delete());
        verifyNever(() => mockSessionStorage.clearToken());
      },
    );
  });

  group('AuthProvider.deleteAccount Unit Tests', () {
    late MockAuthRepository mockAuthRepository;
    late MockAccountDeletionRepository mockAccountDeletionRepository;
    late AuthProvider authProvider;

    setUp(() {
      mockAuthRepository = MockAuthRepository();
      mockAccountDeletionRepository = MockAccountDeletionRepository();
      authProvider = AuthProvider(
        mockAuthRepository,
        accountDeletionRepository: mockAccountDeletionRepository,
      );
    });

    test('returns true and resets user state on success', () async {
      when(
        () => mockAccountDeletionRepository.deleteAccount(
          password: any(named: 'password'),
          useGoogleReauth: any(named: 'useGoogleReauth'),
        ),
      ).thenAnswer((_) async => const Success(null));

      final result = await authProvider.deleteAccount();

      expect(result, isTrue);
      expect(authProvider.isLoggedIn, isFalse);
      expect(authProvider.currentUser, isNull);
      expect(authProvider.errorMessage, isNull);
      expect(authProvider.errorCode, isNull);
    });

    test(
      'returns false and records errorCode on REQUIRES_RECENT_LOGIN',
      () async {
        when(
          () => mockAccountDeletionRepository.deleteAccount(
            password: any(named: 'password'),
            useGoogleReauth: any(named: 'useGoogleReauth'),
          ),
        ).thenAnswer(
          (_) async => const Err(
            AuthFailure(
              statusCode: 401,
              code: 'REQUIRES_RECENT_LOGIN',
              message: 'Masukkan kata sandi.',
            ),
          ),
        );

        final result = await authProvider.deleteAccount();

        expect(result, isFalse);
        expect(authProvider.errorCode, 'REQUIRES_RECENT_LOGIN');
        expect(authProvider.errorMessage, 'Masukkan kata sandi.');
      },
    );
  });

  group('ProfileScreen Account Deletion Widget Tests', () {
    late MockAuthRepository mockAuthRepo;
    late MockAccountDeletionRepository mockAccountDeletionRepo;
    late MockProfileRepository mockProfileRepo;
    late MockMealRepository mockMealRepo;
    late MockDashboardRepository mockDashboardRepo;
    late AuthProvider authProvider;
    late ProfileProvider profileProvider;
    late MealHistoryProvider mealHistoryProvider;
    late DashboardProvider dashboardProvider;

    final testUser = User(
      id: 1,
      email: 'ahmad@example.com',
      fullName: 'Ahmad Badawi',
      role: 'user',
      isActive: true,
      avatarPreset: 'champion',
      profile: const UserProfile(
        age: 23,
        sex: 'male',
        weightKg: 70,
        heightCm: 175,
        activityLevel: 'moderate',
        goal: 'maintain',
      ),
    );

    setUp(() {
      mockAuthRepo = MockAuthRepository();
      mockAccountDeletionRepo = MockAccountDeletionRepository();
      mockProfileRepo = MockProfileRepository();
      mockMealRepo = MockMealRepository();
      mockDashboardRepo = MockDashboardRepository();

      when(
        () => mockAuthRepo.isLoggedIn(),
      ).thenAnswer((_) async => const Success(true));
      when(() => mockAuthRepo.getRole()).thenAnswer((_) async => 'user');
      when(
        () => mockAuthRepo.getUserName(),
      ).thenAnswer((_) async => 'Ahmad Badawi');
      when(
        () => mockAuthRepo.getUserEmail(),
      ).thenAnswer((_) async => 'ahmad@example.com');
      when(
        () => mockAuthRepo.logout(),
      ).thenAnswer((_) async => const Success(null));
      when(() => mockAuthRepo.getSignInProviders()).thenReturn(['password']);
      when(() => mockAuthRepo.hasPasswordProvider()).thenReturn(true);
      when(() => mockAuthRepo.hasGoogleProvider()).thenReturn(false);
      when(() => mockAuthRepo.getPrimaryProviderId()).thenReturn('password');

      when(
        () => mockProfileRepo.getUser(),
      ).thenAnswer((_) async => Success(testUser));
      when(() => mockProfileRepo.getDailyTarget()).thenAnswer(
        (_) async => const Success(
          DailyTarget(
            caloriesKcal: 2200,
            proteinG: 110,
            carbsG: 275,
            fatG: 73,
            bmrKcal: 1600,
            tdeeKcal: 2200,
          ),
        ),
      );

      when(
        () => mockMealRepo.getMeals(
          dateFrom: any(named: 'dateFrom'),
          dateTo: any(named: 'dateTo'),
          page: any(named: 'page'),
          pageSize: any(named: 'pageSize'),
        ),
      ).thenAnswer((_) async => const Success([]));

      authProvider = AuthProvider(
        mockAuthRepo,
        accountDeletionRepository: mockAccountDeletionRepo,
      );
      profileProvider = ProfileProvider(mockProfileRepo);
      mealHistoryProvider = MealHistoryProvider(mockMealRepo);
      dashboardProvider = DashboardProvider(mockDashboardRepo);
    });

    Widget createTestApp({MockScanFlowProvider? scanFlow}) {
      final mockScan = scanFlow ?? MockScanFlowProvider();
      when(() => mockScan.reset()).thenReturn(null);
      return MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
          ChangeNotifierProvider<ProfileProvider>.value(value: profileProvider),
          ChangeNotifierProvider<MealHistoryProvider>.value(
            value: mealHistoryProvider,
          ),
          ChangeNotifierProvider<DashboardProvider>.value(
            value: dashboardProvider,
          ),
          ChangeNotifierProvider<ScanFlowProvider>.value(value: mockScan),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          routes: {
            AppRoutes.profile: (_) => const ProfileScreen(),
            AppRoutes.accountSettings: (_) => const AccountSettingsScreen(),
            AppRoutes.deleteAccount: (_) => const DeleteAccountScreen(),
            AppRoutes.login: (_) =>
                const Scaffold(body: Text('Login Screen Mock')),
          },
          home: const ProfileScreen(),
        ),
      );
    }

    testWidgets(
      'ProfileScreen has only Pengaturan Akun entry point and Batal cancels deletion',
      (tester) async {
        await tester.pumpWidget(createTestApp());
        await tester.pumpAndSettle();

        // Duplicate button on ProfileScreen must NOT exist
        expect(find.text('Hapus Akun & Data'), findsNothing);

        final settingsTile = find.text('Pengaturan Akun');
        await tester.scrollUntilVisible(settingsTile, 300);
        await tester.pumpAndSettle();

        await tester.tap(settingsTile);
        await tester.pumpAndSettle();

        expect(find.text('Lanjutkan ke Penghapusan Akun'), findsOneWidget);
        await tester.tap(find.text('Lanjutkan ke Penghapusan Akun'));
        await tester.pumpAndSettle();

        expect(find.text('Hapus Akun Secara Permanen'), findsOneWidget);

        // Tap Batal
        await tester.ensureVisible(find.text('Batal'));
        await tester.tap(find.text('Batal'));
        await tester.pumpAndSettle();

        expect(find.text('Lanjutkan ke Penghapusan Akun'), findsOneWidget);
        verifyNever(
          () => mockAccountDeletionRepo.deleteAccount(
            password: any(named: 'password'),
            useGoogleReauth: any(named: 'useGoogleReauth'),
          ),
        );
      },
    );

    testWidgets(
      'handles REQUIRES_RECENT_LOGIN via Account Settings -> Delete Account password dialog and completes deletion',
      (tester) async {
        when(
          () => mockAccountDeletionRepo.deleteAccount(
            password: null,
            useGoogleReauth: false,
          ),
        ).thenAnswer(
          (_) async => const Err(
            AuthFailure(
              statusCode: 401,
              code: 'REQUIRES_RECENT_LOGIN',
              message: 'Masukkan kata sandi akun.',
            ),
          ),
        );
        when(
          () => mockAccountDeletionRepo.deleteAccount(
            password: 'MySecret123',
            useGoogleReauth: false,
          ),
        ).thenAnswer((_) async => const Success(null));

        await tester.pumpWidget(createTestApp());
        await tester.pumpAndSettle();

        final settingsTile = find.text('Pengaturan Akun');
        await tester.scrollUntilVisible(settingsTile, 300);
        await tester.pumpAndSettle();

        await tester.tap(settingsTile);
        await tester.pumpAndSettle();

        await tester.tap(find.text('Lanjutkan ke Penghapusan Akun'));
        await tester.pumpAndSettle();

        // Explicit confirmation: checkbox + HAPUS
        await tester.ensureVisible(find.byType(Checkbox));
        await tester.tap(find.byType(Checkbox));
        await tester.pump();

        await tester.enterText(
          find.widgetWithText(TextField, 'Ketik HAPUS'),
          'HAPUS',
        );
        await tester.pump();

        await tester.ensureVisible(find.text('Hapus Akun Secara Permanen'));
        await tester.tap(find.text('Hapus Akun Secara Permanen'));
        await tester.pump();
        await tester.pumpAndSettle();

        // Password re-auth dialog must appear
        expect(find.text('Verifikasi Ulang Kata Sandi'), findsOneWidget);

        await tester.enterText(
          find.widgetWithText(TextField, 'Kata Sandi'),
          'MySecret123',
        );
        await tester.pumpAndSettle();

        await tester.tap(find.widgetWithText(NeoButton, 'Konfirmasi'));
        await tester.pump();
        await tester.pumpAndSettle();

        verify(
          () => mockAccountDeletionRepo.deleteAccount(
            password: null,
            useGoogleReauth: false,
          ),
        ).called(1);
        verify(
          () => mockAccountDeletionRepo.deleteAccount(
            password: 'MySecret123',
            useGoogleReauth: false,
          ),
        ).called(1);

        expect(find.text('Login Screen Mock'), findsOneWidget);
        expect(profileProvider.user, isNull);
        expect(mealHistoryProvider.meals, isEmpty);
      },
    );
  });
}

class MockScanFlowProvider extends Mock implements ScanFlowProvider {}

class MockUserCredential extends Mock implements fb.UserCredential {}
