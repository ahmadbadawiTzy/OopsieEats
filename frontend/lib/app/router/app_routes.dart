/// Centralized route path definitions for OopsieEats.
class AppRoutes {
  const AppRoutes._();

  static const String initial = '/';
  static const String onboarding = '/onboarding';
  static const String login = '/login';
  static const String register = '/register';
  static const String dashboard = '/dashboard';
  static const String profile = '/profile';
  static const String scanner = '/scanner';
  static const String detectionConfirm = '/scanner/confirm';
  static const String portionInput = '/scanner/portion';
  static const String mealResult = '/scanner/result';
  static const String mealHistory = '/meals';
  static const String mealDetail = '/meals/detail';

  // Edukasi
  static const String articles = '/articles';
  static const String articleDetail = '/article/detail';

  // Biodata, Pengaturan & Tentang
  static const String completeProfile = '/complete-profile';
  static const String biodata = '/profile/biodata';
  static const String accountSettings = '/profile/settings/account';
  static const String deleteAccount = '/profile/settings/account/delete';
  static const String about = '/about';
}
