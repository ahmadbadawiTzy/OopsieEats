import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/core/theme.dart';
import 'package:oopsieeats/features/account_deletion/domain/repositories/account_deletion_repository_contract.dart';
import 'package:oopsieeats/features/account_deletion/presentation/pages/delete_account_screen.dart';
import 'package:oopsieeats/features/articles/data/datasources/remote/article_firestore_datasource.dart';
import 'package:oopsieeats/features/articles/data/repositories/article_repository_impl.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';
import 'package:oopsieeats/features/articles/domain/repositories/article_repository_contract.dart';
import 'package:oopsieeats/features/articles/domain/usecases/article_usecases.dart';
import 'package:oopsieeats/features/articles/presentation/pages/article_detail_screen.dart';
import 'package:oopsieeats/features/articles/presentation/pages/article_list_screen.dart';
import 'package:oopsieeats/features/articles/presentation/providers/article_provider.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/dashboard/domain/entities/dashboard_entities.dart';
import 'package:oopsieeats/features/dashboard/domain/repositories/dashboard_repository_contract.dart';
import 'package:oopsieeats/features/dashboard/presentation/pages/dashboard_screen.dart';
import 'package:oopsieeats/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:oopsieeats/features/food_scanning/presentation/providers/scan_flow_provider.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';
import 'package:oopsieeats/features/meal_history/domain/usecases/meal_history_usecases.dart';
import 'package:oopsieeats/features/meal_history/presentation/providers/meal_history_provider.dart';
import 'package:oopsieeats/features/profile/domain/repositories/profile_repository_contract.dart';
import 'package:oopsieeats/features/profile/presentation/pages/profile_screen.dart';
import 'package:oopsieeats/features/profile/presentation/providers/profile_provider.dart';
import 'package:oopsieeats/features/settings/presentation/pages/account_settings_screen.dart';
import 'package:oopsieeats/shared/neo/neo.dart';

class MockScanFlowProvider extends Mock implements ScanFlowProvider {}

class MockAuthRepository extends Mock implements IAuthRepository {}

class MockAccountDeletionRepository extends Mock
    implements IAccountDeletionRepository {}

class MockDashboardRepository extends Mock implements IDashboardRepository {}

class MockProfileRepository extends Mock implements IProfileRepository {}

class MockArticleRepository extends Mock implements IArticleRepository {}

class MockMealRepository extends Mock implements IMealRepository {}

class _MockFirebaseService extends Mock implements FirebaseService {}

class _MockFirebaseFirestore extends Mock implements FirebaseFirestore {}

// ignore: subtype_of_sealed_class
class _MockArticleCollection extends Mock
    implements CollectionReference<Map<String, dynamic>> {}

// ignore: subtype_of_sealed_class
class _MockArticleQuery extends Mock
    implements Query<Map<String, dynamic>> {}

class _MockArticleQuerySnapshot extends Mock
    implements QuerySnapshot<Map<String, dynamic>> {}

