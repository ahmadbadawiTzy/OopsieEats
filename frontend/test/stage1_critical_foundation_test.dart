import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/core/profile_photo_logger.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/core/theme.dart';
import 'package:oopsieeats/features/authentication/data/datasources/local/auth_local_datasource.dart';
import 'package:oopsieeats/features/authentication/data/datasources/remote/firebase_auth_remote_datasource.dart';
import 'package:oopsieeats/features/authentication/data/repositories/auth_repository_impl.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/presentation/pages/login_screen.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';
import 'package:oopsieeats/features/nutrition/domain/services/nutrition_calculator_service.dart';
import 'package:oopsieeats/features/onboarding/presentation/widgets/skip_button.dart';
import 'package:oopsieeats/features/profile/domain/repositories/profile_repository_contract.dart';
import 'package:oopsieeats/features/profile/presentation/providers/profile_provider.dart';
import 'package:oopsieeats/features/splash/presentation/pages/splash_screen.dart';
import 'package:oopsieeats/infrastructure/ai/yolo_detector.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';
import 'package:oopsieeats/main.dart';
import 'package:oopsieeats/shared/neo/neo_bottom_nav.dart';
import 'package:provider/provider.dart';

class _MockSessionStorage extends Mock implements SessionStorage {}

class _MockFirebaseAuth extends Mock implements fb.FirebaseAuth {}

class _MockFirebaseUser extends Mock implements fb.User {}

class _MockFirebaseFirestore extends Mock implements FirebaseFirestore {}

class _MockAuthRepository extends Mock implements IAuthRepository {}

class _MockProfileRepository extends Mock implements IProfileRepository {}

// ignore: subtype_of_sealed_class
class _MockCollectionReference extends Mock
    implements CollectionReference<Map<String, dynamic>> {}

// ignore: subtype_of_sealed_class
class _MockDocumentReference extends Mock
    implements DocumentReference<Map<String, dynamic>> {}

// ignore: subtype_of_sealed_class
class _MockDocumentSnapshot extends Mock
    implements DocumentSnapshot<Map<String, dynamic>> {}

