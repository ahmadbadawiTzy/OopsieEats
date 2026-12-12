import 'package:oopsieeats/core/storage/session_storage.dart';

/// Local DataSource for authentication session cache & onboarding state.
class AuthLocalDataSource {
  final SessionStorage _storage;

  const AuthLocalDataSource(this._storage);

  Future<void> saveToken(String token) => _storage.saveToken(token);
  Future<String?> getToken() => _storage.getToken();

  Future<void> saveUserSession({
    required String role,
    required String name,
    required String email,
  }) => _storage.saveUserSession(role: role, name: name, email: email);

  Future<String?> getRole() => _storage.getRole();
  Future<String?> getUserName() => _storage.getUserName();
  Future<String?> getUserEmail() => _storage.getUserEmail();

  Future<void> clearLegacyBiometricData() async {
    try {
      await _storage.clearLegacyBiometricData();
    } catch (_) {}
  }

  Future<bool> hasCompletedOnboarding() => _storage.hasCompletedOnboarding();
  Future<void> saveOnboardingCompleted(bool completed) =>
      _storage.saveOnboardingCompleted(completed);

  Future<void> clearSession() => _storage.clearToken();
}
