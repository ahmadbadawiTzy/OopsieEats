import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/theme.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';
import 'package:oopsieeats/features/articles/domain/repositories/article_repository_contract.dart';
import 'package:oopsieeats/features/articles/domain/usecases/article_usecases.dart';
import 'package:oopsieeats/features/articles/presentation/providers/article_provider.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/dashboard/domain/entities/dashboard_entities.dart';
import 'package:oopsieeats/features/dashboard/domain/repositories/dashboard_repository_contract.dart';
import 'package:oopsieeats/features/dashboard/presentation/pages/dashboard_screen.dart';
import 'package:oopsieeats/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';
import 'package:oopsieeats/features/meal_history/domain/usecases/meal_history_usecases.dart';
import 'package:oopsieeats/features/meal_history/presentation/providers/meal_history_provider.dart';
import 'package:oopsieeats/features/profile/domain/repositories/profile_repository_contract.dart';
import 'package:oopsieeats/features/profile/presentation/pages/profile_screen.dart';
import 'package:oopsieeats/features/profile/presentation/providers/profile_provider.dart';
import 'package:oopsieeats/shared/neo/neo.dart';

class MockAuthRepository extends Mock implements IAuthRepository {}

class MockProfileRepository extends Mock implements IProfileRepository {}

class MockMealRepository extends Mock implements IMealRepository {}

class MockDashboardRepository extends Mock implements IDashboardRepository {}

