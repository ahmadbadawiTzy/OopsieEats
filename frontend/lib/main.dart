import 'dart:ui';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:provider/provider.dart';
import 'package:oopsieeats/core/config.dart';
import 'package:oopsieeats/core/config/supabase_config.dart';
import 'package:oopsieeats/core/ml/yolo_detector.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/core/theme.dart';
import 'package:oopsieeats/data/api_client.dart';
import 'package:oopsieeats/data/models/article.dart';
import 'package:oopsieeats/data/repositories/article_repository.dart';
import 'package:oopsieeats/data/repositories/auth_repository.dart';
import 'package:oopsieeats/data/repositories/dashboard_repository.dart';
import 'package:oopsieeats/data/repositories/food_repository.dart';
import 'package:oopsieeats/data/repositories/meal_repository.dart';
import 'package:oopsieeats/data/repositories/profile_repository.dart';
import 'package:oopsieeats/data/services/supabase_client_registry.dart';
import 'package:oopsieeats/data/services/supabase_storage_service.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:oopsieeats/features/article/screens/article_detail_screen.dart';
import 'package:oopsieeats/features/auth/providers/auth_provider.dart';
import 'package:oopsieeats/features/auth/screens/complete_profile_screen.dart';
import 'package:oopsieeats/features/auth/screens/login_screen.dart';
import 'package:oopsieeats/features/auth/screens/register_screen.dart';
import 'package:oopsieeats/features/dashboard/providers/dashboard_provider.dart';
import 'package:oopsieeats/features/dashboard/screens/dashboard_screen.dart';
import 'package:oopsieeats/features/meals/providers/meal_history_provider.dart';
import 'package:oopsieeats/features/meals/screens/meal_detail_screen.dart';
import 'package:oopsieeats/features/profile/providers/profile_provider.dart';
import 'package:oopsieeats/features/profile/screens/about_screen.dart';
import 'package:oopsieeats/features/profile/screens/account_settings_screen.dart';
import 'package:oopsieeats/features/profile/screens/biodata_screen.dart';
import 'package:oopsieeats/features/profile/screens/delete_account_screen.dart';
import 'package:oopsieeats/features/scanner/providers/scan_flow_provider.dart';
import 'package:oopsieeats/features/scanner/screens/detection_confirmation_screen.dart';
import 'package:oopsieeats/features/scanner/screens/meal_result_screen.dart';
import 'package:oopsieeats/features/scanner/screens/portion_input_screen.dart';
import 'package:oopsieeats/features/scanner/screens/scanner_screen.dart';
import 'package:oopsieeats/features/onboarding/screens/onboarding_screen.dart';
import 'package:oopsieeats/features/splash/screens/splash_screen.dart';
import 'package:oopsieeats/firebase_options.dart';
import 'package:oopsieeats/shared/neo/neo.dart';