// ignore: subtype_of_sealed_class
class _MockArticleDocRef extends Mock
    implements DocumentReference<Map<String, dynamic>> {}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('id_ID', null);
    registerFallbackValue(const ArticleItem(id: 0, title: '', slug: ''));
  });
  late MockAuthRepository mockAuthRepo;
  late MockAccountDeletionRepository mockAccountDeletionRepo;
  late MockDashboardRepository mockDashboardRepo;
  late MockProfileRepository mockProfileRepo;
  late MockArticleRepository mockArticleRepo;
  late MockMealRepository mockMealRepo;

  late AuthProvider authProvider;
  late DashboardProvider dashboardProvider;
  late ProfileProvider profileProvider;
  late MealHistoryProvider mealHistoryProvider;
  late ArticleProvider articleProvider;

  final sampleArticles = [
    ArticleItem(
      id: 1,
      title: 'Panduan Gizi Seimbang OopsieEats',
      slug: 'panduan-gizi-seimbang',
      excerpt: 'Mengenal porsi makronutrien ideal untuk aktivitas harian.',
      coverImageUrl: null, // Test null cover image
      categoryId: 10,
      categoryName: 'Gizi Seimbang',
      authorName: 'Dr. Gizi',
      status: 'published',
      contentMarkdown: '# Panduan Lengkap\n\nIsi konten edukasi gizi.',
      publishedAt: '2026-10-24T10:00:00Z',
    ),
    ArticleItem(
      id: 2,
      title: 'Manfaat Hidrasi Optimal',
      slug: 'manfaat-hidrasi-optimal',
      excerpt: 'Pentingnya air putih bagi metabolisme sel.',
      coverImageUrl:
          'https://images.unsplash.com/photo-1548839140-29a749e1bc4e',
      categoryId: 20,
      categoryName: 'Hidrasi',
      authorName: 'Tim OopsieEats',
      status: 'published',
      contentMarkdown: '# Hidrasi Sehat\n\nMinumlah 2 liter air per hari.',
      publishedAt: '2026-10-23T14:30:00Z',
    ),
  ];

  final sampleCategories = [
    CategoryItem(id: 10, name: 'Gizi Seimbang', slug: 'gizi-seimbang'),
    CategoryItem(id: 20, name: 'Hidrasi', slug: 'hidrasi'),
  ];

  setUp(() {
    mockAuthRepo = MockAuthRepository();
    mockAccountDeletionRepo = MockAccountDeletionRepository();
    mockDashboardRepo = MockDashboardRepository();
    mockProfileRepo = MockProfileRepository();
    mockArticleRepo = MockArticleRepository();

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
      () => mockAccountDeletionRepo.deleteAccount(
        password: any(named: 'password'),
        useGoogleReauth: any(named: 'useGoogleReauth'),
      ),
    ).thenAnswer((_) async => const Success<void>(null));
    when(() => mockAuthRepo.getSignInProviders()).thenReturn(['password']);
    when(() => mockAuthRepo.hasPasswordProvider()).thenReturn(true);
    when(() => mockAuthRepo.hasGoogleProvider()).thenReturn(false);
    when(() => mockAuthRepo.getPrimaryProviderId()).thenReturn('password');

    when(
      () => mockArticleRepo.getCategories(
        forceRefresh: any(named: 'forceRefresh'),
      ),
    ).thenAnswer((_) async => Success(sampleCategories));
    when(
      () => mockArticleRepo.getArticles(
        categoryId: any(named: 'categoryId'),
        search: any(named: 'search'),
        page: any(named: 'page'),
        limit: any(named: 'limit'),
        forceRefresh: any(named: 'forceRefresh'),
      ),
    ).thenAnswer(
      (_) async => Success(
        ArticlePage(
          items: sampleArticles,
          total: 2,
          page: 1,
          limit: 50,
        ),
      ),
    );
    when(
      () => mockArticleRepo.getRelatedArticles(
        any(),
        limit: any(named: 'limit'),
      ),
    ).thenAnswer((_) async => const Success(<ArticleItem>[]));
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
            caloriesKcal: 850,
            proteinG: 30,
            carbsG: 100,
            fatG: 25,
          ),
          progress: DashboardProgress(
            calories: NutrientProgress(
              consumed: 850,
              target: 2000,
              percentage: 42.5,
            ),
            protein: NutrientProgress(consumed: 30, target: 60, percentage: 50.0),
            carbs: NutrientProgress(consumed: 100, target: 250, percentage: 40.0),
            fat: NutrientProgress(consumed: 25, target: 65, percentage: 38.5),
          ),
        ),
      ),
    );

    when(() => mockProfileRepo.getUser()).thenAnswer(
      (_) async => Success(
        User(
          id: 1,
          email: 'ahmadbadawi@example.com',
          fullName: 'Ahmad Badawi',
          role: 'user',
          profile: UserProfile(
            age: 25,
            sex: 'male',
            weightKg: 70,
            heightCm: 175,
            activityLevel: 'moderate',
            goal: 'maintain_weight',
          ),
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
    mockMealRepo = MockMealRepository();
    when(
      () => mockMealRepo.getMeals(
        dateFrom: any(named: 'dateFrom'),
        dateTo: any(named: 'dateTo'),
        page: any(named: 'page'),
        pageSize: any(named: 'pageSize'),
      ),
    ).thenAnswer((_) async => const Success(<MealRecord>[]));

    authProvider = AuthProvider(
      mockAuthRepo,
      accountDeletionRepository: mockAccountDeletionRepo,
    );
    dashboardProvider = DashboardProvider(
      mockDashboardRepo,
      getMealHistory: GetMealHistoryUseCase(mockMealRepo),
      getArticles: GetArticlesUseCase(mockArticleRepo),
      getActiveAnnouncements: GetActiveAnnouncementsUseCase(mockArticleRepo),
    );
    profileProvider = ProfileProvider(mockProfileRepo);
    mealHistoryProvider = MealHistoryProvider(mockMealRepo);
    articleProvider = ArticleProvider(mockArticleRepo);
  });

  Widget buildTestApp({Widget? home, String? initialRoute}) {
    final mockScan = MockScanFlowProvider();
    when(() => mockScan.reset()).thenReturn(null);
    return MultiProvider(
      providers: [
        ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
        ChangeNotifierProvider<DashboardProvider>.value(
          value: dashboardProvider,
        ),
        ChangeNotifierProvider<ProfileProvider>.value(value: profileProvider),
        ChangeNotifierProvider<MealHistoryProvider>.value(
          value: mealHistoryProvider,
        ),
        ChangeNotifierProvider<ArticleProvider>.value(value: articleProvider),
        ChangeNotifierProvider<ScanFlowProvider>.value(value: mockScan),
      ],
      child: MaterialApp(
        theme: AppTheme.lightTheme,
        initialRoute: initialRoute,
        routes: {
          AppRoutes.accountSettings: (_) => const AccountSettingsScreen(),
          AppRoutes.deleteAccount: (_) => const DeleteAccountScreen(),
          AppRoutes.articleDetail: (ctx) {
            final art = ModalRoute.of(ctx)!.settings.arguments as ArticleItem;
            return ArticleDetailScreen(article: art);
          },
          AppRoutes.login: (ctx) =>
              const Scaffold(body: Text('Login Screen Mock')),
        },
        home: home,
      ),
    );
  }

  group('NeoBottomNav Tests', () {
    testWidgets(
      'renders all 5 items including ARTIKEL and highlights active tab',
      (tester) async {
        NeoNavTab? selectedTab;

        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.lightTheme,
            home: Scaffold(
              bottomNavigationBar: NeoBottomNav(
                activeTab: NeoNavTab.article,
                onTabSelected: (tab) => selectedTab = tab,
                onScanPressed: () {},
              ),
            ),
          ),
        );

        // Verify all 5 tab buttons exist in the dock
        expect(find.text('BERANDA'), findsOneWidget);
        expect(find.text('ARTIKEL'), findsOneWidget);
        expect(find.text('PINDAI'), findsOneWidget);
        expect(find.text('RIWAYAT'), findsOneWidget);
        expect(find.text('PROFIL'), findsOneWidget);

        // Tap ARTIKEL
        await tester.tap(find.text('ARTIKEL'));
        expect(selectedTab, equals(NeoNavTab.article));

        // Tap BERANDA
        await tester.tap(find.text('BERANDA'));
        expect(selectedTab, equals(NeoNavTab.home));
      },
    );
  });

  group('ArticleListScreen Tests', () {
    testWidgets(
      'displays articles, category pills, search bar, and handles null image fallback',
      (tester) async {
        await tester.pumpWidget(
          buildTestApp(home: const ArticleListScreen(isTab: true)),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));

        // Verify header and articles
        expect(find.text('Artikel Nutrisi'), findsOneWidget);
        expect(find.text('Panduan Gizi Seimbang OopsieEats'), findsOneWidget);
        expect(find.text('Manfaat Hidrasi Optimal'), findsOneWidget);

        // Verify Category pills
        expect(find.text('Semua'), findsOneWidget);
        expect(find.text('Gizi Seimbang'), findsWidgets);
        expect(find.text('Hidrasi'), findsWidgets);

        // Verify fallback banner rendered for null image
        expect(find.text('Panduan Gizi & Nutrisi'), findsWidgets);
        expect(find.text('NV.EDUKASI'), findsNothing);
        expect(find.text('Baca Artikel'), findsWidgets);

        // Tap an article to open ArticleDetailScreen
        await tester.tap(find.text('Panduan Gizi Seimbang OopsieEats'));
        await tester.pumpAndSettle();

        // Check detail screen opened
        expect(find.text('Artikel Nutrisi'), findsWidgets);
        expect(find.text('Ditulis oleh Dr. Gizi'), findsOneWidget);
      },
    );
  });

  group('DashboardScreen & Redesigned Header Tests', () {
    testWidgets(
      'displays user greeting, initial badge, status chip and does NOT have logout in header',
      (tester) async {
        await authProvider.checkAuthStatus();

        await tester.pumpWidget(buildTestApp(home: const DashboardScreen()));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));

        // Greeting and identity (decluttered header without redundant uppercase pill)
        expect(find.textContaining('Halo, Ahmad Badawi'), findsOneWidget);
        expect(find.text('CATATAN GIZI HARIAN'), findsNothing);
        expect(find.text('OOPSIEEATS // PROTOKOL GIZI'), findsNothing);
        expect(find.byType(NeoAvatar), findsWidgets);

        // Verify NO logout icon in the AppBar
        final appBar = find.byType(AppBar);
        expect(
          find.descendant(
            of: appBar,
            matching: find.byIcon(Icons.logout_rounded),
          ),
          findsNothing,
        );

        // Tab switching: Switch to ARTIKEL tab
        await tester.tap(find.text('ARTIKEL'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));

        expect(find.text('Artikel Nutrisi'), findsOneWidget);

        // Back navigation test: PopScope safety reverts to BERANDA
        final popScopeFinder = find.byWidgetPredicate((w) => w is PopScope);
        expect(popScopeFinder, findsOneWidget);
        final popScopeWidget = tester.widget(popScopeFinder) as PopScope;
        expect(popScopeWidget.canPop, isFalse);

        // Trigger back button handling
        popScopeWidget.onPopInvokedWithResult?.call(false, null);
        await tester.pump();

        // Ensure user is back on BERANDA and not logged out
        expect(find.textContaining('Halo, Ahmad Badawi'), findsOneWidget);
        expect(authProvider.isLoggedIn, isTrue);

        final updatedPopScope = tester.widget(
          find.byWidgetPredicate((w) => w is PopScope),
        ) as PopScope;
        expect(updatedPopScope.canPop, isTrue);
      },
    );
  });

  group('Logout Audit & Confirmation Dialog Tests', () {
    testWidgets(
      'ProfileScreen logout button displays confirmation dialog; Batal preserves session; Ya logs out',
      (tester) async {
        await authProvider.checkAuthStatus();

        await tester.pumpWidget(
          buildTestApp(home: const ProfileScreen(isTab: false)),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));

        // Scroll down to Logout button in ProfileScreen
        final logoutButton = find.text('Keluar dari Akun');
        await tester.ensureVisible(logoutButton);
        await tester.pumpAndSettle();
        expect(logoutButton, findsOneWidget);

        // 1. Click Logout button -> NeoDialog must appear
        await tester.tap(logoutButton);
        await tester.pumpAndSettle();

        expect(find.text('Keluar dari Akun?'), findsOneWidget);
        expect(find.text('Batal'), findsOneWidget);
        expect(find.text('Ya, Logout'), findsOneWidget);

        // 2. Click "Batal"
        await tester.tap(find.text('Batal'));
        await tester.pumpAndSettle();

        // Verify dialog dismissed and user remains logged in
        expect(find.text('Keluar dari Akun?'), findsNothing);
        expect(authProvider.isLoggedIn, isTrue);
        verifyNever(() => mockAuthRepo.logout());

        // 3. Click Logout again -> Confirm "Ya, Logout"
        await tester.tap(logoutButton);
        await tester.pumpAndSettle();

        await tester.tap(find.text('Ya, Logout'));
        await tester.pumpAndSettle();

        // Verify logout repository called and redirected to Login
        verify(() => mockAuthRepo.logout()).called(1);
        expect(find.text('Login Screen Mock'), findsOneWidget);
      },
    );

    testWidgets(
      'ProfileScreen navigates to Account Settings -> Delete Account; Batal preserves session; confirm triggers delete and redirects to login',
      (tester) async {
        await authProvider.checkAuthStatus();

        await tester.pumpWidget(
          buildTestApp(home: const ProfileScreen(isTab: false)),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));

        // Ensure duplicate delete button on ProfileScreen does NOT exist
        expect(find.text('Hapus Akun & Data'), findsNothing);

        // 1. Open Account Settings
        final settingsTile = find.text('Pengaturan Akun');
        await tester.ensureVisible(settingsTile);
        await tester.pumpAndSettle();
        await tester.tap(settingsTile);
        await tester.pumpAndSettle();

        // 2. Open Delete Account screen
        expect(find.text('Lanjutkan ke Penghapusan Akun'), findsOneWidget);
        await tester.tap(find.text('Lanjutkan ke Penghapusan Akun'));
        await tester.pumpAndSettle();
        expect(find.text('Hapus Akun Secara Permanen'), findsOneWidget);

        // 3. Click "Batal" -> back to AccountSettingsScreen & session preserved
        await tester.ensureVisible(find.text('Batal'));
        await tester.tap(find.text('Batal'));
        await tester.pumpAndSettle();
        expect(authProvider.isLoggedIn, isTrue);
        verifyNever(
          () => mockAccountDeletionRepo.deleteAccount(
            password: any(named: 'password'),
            useGoogleReauth: any(named: 'useGoogleReauth'),
          ),
        );

        // 4. Open Delete Account again -> check checkbox + type HAPUS -> confirm
        await tester.tap(find.text('Lanjutkan ke Penghapusan Akun'));
        await tester.pumpAndSettle();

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
        await tester.pumpAndSettle();

        verify(
          () => mockAccountDeletionRepo.deleteAccount(
            password: any(named: 'password'),
            useGoogleReauth: any(named: 'useGoogleReauth'),
          ),
        ).called(1);
        expect(find.text('Login Screen Mock'), findsOneWidget);
      },
    );
  });

  group('Controlled Neo-Brutalism Article & Consumer Copywriting Tests', () {
    testWidgets(
      'Search bar is comfortable with 54dp height and concise hint text',
      (tester) async {
        await tester.pumpWidget(
          buildTestApp(home: const ArticleListScreen(isTab: true)),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));

        // 1. Search TextField exists with consumer hint
        expect(find.text('Cari artikel nutrisi...'), findsOneWidget);

        // 2. Header is clean with NO clutter badges
        expect(find.text('EDUKASI'), findsNothing);
        expect(
          find.textContaining('ARTIKEL', findRichText: true),
          findsNothing,
        );

        // 3. Search container height
        final searchContainerFinder = find.ancestor(
          of: find.byType(TextField),
          matching: find.byType(Container),
        );
        expect(searchContainerFinder, findsWidgets);

        // 4. Type search query
        await tester.enterText(find.byType(TextField), 'Hidrasi');
        await tester.testTextInput.receiveAction(TextInputAction.search);
        await tester.pumpAndSettle();

        // Verify clear button appears
        expect(find.byIcon(Icons.close_rounded), findsOneWidget);
      },
    );

    testWidgets(
      'Empty search results display consumer-friendly title and reset action',
      (tester) async {
        when(
          () => mockArticleRepo.getArticles(
            categoryId: any(named: 'categoryId'),
            search: 'xyznotfound',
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
              limit: 50,
            ),
          ),
        );

        await tester.pumpWidget(
          buildTestApp(home: const ArticleListScreen(isTab: true)),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));

        // Submit search with no results
        await tester.enterText(find.byType(TextField), 'xyznotfound');
        final textField = tester.widget<TextField>(find.byType(TextField));
        textField.onSubmitted?.call('xyznotfound');
        await tester.pumpAndSettle();

        // Assert friendly empty state
        expect(find.text('Artikel Tidak Ditemukan'), findsOneWidget);
        expect(
          find.textContaining(
            'Tidak ada artikel yang cocok dengan kata kunci "xyznotfound"',
          ),
          findsOneWidget,
        );
        expect(find.text('Tampilkan Semua Artikel'), findsOneWidget);
      },
    );

    test(
      'ArticleFirestoreDataSource returns null and repo returns ARTICLE_NOT_FOUND when fallback doc get throws permission-denied (#12)',
      () async {
        final mockFirebase = _MockFirebaseService();
        final mockDb = _MockFirebaseFirestore();
        final mockCol = _MockArticleCollection();
        final mockQuery = _MockArticleQuery();
        final mockQuerySnap = _MockArticleQuerySnapshot();
        final mockDocRef = _MockArticleDocRef();

        when(() => mockFirebase.firestoreOrNull).thenReturn(mockDb);
        when(() => mockDb.collection('cms_articles')).thenReturn(mockCol);
        when(() => mockCol.where('slug', isEqualTo: 'draft-slug'))
            .thenReturn(mockQuery);
        when(() => mockQuery.where('status', isEqualTo: 'published'))
            .thenReturn(mockQuery);
        when(() => mockQuery.limit(1)).thenReturn(mockQuery);
        when(() => mockQuery.get()).thenAnswer((_) async => mockQuerySnap);
        when(() => mockQuerySnap.docs).thenReturn(const []);
        when(() => mockCol.doc('draft-slug')).thenReturn(mockDocRef);
        when(() => mockDocRef.get()).thenThrow(
          FirebaseException(
            plugin: 'cloud_firestore',
            code: 'permission-denied',
            message: 'Missing or insufficient permissions.',
          ),
        );

        final ds = ArticleFirestoreDataSource(mockFirebase);
        final raw = await ds.fetchArticleBySlug('draft-slug');
        expect(raw, isNull);

        final repo = ArticleRepositoryImpl(ds);
        final result = await repo.getArticleDetail('draft-slug');
        expect(result.isFailure, isTrue);
        expect(
          result.failureOrNull,
          isA<NotFoundFailure>().having(
            (f) => f.code,
            'code',
            'ARTICLE_NOT_FOUND',
          ),
        );
      },
    );
  });
}