class MockArticleRepository extends Mock implements IArticleRepository {}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('id_ID', null);
  });

  group('NeoAvatar Component Tests', () {
    testWidgets('renders initials fallback when photoUrl is null', (
      tester,
    ) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(body: NeoAvatar(name: 'Ahmad Badawi', size: 40)),
        ),
      );

      expect(find.text('AB'), findsOneWidget);
      expect(
        find.bySemanticsLabel(RegExp(r'Foto profil Ahmad Badawi')),
        findsOneWidget,
      );
    });

    testWidgets(
      'renders specific game character when avatarPreset is specified',
      (tester) async {
        await tester.pumpWidget(
          const MaterialApp(
            home: Scaffold(
              body: NeoAvatar(
                avatarPreset: 'runner_ace',
                name: 'Ahmad',
                size: 40,
              ),
            ),
          ),
        );

        expect(
          find.bySemanticsLabel(RegExp(r'Avatar Pelari Tangguh')),
          findsOneWidget,
        );
      },
    );

    testWidgets('responds to tap callback', (tester) async {
      bool tapped = false;

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: NeoAvatar(
              name: 'Ahmad Badawi',
              size: 40,
              onTap: () => tapped = true,
            ),
          ),
        ),
      );

      await tester.tap(find.byType(NeoAvatar));
      expect(tapped, isTrue);
    });
  });

  group('Floating Bottom Navigation Dock Tests', () {
    testWidgets(
      'NeoBottomNav renders all 5 items with zero emojis and responsive layout',
      (tester) async {
        NeoNavTab currentTab = NeoNavTab.home;
        bool scanPressed = false;

        await tester.pumpWidget(
          StatefulBuilder(
            builder: (context, setState) {
              return MaterialApp(
                home: Scaffold(
                  bottomNavigationBar: NeoBottomNav(
                    activeTab: currentTab,
                    onTabSelected: (tab) => setState(() => currentTab = tab),
                    onScanPressed: () => scanPressed = true,
                  ),
                ),
              );
            },
          ),
        );

        // Verify all 5 text labels exist (Monospace uppercase)
        expect(find.text('BERANDA'), findsOneWidget);
        expect(find.text('ARTIKEL'), findsOneWidget);
        expect(find.text('PINDAI'), findsOneWidget);
        expect(find.text('RIWAYAT'), findsOneWidget);
        expect(find.text('PROFIL'), findsOneWidget);

        // Verify zero emojis in bottom navigation
        final allTextWidgets = tester.widgetList<Text>(find.byType(Text));
        for (final textWidget in allTextWidgets) {
          final text = textWidget.data ?? '';
          expect(
            text.contains(RegExp(r'[\u{1F300}-\u{1F9FF}]', unicode: true)),
            isFalse,
          );
        }

        // Tap ARTIKEL tab
        await tester.tap(find.text('ARTIKEL'));
        await tester.pumpAndSettle();
        expect(currentTab, NeoNavTab.article);

        // Tap PINDAI centerpiece
        await tester.tap(find.text('PINDAI'));
        expect(scanPressed, isTrue);
      },
    );
  });

  group('Top Navbar / Header Zero Emoji & Avatar Integration Tests', () {
    late MockAuthRepository mockAuthRepo;
    late MockProfileRepository mockProfileRepo;
    late MockMealRepository mockMealRepo;
    late MockDashboardRepository mockDashboardRepo;
    late MockArticleRepository mockArticleRepo;

    late AuthProvider authProvider;
    late ProfileProvider profileProvider;
    late DashboardProvider dashboardProvider;
    late MealHistoryProvider mealHistoryProvider;
    late ArticleProvider articleProvider;

    setUp(() {
      mockAuthRepo = MockAuthRepository();
      mockProfileRepo = MockProfileRepository();
      mockMealRepo = MockMealRepository();
      mockDashboardRepo = MockDashboardRepository();
      mockArticleRepo = MockArticleRepository();

      authProvider = AuthProvider(mockAuthRepo);
      profileProvider = ProfileProvider(mockProfileRepo);
      dashboardProvider = DashboardProvider(
        mockDashboardRepo,
        getMealHistory: GetMealHistoryUseCase(mockMealRepo),
        getArticles: GetArticlesUseCase(mockArticleRepo),
        getActiveAnnouncements: GetActiveAnnouncementsUseCase(mockArticleRepo),
      );
      mealHistoryProvider = MealHistoryProvider(mockMealRepo);
      articleProvider = ArticleProvider(mockArticleRepo);

      when(() => mockAuthRepo.clearLegacyBiometricData())
          .thenAnswer((_) async {});
      when(() => mockAuthRepo.isLoggedIn())
          .thenAnswer((_) async => const Success(true));
      when(() => mockAuthRepo.getRole()).thenAnswer((_) async => 'user');
      when(() => mockAuthRepo.getUserName())
          .thenAnswer((_) async => 'Ahmad Badawi');
      when(() => mockAuthRepo.getUserEmail())
          .thenAnswer((_) async => 'ahmadbadawi@example.com');
      when(() => mockAuthRepo.logout())
          .thenAnswer((_) async => const Success<void>(null));

      when(
        () => mockArticleRepo.getCategories(
          forceRefresh: any(named: 'forceRefresh'),
        ),
      ).thenAnswer((_) async => const Success(<CategoryItem>[]));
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
          ArticlePage(items: <ArticleItem>[], total: 0, page: 1, limit: 5),
        ),
      );
      when(
        () => mockArticleRepo.getActiveAnnouncements(
          forceRefresh: any(named: 'forceRefresh'),
        ),
      ).thenAnswer((_) async => const Success(<AnnouncementItem>[]));

      when(() => mockDashboardRepo.invalidateUserCache()).thenReturn(null);
      when(
        () => mockDashboardRepo.getDailyDashboard(
          any(),
          forceRefresh: any(named: 'forceRefresh'),
        ),
      ).thenAnswer(
        (_) async => Success(
          DailyDashboard(
            date: '2026-10-24',
            mealCount: 0,
            target: MealNutritionTotals(
              caloriesKcal: 2000,
              proteinG: 60,
              carbsG: 250,
              fatG: 65,
            ),
            consumed: MealNutritionTotals(
              caloriesKcal: 500,
              proteinG: 20,
              carbsG: 60,
              fatG: 15,
            ),
            progress: DashboardProgress(
              calories: NutrientProgress(
                consumed: 500,
                target: 2000,
                percentage: 25.0,
              ),
              protein: NutrientProgress(
                consumed: 20,
                target: 60,
                percentage: 33.3,
              ),
              carbs: NutrientProgress(
                consumed: 60,
                target: 250,
                percentage: 24.0,
              ),
              fat: NutrientProgress(consumed: 15, target: 65, percentage: 23.1),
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

      when(() => mockProfileRepo.getUser()).thenAnswer(
        (_) async => Success(
          User(
            id: 1,
            email: 'ahmadbadawi@example.com',
            fullName: 'Ahmad Badawi',
            role: 'user',
            photoUrl: null,
            avatarPreset: 'chef_pro',
          ),
        ),
      );
      when(() => mockProfileRepo.getDailyTarget()).thenAnswer(
        (_) async => const Success(
          DailyTarget(
            bmrKcal: 1600,
            tdeeKcal: 2000,
            caloriesKcal: 2000,
            proteinG: 60,
            carbsG: 250,
            fatG: 65,
          ),
        ),
      );
      when(
        () => mockProfileRepo.updateAvatar(
          photoUrl: any(named: 'photoUrl'),
          avatarPreset: any(named: 'avatarPreset'),
        ),
      ).thenAnswer((_) async => const Success<void>(null));
    });

    Widget buildApp({Widget? home}) {
      return MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
          ChangeNotifierProvider<ProfileProvider>.value(value: profileProvider),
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
          home: home ?? const DashboardScreen(),
        ),
      );
    }

    testWidgets(
      'Dashboard header renders clean greeting without emoji and displays NeoAvatar',
      (tester) async {
        await authProvider.checkAuthStatus();

        await tester.pumpWidget(buildApp());
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));

        // Check text does NOT contain waving hand emoji
        expect(find.text('Halo, Ahmad Badawi'), findsOneWidget);
        expect(find.textContaining('👋'), findsNothing);

        // Check OopsieEats title renders in the AppBar
        final appBarFinder = find.byType(AppBar);
        expect(
          find.descendant(of: appBarFinder, matching: find.text('OopsieEats')),
          findsOneWidget,
        );

        // Check NeoAvatar renders in the Dashboard body
        expect(find.byType(NeoAvatar), findsWidgets);

        // Tapping NeoAvatar switches tab to Profile tab
        await tester.tap(find.byType(NeoAvatar).first);
        await tester.pumpAndSettle();

        // Verify Profile tab is now active and displays user profile and avatar button
        expect(find.text('Ahmad Badawi'), findsWidgets);
        expect(find.text('Ubah Foto Profil'), findsOneWidget);
      },
    );

    testWidgets(
      'ProfileScreen avatar section renders real photo action sheet and options',
      (tester) async {
        await authProvider.checkAuthStatus();
        await profileProvider.loadProfile();

        await tester.pumpWidget(
          buildApp(home: const ProfileScreen(isTab: true)),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));

        // Verify Profile Header and buttons are rendered
        expect(find.text('Ahmad Badawi'), findsWidgets);
        expect(find.text('Ubah Foto Profil'), findsOneWidget);
        expect(find.text('Isi Biodata'), findsOneWidget);

        // Tap Ubah Foto Profil to open photo action sheet
        await tester.tap(find.text('Ubah Foto Profil'));
        await tester.pumpAndSettle();

        // Verify modal bottom sheet opened with photo options
        expect(find.text('Ambil Foto dengan Kamera'), findsOneWidget);
        expect(find.text('Pilih dari Galeri'), findsOneWidget);
      },
    );
  });
}