final GlobalKey<NavigatorState> navigatorKey = GlobalKey<NavigatorState>();

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Global error boundaries (foundation before Crashlytics integration)
  FlutterError.onError = (FlutterErrorDetails details) {
    if (kDebugMode) {
      FlutterError.presentError(details);
    }
  };
  PlatformDispatcher.instance.onError = (Object error, StackTrace stack) {
    if (kDebugMode) {
      debugPrint('[GlobalAsyncError] $error\n$stack');
    }
    return true;
  };
  if (kReleaseMode) {
    ErrorWidget.builder = (FlutterErrorDetails _) => const Material(
      color: NeoTokens.canvas,
      child: Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text(
            'Terjadi gangguan tampilan. Silakan mulai ulang halaman ini.',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: NeoTokens.ink,
              fontSize: 14,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ),
    );
  }

  // 1. Parallelize initial synchronous and network configurations
  await Future.wait([
    initializeDateFormatting('id_ID', null),
    () async {
      try {
        await Firebase.initializeApp(
          options: DefaultFirebaseOptions.currentPlatform,
        );
        // Non-blocking fire-and-forget Firebase configurations
        fb.FirebaseAuth.instance.setLanguageCode('id').catchError((_) {});
        FirebaseFirestore.instance.settings = const Settings(
          persistenceEnabled: true,
          cacheSizeBytes: 104857600,
        );
      } catch (e) {
        if (kDebugMode) {
          debugPrint('Firebase initialization warning: $e');
        }
      }
    }(),
    () async {
      if (SupabaseConfig.isConfigured) {
        try {
          await Supabase.initialize(
            url: SupabaseConfig.url,
            publishableKey: SupabaseConfig.anonKey,
          );
        } catch (e) {
          if (kDebugMode) {
            debugPrint('Supabase initialization warning: $e');
          }
        }
      }
    }(),
  ]);

  Future<String?> firebaseTokenProvider({bool forceRefresh = false}) async {
    if (Firebase.apps.isEmpty) return null;
    final user = fb.FirebaseAuth.instance.currentUser;
    if (user == null) return null;
    return user.getIdToken(forceRefresh);
  }

  SupabaseClientRegistry? supabaseRegistry;
  if (SupabaseConfig.isConfigured) {
    SupabaseClient? legacyClient;
    try {
      legacyClient = Supabase.instance.client;
    } catch (_) {
      legacyClient = null;
    }
    if (legacyClient != null) {
      supabaseRegistry = SupabaseClientRegistry.create(
        url: SupabaseConfig.url,
        anonKey: SupabaseConfig.anonKey,
        legacyClient: legacyClient,
        firebaseTokenProvider: firebaseTokenProvider,
      );
    }
  }

  // Lazy-initialized on first scanner invocation (avoids ~9.6 MB native load during Splash/Auth/Admin)
  final yoloDetector = YoloDetector();

  final storageService = SupabaseStorageService(
    registry: supabaseRegistry,
    authMode: SupabaseConfig.activeAuthMode,
    firebaseTokenProvider: firebaseTokenProvider,
  );
  final apiClient = ApiClient();
  final authRepository = AuthRepository(
    apiClient,
    null,
    null,
    null,
    storageService,
  );
  // Share storageService so signed URL cache is properly evicted on logout
  final profileRepository = ProfileRepository(
    apiClient,
    null,
    null,
    storageService,
  );
  final foodRepository = FoodRepository(apiClient, null, yoloDetector);
  final mealRepository = MealRepository(
    apiClient,
    null,
    null,
    foodRepository,
    storageService,
  );
  final dashboardRepository = DashboardRepository(apiClient);
  final articleRepository = ArticleRepository(client: apiClient);

  final authProvider = AuthProvider(authRepository);
  final profileProvider = ProfileProvider(profileRepository);
  final dashboardProvider = DashboardProvider(dashboardRepository);
  final scanFlowProvider = ScanFlowProvider(
    foodRepository: foodRepository,
    mealRepository: mealRepository,
    storageService: storageService,
  );
  final mealHistoryProvider = MealHistoryProvider(mealRepository);

  authProvider.onLogout = () {
    dashboardRepository.invalidateUserCache();
    dashboardProvider.clear();
    profileProvider.clear();
    scanFlowProvider.reset();
    mealHistoryProvider.clear();
    foodRepository.invalidateCache();
    articleRepository.invalidateCache();
    storageService.clearUrlCache();
  };

  profileProvider.onProfileUpdated = () {
    dashboardRepository.invalidateUserCache();
    if (profileProvider.dailyTarget != null) {
      dashboardProvider.updateTargetFromBiodata(profileProvider.dailyTarget!);
    } else if (!profileProvider.hasProfile) {
      dashboardProvider.handleBiodataDeleted();
    }
  };

  apiClient.onUnauthorized = () {
    authProvider.handleSessionExpired();
    navigatorKey.currentState?.pushNamedAndRemoveUntil(
      AppRoutes.login,
      (route) => false,
    );
  };

  runApp(
    MultiProvider(
      providers: [
        Provider<ApiClient>.value(value: apiClient),
        Provider<SupabaseStorageService>.value(value: storageService),
        Provider<YoloDetector>.value(value: yoloDetector),
        Provider<AuthRepository>.value(value: authRepository),
        Provider<ProfileRepository>.value(value: profileRepository),
        Provider<FoodRepository>.value(value: foodRepository),
        Provider<MealRepository>.value(value: mealRepository),
        Provider<DashboardRepository>.value(value: dashboardRepository),
        Provider<ArticleRepository>.value(value: articleRepository),
        ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
        ChangeNotifierProvider<ProfileProvider>.value(value: profileProvider),
        ChangeNotifierProvider<DashboardProvider>.value(
          value: dashboardProvider,
        ),
        ChangeNotifierProvider<ScanFlowProvider>.value(
          value: scanFlowProvider,
        ),
        ChangeNotifierProvider<MealHistoryProvider>.value(
          value: mealHistoryProvider,
        ),
      ],
      child: const OopsieEatsApp(),
    ),
  );
}

