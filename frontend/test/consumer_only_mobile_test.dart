import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/theme.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';
import 'package:oopsieeats/features/articles/domain/repositories/article_repository_contract.dart';
import 'package:oopsieeats/features/articles/presentation/providers/article_provider.dart';
import 'package:oopsieeats/features/authentication/data/models/user_model.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/presentation/pages/login_screen.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/dashboard/domain/entities/dashboard_entities.dart';
import 'package:oopsieeats/features/dashboard/domain/repositories/dashboard_repository_contract.dart';
import 'package:oopsieeats/features/dashboard/presentation/pages/dashboard_screen.dart';
import 'package:oopsieeats/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';
import 'package:oopsieeats/features/meal_history/presentation/providers/meal_history_provider.dart';
import 'package:oopsieeats/features/profile/domain/repositories/profile_repository_contract.dart';
import 'package:oopsieeats/features/profile/presentation/pages/profile_screen.dart';
import 'package:oopsieeats/features/profile/presentation/providers/profile_provider.dart';
import 'package:oopsieeats/main.dart';
import 'package:provider/provider.dart';

class _MockAuthRepository extends Mock implements IAuthRepository {}

class _MockProfileRepository extends Mock implements IProfileRepository {}

class _MockDashboardRepository extends Mock implements IDashboardRepository {}

class _MockMealRepository extends Mock implements IMealRepository {}

