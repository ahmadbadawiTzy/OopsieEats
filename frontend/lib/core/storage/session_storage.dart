/// Pure-Dart contract for local secure session & onboarding persistence.
/// Decouples Domain and Data layers from `flutter_secure_storage`.
abstract interface class SessionStorage {
  void Function()? get onUnauthorized;
  set onUnauthorized(void Function()? callback);

  Future<void> saveToken(String token);
  Future<String?> getToken();

  Future<void> saveUserSession({
    required String role,
    required String name,
    required String email,
  });

  Future<String?> getRole();
  Future<String?> getUserName();
  Future<String?> getUserEmail();

  Future<void> clearLegacyBiometricData();

  Future<void> saveOnboardingCompleted(bool completed);
  Future<bool> hasCompletedOnboarding();

  Future<void> clearToken();
}
