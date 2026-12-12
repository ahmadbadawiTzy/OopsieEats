import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:oopsieeats/app/router/app_routes.dart';
import 'package:oopsieeats/features/account_deletion/presentation/pages/delete_account_screen.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';
import 'package:oopsieeats/features/articles/presentation/pages/article_detail_screen.dart';
import 'package:oopsieeats/features/authentication/presentation/pages/complete_profile_screen.dart';
import 'package:oopsieeats/features/authentication/presentation/pages/login_screen.dart';
import 'package:oopsieeats/features/authentication/presentation/pages/register_screen.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/biodata/presentation/pages/biodata_screen.dart';
import 'package:oopsieeats/features/dashboard/presentation/pages/dashboard_screen.dart';
import 'package:oopsieeats/features/food_scanning/presentation/pages/detection_confirmation_screen.dart';
import 'package:oopsieeats/features/food_scanning/presentation/pages/meal_result_screen.dart';
import 'package:oopsieeats/features/food_scanning/presentation/pages/portion_input_screen.dart';
import 'package:oopsieeats/features/food_scanning/presentation/pages/scanner_screen.dart';
import 'package:oopsieeats/features/meal_history/presentation/pages/meal_detail_screen.dart';
import 'package:oopsieeats/features/onboarding/presentation/pages/onboarding_screen.dart';
import 'package:oopsieeats/features/profile/presentation/pages/about_screen.dart';
import 'package:oopsieeats/features/profile/presentation/providers/profile_provider.dart';
import 'package:oopsieeats/features/settings/presentation/pages/account_settings_screen.dart';
import 'package:oopsieeats/features/splash/presentation/pages/splash_screen.dart';
import 'package:oopsieeats/shared/neo/neo.dart';

/// Global root navigator key used for session-expiration redirects.
final GlobalKey<NavigatorState> navigatorKey = GlobalKey<NavigatorState>();

/// Centralized router with mandatory biodata completion route guard.
class AppRouter {
  const AppRouter._();

  static const Set<String> _protectedFeatureRoutes = {
    AppRoutes.dashboard,
    AppRoutes.articles,
    AppRoutes.profile,
    AppRoutes.scanner,
    AppRoutes.detectionConfirm,
    AppRoutes.portionInput,
    AppRoutes.mealResult,
    AppRoutes.mealHistory,
    AppRoutes.mealDetail,
  };

  static Route<dynamic> onGenerateRoute(
    BuildContext context,
    RouteSettings settings,
  ) {
    final auth = context.read<AuthProvider>();
    final profileProvider = context.read<ProfileProvider>();
    final isProfileCompleted =
        auth.isProfileComplete || profileProvider.isProfileComplete;

    if (auth.isLoggedIn &&
        !isProfileCompleted &&
        _protectedFeatureRoutes.contains(settings.name)) {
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
  }
}