class _MockArticleRepository extends Mock implements IArticleRepository {}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('id_ID', null);
    registerFallbackValue(DateTime.now());
  });

  Directory resolveFrontendDir() {
    final current = Directory.current;
    if (current.path.endsWith('frontend')) {
      return current;
    }
    return Directory('${current.path}/frontend');
  }

  group('1. Source Tree Verification — Zero Admin Code in Flutter Mobile', () {
    test('lib/features/admin directory does not exist and zero lib/ files reference admin routes or imports', () {
      final frontendDir = resolveFrontendDir();
      final adminDir = Directory('${frontendDir.path}/lib/features/admin');
      expect(
        adminDir.existsSync(),
        isFalse,
        reason: 'frontend/lib/features/admin must be completely deleted',
      );

      final libDir = Directory('${frontendDir.path}/lib');
      final dartFiles = libDir
          .listSync(recursive: true)
          .whereType<File>()
          .where((f) => f.path.endsWith('.dart'))
          .toList();

      expect(dartFiles, isNotEmpty);

      for (final file in dartFiles) {
        final content = file.readAsStringSync();
        expect(
          content.contains('features/admin'),
          isFalse,
          reason: '${file.path} must not import features/admin',
        );
        expect(
          content.contains('/admin/dashboard'),
          isFalse,
          reason: '${file.path} must not reference /admin/dashboard',
        );
        expect(
          content.contains('/admin/login'),
          isFalse,
          reason: '${file.path} must not reference /admin/login',
        );
        expect(
          content.contains('AdminRepository'),
          isFalse,
          reason: '${file.path} must not reference AdminRepository',
        );
        expect(
          content.contains('AdminDashboardScreen'),
          isFalse,
          reason: '${file.path} must not reference AdminDashboardScreen',
        );
      }
    });
  });

  group('2. Decoupled UserRole & AccountStatus Backward-Compatible Model', () {
    test('separates 4 canonical roles and 4 account statuses with deterministic legacy fallback', () {
      expect(
        UserRole.allValues,
        equals({'user', 'super_admin', 'admin', 'content_editor'}),
      );
      expect(
        AccountStatus.allValues,
        equals({'pending_profile', 'active', 'suspended', 'deleted'}),
      );

      // 1. Legacy document without status: is_active == false -> 'suspended'
      final legacyInactive = UserModel.fromJson({
        'id': 1,
        'email': 'banned@oopsieeats.app',
        'full_name': 'Banned User',
        'role': 'user',
        'is_active': false,
        'is_profile_complete': true,
      }).toEntity();
      expect(legacyInactive.status, 'suspended');
      expect(legacyInactive.accountStatus, AccountStatus.suspended);
      expect(legacyInactive.isActive, isFalse);

      // 2. Legacy document without status: is_active == true && !isProfileComplete -> 'pending_profile'
      final legacyPending = UserModel.fromJson({
        'id': 2,
        'email': 'new@oopsieeats.app',
        'full_name': 'New User',
        'role': 'user',
        'is_active': true,
        'is_profile_complete': false,
      }).toEntity();
      expect(legacyPending.status, 'pending_profile');
      expect(legacyPending.accountStatus, AccountStatus.pendingProfile);
      expect(legacyPending.isActive, isTrue);
      expect(legacyPending.isConsumerUser, isTrue);
      expect(legacyPending.isCmsStaff, isFalse);

      // 3. Legacy document without status: is_active == true && isProfileComplete -> 'active'
      final legacyActive = UserModel.fromJson({
        'id': 3,
        'email': 'active@oopsieeats.app',
        'full_name': 'Active User',
        'role': 'user',
        'is_active': true,
        'is_profile_complete': true,
      }).toEntity();
      expect(legacyActive.status, 'active');
      expect(legacyActive.accountStatus, AccountStatus.active);
      expect(legacyActive.isActive, isTrue);

      // 4. Explicit deleted status
      final deletedUser = UserModel.fromJson({
        'id': 4,
        'email': 'deleted@oopsieeats.app',
        'full_name': 'Deleted User',
        'role': 'user',
        'status': 'deleted',
        'is_active': false,
      }).toEntity();
      expect(deletedUser.status, 'deleted');
      expect(deletedUser.accountStatus, AccountStatus.deleted);
      expect(deletedUser.isActive, isFalse);

      // 5. CMS staff roles (super_admin, admin, content_editor)
      for (final staffRole in ['super_admin', 'admin', 'content_editor']) {
        final staff = UserModel.fromJson({
          'id': 10,
          'email': '$staffRole@oopsieeats.app',
          'full_name': 'Staff',
          'role': staffRole,
          'status': 'active',
          'is_active': true,
          'is_profile_complete': true,
        }).toEntity();
        expect(staff.isCmsStaff, isTrue);
        expect(staff.isConsumerUser, isFalse);
        expect(UserModel.fromEntity(staff).toJson()['status'], 'active');
        expect(UserModel.fromEntity(staff).toJson()['role'], staffRole);
      }
    });
  });

  group('3. Zero Admin Routes & Zero Admin UI in Mobile App for Any Role', () {
    testWidgets('onGenerateRoute rejects /admin/dashboard and Dashboard/Profile screens show zero admin buttons or menus even for staff-role accounts', (tester) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() => tester.view.resetPhysicalSize());

      final mockAuthRepo = _MockAuthRepository();
      final mockProfileRepo = _MockProfileRepository();
      final mockDashRepo = _MockDashboardRepository();
      final mockMealRepo = _MockMealRepository();
      final mockArticleRepo = _MockArticleRepository();

      final authProvider = AuthProvider(mockAuthRepo);
      final profileProvider = ProfileProvider(mockProfileRepo);
      final dashboardProvider = DashboardProvider(mockDashRepo);
      final mealHistoryProvider = MealHistoryProvider(mockMealRepo);
      final articleProvider = ArticleProvider(mockArticleRepo);

      const completeProfile = UserProfile(
        age: 27,
        sex: 'male',
        weightKg: 70,
        heightCm: 175,
        activityLevel: 'moderate',
        goal: 'maintain_weight',
      );
      final staffUser = User(
        id: 77,
        email: 'superadmin@oopsieeats.app',
        fullName: 'Staff Account',
        role: 'super_admin',
        status: 'active',
        isActive: true,
        isProfileComplete: true,
        profile: completeProfile,
      );

      when(() => mockAuthRepo.clearLegacyBiometricData()).thenAnswer((_) async {});
      when(
        () => mockAuthRepo.isLoggedIn(),
      ).thenAnswer((_) async => const Success(false));
      when(
        () => mockAuthRepo.hasCompletedOnboarding(),
      ).thenAnswer((_) async => true);
      when(() => mockAuthRepo.getSignInProviders()).thenReturn(['password']);
      when(() => mockAuthRepo.hasPasswordProvider()).thenReturn(true);
      when(() => mockAuthRepo.hasGoogleProvider()).thenReturn(false);
      when(() => mockAuthRepo.getPrimaryProviderId()).thenReturn('password');

      when(
        () => mockProfileRepo.getUser(),
      ).thenAnswer((_) async => Success(staffUser));
      when(() => mockProfileRepo.getDailyTarget()).thenAnswer(
        (_) async => const Success(
          DailyTarget(
            caloriesKcal: 2100,
            proteinG: 110,
            carbsG: 240,
            fatG: 65,
            bmrKcal: 1650,
            tdeeKcal: 2100,
          ),
        ),
      );
      when(
        () => mockDashRepo.getDailyDashboard(
          any(),
          forceRefresh: any(named: 'forceRefresh'),
        ),
      ).thenAnswer(
        (_) async => const Success(
          DailyDashboard(
            date: '2026-11-27',
            mealCount: 0,
            target: MealNutritionTotals(
              caloriesKcal: 2100,
              proteinG: 110,
              carbsG: 240,
              fatG: 65,
            ),
            consumed: MealNutritionTotals(
              caloriesKcal: 0,
              proteinG: 0,
              carbsG: 0,
              fatG: 0,
            ),
            progress: DashboardProgress(
              calories: NutrientProgress(
                consumed: 0,
                target: 2100,
                percentage: 0,
              ),
              protein: NutrientProgress(consumed: 0, target: 110, percentage: 0),
              carbs: NutrientProgress(consumed: 0, target: 240, percentage: 0),
              fat: NutrientProgress(consumed: 0, target: 65, percentage: 0),
            ),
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
      ).thenAnswer((_) async => const Success(<MealRecord>[]));
      when(
        () => mockArticleRepo.getCategories(
          forceRefresh: any(named: 'forceRefresh'),
        ),
      ).thenAnswer((_) async => const Success(<CategoryItem>[]));
      when(
        () => mockArticleRepo.getActiveAnnouncements(
          forceRefresh: any(named: 'forceRefresh'),
        ),
      ).thenAnswer((_) async => const Success(<AnnouncementItem>[]));
      when(
        () => mockArticleRepo.getArticles(
          categoryId: any(named: 'categoryId'),
          search: any(named: 'search'),
          page: any(named: 'page'),
          limit: any(named: 'limit'),
          forceRefresh: any(named: 'forceRefresh'),
        ),
      ).thenAnswer(
        (_) async => const Success(
          ArticlePage(
            items: <ArticleItem>[],
            total: 0,
            page: 1,
            limit: 5,
          ),
        ),
      );

      authProvider.setCurrentUser(staffUser);
      await profileProvider.loadProfile();

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            Provider<IAuthRepository>.value(value: mockAuthRepo),
            Provider<IProfileRepository>.value(value: mockProfileRepo),
            Provider<IDashboardRepository>.value(value: mockDashRepo),
            Provider<IMealRepository>.value(value: mockMealRepo),
            Provider<IArticleRepository>.value(value: mockArticleRepo),
            ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
            ChangeNotifierProvider<ProfileProvider>.value(
              value: profileProvider,
            ),
            ChangeNotifierProvider<DashboardProvider>.value(
              value: dashboardProvider,
            ),
            ChangeNotifierProvider<MealHistoryProvider>.value(
              value: mealHistoryProvider,
            ),
            ChangeNotifierProvider<ArticleProvider>.value(
              value: articleProvider,
            ),
          ],
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            home: const DashboardScreen(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // DashboardScreen has zero "ADMIN" badge in AppBar
      expect(find.text('ADMIN'), findsNothing);
      expect(find.text('Portal Admin'), findsNothing);

      // Navigate to ProfileScreen tab
      await tester.tap(find.text('PROFIL'));
      await tester.pumpAndSettle();

      expect(find.byType(ProfileScreen), findsOneWidget);
      expect(find.text('Portal Admin'), findsNothing);
      expect(find.text('ADMIN'), findsNothing);
      expect(find.text('USER'), findsOneWidget);

      // Verify OopsieEatsApp onGenerateRoute rejects /admin/dashboard
      await tester.pumpWidget(
        MultiProvider(
          providers: [
            Provider<IAuthRepository>.value(value: mockAuthRepo),
            Provider<IProfileRepository>.value(value: mockProfileRepo),
            Provider<IDashboardRepository>.value(value: mockDashRepo),
            Provider<IMealRepository>.value(value: mockMealRepo),
            Provider<IArticleRepository>.value(value: mockArticleRepo),
            ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
            ChangeNotifierProvider<ProfileProvider>.value(
              value: profileProvider,
            ),
            ChangeNotifierProvider<DashboardProvider>.value(
              value: dashboardProvider,
            ),
            ChangeNotifierProvider<MealHistoryProvider>.value(
              value: mealHistoryProvider,
            ),
            ChangeNotifierProvider<ArticleProvider>.value(
              value: articleProvider,
            ),
          ],
          child: const OopsieEatsApp(),
        ),
      );

      navigatorKey.currentState?.pushReplacementNamed('/admin/dashboard');
      await tester.pumpAndSettle();

      // Unknown route /admin/dashboard falls through to default LoginScreen
      expect(find.byType(LoginScreen), findsOneWidget);
    });
  });

  group('4. AndroidManifest.xml Biometric Permission Stripping', () {
    test('AndroidManifest.xml declares tools:node="remove" for USE_BIOMETRIC and USE_FINGERPRINT', () {
      final frontendDir = resolveFrontendDir();
      final manifestFile = File(
        '${frontendDir.path}/android/app/src/main/AndroidManifest.xml',
      );
      expect(manifestFile.existsSync(), isTrue);

      final xml = manifestFile.readAsStringSync();
      expect(
        xml,
        contains(
          'android:name="android.permission.USE_BIOMETRIC" tools:node="remove"',
        ),
      );
      expect(
        xml,
        contains(
          'android:name="android.permission.USE_FINGERPRINT" tools:node="remove"',
        ),
      );
    });
  });
}