void main() {
  group('Stage 1 — Nutrition & Atwater Validation', () {
    test('validateAtwater rejects negative calories or macronutrients', () {
      expect(
        () => NutritionCalculator.validateAtwater(
          calories: -10,
          protein: 10,
          carbs: 10,
          fat: 5,
        ),
        throwsArgumentError,
      );
      expect(
        () => NutritionCalculator.validateAtwater(
          calories: 100,
          protein: -1,
          carbs: 10,
          fat: 5,
        ),
        throwsArgumentError,
      );
      expect(
        () => NutritionCalculator.validateAtwater(
          calories: 100,
          protein: 10,
          carbs: -2,
          fat: 5,
        ),
        throwsArgumentError,
      );
      expect(
        () => NutritionCalculator.validateAtwater(
          calories: 100,
          protein: 10,
          carbs: 10,
          fat: -0.5,
        ),
        throwsArgumentError,
      );
    });

    test('validateAtwater accepts valid Atwater macro combinations within 30% tolerance', () {
      expect(
        () => NutritionCalculator.validateAtwater(
          calories: 160.0,
          protein: 10.0,
          carbs: 20.0,
          fat: 4.4,
        ),
        returnsNormally,
      );
      expect(
        () => NutritionCalculator.validateAtwater(
          calories: 900.0,
          protein: 10.0,
          carbs: 10.0,
          fat: 5.0,
        ),
        throwsArgumentError,
      );
    });
  });

  group('Stage 1 — Auth Ban Enforcement & Logout Callbacks', () {
    test('AuthRepository.getRole signs out and throws ACCOUNT_DEACTIVATED when is_active == false', () async {
      final mockSessionStorage = _MockSessionStorage();
      final mockAuth = _MockFirebaseAuth();
      final mockFirestore = _MockFirebaseFirestore();
      final mockFbUser = _MockFirebaseUser();
      final mockUsersCol = _MockCollectionReference();
      final mockUserDoc = _MockDocumentReference();
      final mockSnap = _MockDocumentSnapshot();

      when(() => mockAuth.currentUser).thenReturn(mockFbUser);
      when(() => mockFbUser.uid).thenReturn('banned_uid');
      when(() => mockFirestore.collection('users')).thenReturn(mockUsersCol);
      when(() => mockUsersCol.doc('banned_uid')).thenReturn(mockUserDoc);
      when(() => mockUserDoc.get()).thenAnswer((_) async => mockSnap);
      when(() => mockSnap.exists).thenReturn(true);
      when(() => mockSnap.data()).thenReturn({
        'role': 'user',
        'is_active': false,
      });
      when(() => mockAuth.signOut()).thenAnswer((_) async {});
      when(() => mockSessionStorage.clearLegacyBiometricData())
          .thenAnswer((_) async {});
      when(() => mockSessionStorage.clearToken()).thenAnswer((_) async {});

      final firebase = FirebaseService(
        auth: mockAuth,
        firestore: mockFirestore,
      );
      final repo = AuthRepositoryImpl(
        remoteDataSource: FirebaseAuthRemoteDataSource(firebase: firebase),
        localDataSource: AuthLocalDataSource(mockSessionStorage),
      );

      await expectLater(
        () => repo.getRole(),
        throwsA(
          isA<ApiException>().having((e) => e.code, 'code', 'ACCOUNT_DEACTIVATED'),
        ),
      );
      verify(() => mockAuth.signOut()).called(1);
      verify(() => mockSessionStorage.clearToken()).called(1);
    });

    test('AuthProvider invokes onLogout on switchAccount, deactivated checkAuthStatus, and handleSessionExpired', () async {
      final mockRepo = _MockAuthRepository();
      final authProvider = AuthProvider(mockRepo);
      int logoutCallbackCount = 0;
      authProvider.onLogout = () => logoutCallbackCount++;

      // 1. switchAccount invokes onLogout
      when(() => mockRepo.logout()).thenAnswer((_) async => const Success(null));
      await authProvider.switchAccount();
      expect(logoutCallbackCount, 1);

      // 2. checkAuthStatus boots out ACCOUNT_DEACTIVATED
      when(() => mockRepo.clearLegacyBiometricData()).thenAnswer((_) async {});
      when(() => mockRepo.isLoggedIn())
          .thenAnswer((_) async => const Success(true));
      when(() => mockRepo.getRole()).thenThrow(
        ApiException(
          statusCode: 403,
          code: 'ACCOUNT_DEACTIVATED',
          message: 'Akun dinonaktifkan',
        ),
      );
      await authProvider.checkAuthStatus();
      expect(authProvider.isUnauthenticated, isTrue);
      expect(authProvider.errorCode, 'ACCOUNT_DEACTIVATED');
      expect(logoutCallbackCount, 2);

      // 3. handleSessionExpired resets session & calls onLogout
      authProvider.handleSessionExpired();
      expect(authProvider.lifecycleState, AuthLifecycleState.sessionExpired);
      expect(authProvider.isLoggedIn, isFalse);
      expect(logoutCallbackCount, 3);
    });
  });

  group('Stage 1 — Persistent Splash Routing, TalkBack Semantics, Logger & ML Safety', () {
    testWidgets('SplashScreen routes directly to Dashboard when persistent session & profile are complete', (tester) async {
      final mockAuthRepo = _MockAuthRepository();
      final mockProfileRepo = _MockProfileRepository();
      final authProvider = AuthProvider(mockAuthRepo);
      final profileProvider = ProfileProvider(mockProfileRepo);

      when(() => mockAuthRepo.clearLegacyBiometricData())
          .thenAnswer((_) async {});
      when(() => mockAuthRepo.isLoggedIn())
          .thenAnswer((_) async => const Success(true));
      when(() => mockAuthRepo.getRole()).thenAnswer((_) async => 'user');
      when(() => mockAuthRepo.getUserName()).thenAnswer((_) async => 'Budi');
      when(() => mockAuthRepo.getUserEmail())
          .thenAnswer((_) async => 'budi@example.com');
      when(() => mockProfileRepo.getUser()).thenAnswer(
        (_) async => Success(
          User(
            id: 1,
            email: 'budi@example.com',
            fullName: 'Budi',
            role: 'user',
            isProfileComplete: true,
            profile: const UserProfile(
              age: 25,
              sex: 'male',
              weightKg: 68,
              heightCm: 172,
              activityLevel: 'moderate',
              goal: 'maintain_weight',
            ),
          ),
        ),
      );
      when(() => mockProfileRepo.getDailyTarget()).thenAnswer(
        (_) async => const Success(
          DailyTarget(
            caloriesKcal: 2100,
            proteinG: 120,
            carbsG: 240,
            fatG: 70,
            bmrKcal: 1650,
            tdeeKcal: 2100,
          ),
        ),
      );

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
            ChangeNotifierProvider<ProfileProvider>.value(
              value: profileProvider,
            ),
          ],
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            home: const SplashScreen(minimumDuration: Duration.zero),
            routes: {
              AppRoutes.dashboard: (_) => const Scaffold(body: Text('DASHBOARD')),
              AppRoutes.login: (_) => const Scaffold(body: Text('LOGIN')),
            },
          ),
        ),
      );

      await tester.pumpAndSettle();
      expect(find.text('DASHBOARD'), findsOneWidget);
      verify(() => mockAuthRepo.clearLegacyBiometricData()).called(1);
    });

    testWidgets('TalkBack semantics tap works on NeoBottomNav and SkipButton', (tester) async {
      NeoNavTab? selectedTab;
      bool scanPressed = false;
      bool skipped = false;

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Scaffold(
            body: Column(
              children: [
                SkipButton(onPressed: () => skipped = true),
              ],
            ),
            bottomNavigationBar: NeoBottomNav(
              activeTab: NeoNavTab.home,
              onTabSelected: (tab) => selectedTab = tab,
              onScanPressed: () => scanPressed = true,
            ),
          ),
        ),
      );

      final semanticsHandle = tester.ensureSemantics();
      expect(
        tester.getSemantics(find.byType(SkipButton)).getSemanticsData().hasAction(
              SemanticsAction.tap,
            ),
        isTrue,
      );
      expect(
        tester
            .getSemantics(
              find.bySemanticsLabel(RegExp('riwayat', caseSensitive: false)),
            )
            .getSemanticsData()
            .hasAction(SemanticsAction.tap),
        isTrue,
      );
      expect(
        tester
            .getSemantics(
              find.bySemanticsLabel(
                RegExp('pindai makanan', caseSensitive: false),
              ),
            )
            .getSemanticsData()
            .hasAction(SemanticsAction.tap),
        isTrue,
      );

      await tester.tap(find.byType(SkipButton));
      await tester.tap(find.text('RIWAYAT'));
      await tester.tap(find.text('PINDAI'));
      await tester.pump();
      semanticsHandle.dispose();

      expect(skipped, isTrue);
      expect(selectedTab, NeoNavTab.history);
      expect(scanPressed, isTrue);
    });

    test('ProfilePhotoLogger.maskPath redacts UID prefix in storage paths', () {
      expect(
        ProfilePhotoLogger.maskPath('abc123456789xyz/avatar/17000.jpg'),
        'abc...xyz/avatar/17000.jpg',
      );
    });

    test('YoloDetector.detectFromBytes throws StateError when uninitialized', () async {
      final detector = YoloDetector();
      await expectLater(
        () => detector.detectFromBytes(Uint8List.fromList([1, 2, 3])),
        throwsStateError,
      );
      detector.close();
      expect(detector.isAvailable, isFalse);
    });
  });

  group('Stage 1 — Consumer-Only Route Guard', () {
    testWidgets('OopsieEatsApp rejects unknown /admin/dashboard route and falls back to LoginScreen', (tester) async {
      final mockAuthRepo = _MockAuthRepository();
      final mockProfileRepo = _MockProfileRepository();
      final authProvider = AuthProvider(mockAuthRepo);
      final profileProvider = ProfileProvider(mockProfileRepo);
      when(() => mockAuthRepo.clearLegacyBiometricData())
          .thenAnswer((_) async {});
      when(() => mockAuthRepo.isLoggedIn())
          .thenAnswer((_) async => const Success(false));
      when(() => mockAuthRepo.hasCompletedOnboarding())
          .thenAnswer((_) async => true);

      await authProvider.checkAuthStatus();

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
            ChangeNotifierProvider<ProfileProvider>.value(
              value: profileProvider,
            ),
          ],
          child: const OopsieEatsApp(),
        ),
      );

      navigatorKey.currentState?.pushReplacementNamed('/admin/dashboard');
      await tester.pumpAndSettle();

      // Should redirect to LoginScreen since consumer app has no admin route
      expect(find.byType(LoginScreen), findsOneWidget);
    });
  });
}