class OopsieEatsApp extends StatelessWidget {
  const OopsieEatsApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: AppConfig.appName,
      debugShowCheckedModeBanner: false,
      themeMode: ThemeMode.light,
      navigatorKey: navigatorKey,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      onGenerateRoute: (settings) {
        final auth = context.read<AuthProvider>();

        // Profile completion guard: If user is authenticated
        // and has not completed biodata profile, protect core feature routes.
        final isProtectedFeature =
            settings.name == AppRoutes.dashboard ||
            settings.name == AppRoutes.articles ||
            settings.name == AppRoutes.profile ||
            settings.name == AppRoutes.scanner ||
            settings.name == AppRoutes.detectionConfirm ||
            settings.name == AppRoutes.portionInput ||
            settings.name == AppRoutes.mealResult ||
            settings.name == AppRoutes.mealHistory ||
            settings.name == AppRoutes.mealDetail;

        final profileProvider = context.read<ProfileProvider>();
        final isProfileCompleted =
            auth.isProfileComplete || profileProvider.isProfileComplete;

        if (auth.isLoggedIn &&
            !isProfileCompleted &&
            isProtectedFeature) {
          return MaterialPageRoute(
            settings: const RouteSettings(name: AppRoutes.completeProfile),
            builder: (_) => const CompleteProfileScreen(),
          );
        }

        switch (settings.name) {
          case AppRoutes.initial:
            return MaterialPageRoute(builder: (_) => const SplashScreen());
          case AppRoutes.onboarding:
            return MaterialPageRoute(builder: (_) => const OnboardingScreen());
          case AppRoutes.login:
            return MaterialPageRoute(builder: (_) => const LoginScreen());
          case AppRoutes.register:
            return MaterialPageRoute(builder: (_) => const RegisterScreen());
          case AppRoutes.completeProfile:
            return MaterialPageRoute(
              settings: settings,
              builder: (_) => const CompleteProfileScreen(),
            );
          case AppRoutes.dashboard:
            return MaterialPageRoute(builder: (_) => const DashboardScreen());
          case AppRoutes.articles:
            return MaterialPageRoute(
              builder: (_) =>
                  const DashboardScreen(initialTab: NeoNavTab.article),
            );
          case AppRoutes.profile:
            return MaterialPageRoute(
              builder: (_) =>
                  const DashboardScreen(initialTab: NeoNavTab.profile),
            );
          case AppRoutes.scanner:
            return MaterialPageRoute(builder: (_) => const ScannerScreen());
          case AppRoutes.detectionConfirm:
            return MaterialPageRoute(
              builder: (_) => const DetectionConfirmationScreen(),
            );
          case AppRoutes.portionInput:
            return MaterialPageRoute(
              builder: (_) => const PortionInputScreen(),
            );
          case AppRoutes.mealResult:
            return MaterialPageRoute(builder: (_) => const MealResultScreen());
          case AppRoutes.mealHistory:
            return MaterialPageRoute(
              builder: (_) =>
                  const DashboardScreen(initialTab: NeoNavTab.history),
            );
          case AppRoutes.mealDetail:
            final args = settings.arguments;
            final mealId = args is int ? args : 0;
            return MaterialPageRoute(
              builder: (_) => MealDetailScreen(mealId: mealId),
            );
          case AppRoutes.articleDetail:
            final args = settings.arguments;
            if (args is! ArticleItem) {
              return MaterialPageRoute(
                builder: (_) =>
                    const DashboardScreen(initialTab: NeoNavTab.article),
              );
            }
            return MaterialPageRoute(
              builder: (_) => ArticleDetailScreen(article: args),
            );
          case AppRoutes.biodata:
            return MaterialPageRoute(builder: (_) => const BiodataScreen());
          case AppRoutes.accountSettings:
            return MaterialPageRoute(
              builder: (_) => const AccountSettingsScreen(),
            );
          case AppRoutes.deleteAccount:
            return MaterialPageRoute(
              builder: (_) => const DeleteAccountScreen(),
            );
          case AppRoutes.about:
            return MaterialPageRoute(builder: (_) => const AboutScreen());
          default:
            return MaterialPageRoute(builder: (_) => const LoginScreen());
        }
      },
    );
  }
}
