import 'package:flutter/material.dart';
import 'package:oopsieeats/core/error_handler.dart';
import 'package:oopsieeats/data/models/profile.dart';
import 'package:oopsieeats/data/models/user.dart';
import 'package:oopsieeats/data/repositories/auth_repository.dart';

/// Explicit lifecycle states for OopsieEats authentication.
enum AuthLifecycleState {
  /// Firebase or local repository is initializing and restoring persistent session.
  initializing,

  /// Clean state ready for identity login (Email/Password or Google).
  unauthenticated,

  /// Authentication or profile/role lookup is in progress.
  authenticating,

  /// User is verified, active, and authorized via persistent Firebase session.
  authenticated,

  /// Session invalidated by server or expired.
  sessionExpired,

  /// Fatal unrecoverable auth error.
  error;

  /// Backward-compatibility alias.
  static const AuthLifecycleState uninitialized =
      AuthLifecycleState.initializing;
}

class AuthProvider extends ChangeNotifier {
  final AuthRepository _repository;

  AuthLifecycleState _lifecycleState = AuthLifecycleState.initializing;
  bool _isLoggedIn = false;
  bool _isLoading = false;
  bool _isGoogleLoading = false;
  bool _isResetPasswordLoading = false;
  String? _errorMessage;
  String? _errorCode;
  User? _currentUser;
  String? _savedRole;
  String? _savedName;
  String? _savedEmail;
  VoidCallback? onLogout;

  AuthProvider(this._repository);

  // --- State Machine Getters ---
  AuthLifecycleState get lifecycleState => _lifecycleState;
  AuthLifecycleState get state => _lifecycleState;
  bool get isInitializing => _lifecycleState == AuthLifecycleState.initializing;
  bool get isUnauthenticated =>
      _lifecycleState == AuthLifecycleState.unauthenticated;
  bool get isAuthenticated =>
      _lifecycleState == AuthLifecycleState.authenticated;

  // --- Session & Loading Getters ---
  bool get isLoggedIn => _isLoggedIn;
  bool get isLoading =>
      _isLoading || _isGoogleLoading || _isResetPasswordLoading;
  bool get isEmailLoading => _isLoading;
  bool get isGoogleLoading => _isGoogleLoading;
  bool get isResetPasswordLoading => _isResetPasswordLoading;
  String? get errorMessage => _errorMessage;
  String? get errorCode => _errorCode;
  User? get currentUser => _currentUser;

  String get role => _currentUser?.role ?? _savedRole ?? 'user';
  String get name => _currentUser?.fullName ?? _savedName ?? 'User';
  String get email => _currentUser?.email ?? _savedEmail ?? '';

  bool get isConsumerUser => role.toLowerCase().trim() == 'user';
  bool get isCmsStaff =>
      UserRole.cmsStaffValues.contains(role.toLowerCase().trim());
  bool get isProfileComplete => _currentUser?.isProfileComplete ?? false;

  /// Provider-aware detection for sensitive operations (e.g., account deletion re-auth).
  List<String> get signInProviders => _repository.getSignInProviders();
  bool get hasPasswordProvider => _repository.hasPasswordProvider();
  bool get hasGoogleProvider => _repository.hasGoogleProvider();
  String get primaryProviderId => _repository.getPrimaryProviderId();

  /// Updates current user profile and synchronizes completion state in memory.
  void updateProfile(UserProfile profile, {String? fullName}) {
    final cleanName = fullName?.trim();
    if (cleanName != null && cleanName.isNotEmpty) {
      _savedName = cleanName;
    }
    if (_currentUser != null) {
      _currentUser = _currentUser!.copyWith(
        fullName: (cleanName != null && cleanName.isNotEmpty)
            ? cleanName
            : _currentUser!.fullName,
        profile: profile,
        status: AccountStatus.active.value,
        isProfileComplete: true,
      );
    } else {
      _currentUser = User(
        id: (_savedEmail ?? '').hashCode.abs(),
        email: _savedEmail ?? '',
        fullName: (cleanName != null && cleanName.isNotEmpty)
            ? cleanName
            : (_savedName ?? 'User'),
        role: _savedRole ?? 'user',
        status: AccountStatus.active.value,
        isActive: true,
        isProfileComplete: true,
        profile: profile,
      );
    }
    notifyListeners();
  }

