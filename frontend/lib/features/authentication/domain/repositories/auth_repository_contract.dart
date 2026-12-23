import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';

/// Pure-Dart Domain Repository Contract for Authentication & Session Lifecycle.
abstract interface class IAuthRepository {
  Future<Result<User>> register({
    required String email,
    required String password,
    required String fullName,
  });

  Future<Result<User>> login({
    required String email,
    required String password,
  });

  Future<Result<User?>> loginWithGoogle();

  Future<Result<void>> logout();

  Future<Result<void>> sendPasswordResetEmail(String email);

  Future<void> clearLegacyBiometricData();

  Future<Result<bool>> isLoggedIn();
  Future<String?> getRole();
  bool? get isProfileCompleteSnapshot;
  Future<String?> getUserName();
  Future<String?> getUserEmail();

  /// Onboarding local state (persisted via SessionStorage, never directly from UI).
  Future<bool> hasCompletedOnboarding();
  Future<void> saveOnboardingCompleted(bool completed);

  /// Active authentication provider introspection for sensitive actions.
  List<String> getSignInProviders();
  bool hasPasswordProvider();
  bool hasGoogleProvider();
  String getPrimaryProviderId();
}