  /// Updates or clears active in-memory user profile photo state across the entire app.
  void updateUserPhoto({
    String? photoUrl,
    String? photoPath,
    bool clearPhoto = false,
  }) {
    if (_currentUser != null) {
      _currentUser = _currentUser!.copyWith(
        photoUrl: photoUrl,
        photoPath: photoPath,
        clearPhoto: clearPhoto,
      );
    } else if (!clearPhoto && (photoUrl != null || photoPath != null)) {
      _currentUser = User(
        id: (_savedEmail ?? '').hashCode.abs(),
        email: _savedEmail ?? '',
        fullName: _savedName ?? 'User',
        role: _savedRole ?? 'user',
        isActive: true,
        photoUrl: photoUrl,
        photoPath: photoPath,
      );
    }
    notifyListeners();
  }

  /// Clears transient error banners/codes without mutating auth lifecycle state.
  void clearError() {
    _errorMessage = null;
    _errorCode = null;
    notifyListeners();
  }

  /// Sets or updates the active in-memory user instance.
  void setCurrentUser(User user) {
    _currentUser = user;
    _isLoggedIn = true;
    _savedRole = user.role;
    _savedName = user.fullName;
    _savedEmail = user.email;
    notifyListeners();
  }

  /// Evaluates persistent Firebase authentication state on app launch.
  /// Also silently clears any legacy biometric keys from older app versions
  /// without ever locking out the user or clearing Firebase credentials.
  Future<void> checkAuthStatus() async {
    _isLoading = true;
    _lifecycleState = AuthLifecycleState.authenticating;
    notifyListeners();

    try {
      // Safe legacy cleanup for users upgrading from older versions with biometric lock
      try {
        await _repository.clearLegacyBiometricData();
      } catch (_) {}

      _isLoggedIn = await _repository.isLoggedIn();
      if (_isLoggedIn) {
        _savedRole = await _repository.getRole();
        _savedName = await _repository.getUserName();
        _savedEmail = await _repository.getUserEmail();
        _lifecycleState = AuthLifecycleState.authenticated;
      } else {
        _resetSessionState();
        _lifecycleState = AuthLifecycleState.unauthenticated;
      }
    } on ApiException catch (e) {
      _resetSessionState();
      _errorCode = e.code;
      _setErrorMessage(e.friendlyMessage);
      _lifecycleState = e.code == 'SESSION_EXPIRED'
          ? AuthLifecycleState.sessionExpired
          : AuthLifecycleState.unauthenticated;
      if (e.code == 'ACCOUNT_DEACTIVATED' || e.code == 'SESSION_EXPIRED') {
        onLogout?.call();
      }
    } catch (_) {
      _resetSessionState();
      _lifecycleState = AuthLifecycleState.unauthenticated;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  /// Safely switches accounts by signing out, clearing local session & provider state,
  /// and transitioning cleanly to unauthenticated login state.
  Future<void> switchAccount() async {
    _isLoading = true;
    _lifecycleState = AuthLifecycleState.authenticating;
    notifyListeners();

    try {
      await _repository.logout();
    } catch (_) {}

    _resetSessionState();
    _lifecycleState = AuthLifecycleState.unauthenticated;
    onLogout?.call();
    _isLoading = false;
    notifyListeners();
  }

  /// Standard email/password login via Firebase Authentication.
  Future<User?> login(String email, String password) async {
    _isLoading = true;
    _errorMessage = null;
    _errorCode = null;
    _lifecycleState = AuthLifecycleState.authenticating;
    notifyListeners();

    try {
      final user = await _repository.login(email: email, password: password);
      _isLoggedIn = true;
      _currentUser = user;
      _savedRole = user.role;
      _savedName = user.fullName;
      _savedEmail = user.email;
      _lifecycleState = AuthLifecycleState.authenticated;
      return user;
    } on ApiException catch (e) {
      _errorCode = e.code;
      _setErrorMessage(e.friendlyMessage);
      _lifecycleState = AuthLifecycleState.unauthenticated;
      return null;
    } catch (_) {
      _errorMessage = 'Gagal terhubung ke server.';
      _lifecycleState = AuthLifecycleState.unauthenticated;
      return null;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  /// Google identity login via Firebase Authentication.
  Future<User?> loginWithGoogle() async {
    _isGoogleLoading = true;
    _errorMessage = null;
    _errorCode = null;
    _lifecycleState = AuthLifecycleState.authenticating;
    notifyListeners();

    try {
      final user = await _repository.loginWithGoogle();
      if (user == null) {
        // User intentionally cancelled Google account picker
        _lifecycleState = AuthLifecycleState.unauthenticated;
        return null;
      }
      _isLoggedIn = true;
      _currentUser = user;
      _savedRole = user.role;
      _savedName = user.fullName;
      _savedEmail = user.email;
      _lifecycleState = AuthLifecycleState.authenticated;
      return user;
    } on ApiException catch (e) {
      _errorCode = e.code;
      _setErrorMessage(e.friendlyMessage);
      _lifecycleState = AuthLifecycleState.unauthenticated;
      return null;
    } catch (_) {
      _errorMessage = 'Gagal terhubung ke layanan Google.';
      _lifecycleState = AuthLifecycleState.unauthenticated;
      return null;
    } finally {
      _isGoogleLoading = false;
      notifyListeners();
    }
  }

  Future<bool> sendPasswordResetEmail(String email) async {
    _isResetPasswordLoading = true;
    _errorMessage = null;
    _errorCode = null;
    notifyListeners();

    try {
      await _repository.sendPasswordResetEmail(email);
      return true;
    } on ApiException catch (e) {
      _errorCode = e.code;
      _setErrorMessage(e.friendlyMessage);
      return false;
    } catch (_) {
      _errorMessage = 'Gagal terhubung ke server pemulihan kata sandi.';
      return false;
    } finally {
      _isResetPasswordLoading = false;
      notifyListeners();
    }
  }

  Future<User?> register(String email, String password, String fullName) async {
    _isLoading = true;
    _errorMessage = null;
    _errorCode = null;
    _lifecycleState = AuthLifecycleState.authenticating;
    notifyListeners();

    try {
      await _repository.register(
        email: email,
        password: password,
        fullName: fullName,
      );
      final user = await _repository.login(email: email, password: password);
      _isLoggedIn = true;
      _currentUser = user;
      _savedRole = user.role;
      _savedName = user.fullName;
      _savedEmail = user.email;
      _lifecycleState = AuthLifecycleState.authenticated;
      return user;
    } on ApiException catch (e) {
      _errorCode = e.code;
      _setErrorMessage(e.friendlyMessage);
      _lifecycleState = AuthLifecycleState.unauthenticated;
      return null;
    } catch (_) {
      _errorMessage = 'Gagal terhubung ke server.';
      _lifecycleState = AuthLifecycleState.unauthenticated;
      return null;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<void> logout() async {
    try {
      await _repository.logout();
    } catch (_) {}
    _resetSessionState();
    _lifecycleState = AuthLifecycleState.unauthenticated;
    onLogout?.call();
    notifyListeners();
  }

  Future<bool> deleteAccount({
    String? password,
    bool useGoogleReauth = false,
  }) async {
    _isLoading = true;
    _errorMessage = null;
    _errorCode = null;
    notifyListeners();

    try {
      await _repository.deleteAccount(
        password: password,
        useGoogleReauth: useGoogleReauth,
      );
      _resetSessionState();
      _lifecycleState = AuthLifecycleState.unauthenticated;
      onLogout?.call();
      return true;
    } on ApiException catch (e) {
      _errorCode = e.code;
      _setErrorMessage(e.friendlyMessage);
      return false;
    } catch (_) {
      _errorCode = 'UNKNOWN_ERROR';
      _errorMessage = 'Gagal menghapus akun.';
      return false;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  void handleSessionExpired() {
    _resetSessionState();
    _errorCode = 'SESSION_EXPIRED';
    _errorMessage = 'Sesi Anda telah kedaluwarsa. Silakan login kembali.';
    _lifecycleState = AuthLifecycleState.sessionExpired;
    onLogout?.call();
    notifyListeners();
  }

  void _setErrorMessage(String? msg) {
    _errorMessage = msg != null
        ? AuthRepository.sanitizeErrorMessage(msg)
        : null;
  }

  void _resetSessionState() {
    _isLoggedIn = false;
    _currentUser = null;
    _savedRole = null;
    _savedName = null;
    _savedEmail = null;
    _errorMessage = null;
    _errorCode = null;
  }
}
