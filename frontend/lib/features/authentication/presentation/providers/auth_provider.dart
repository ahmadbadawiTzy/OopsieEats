import 'package:flutter/foundation.dart';
import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/features/account_deletion/domain/repositories/account_deletion_repository_contract.dart';
import 'package:oopsieeats/features/account_deletion/domain/usecases/delete_account_usecase.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/domain/usecases/auth_usecases.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';

/// Explicit lifecycle states for OopsieEats authentication.
enum AuthLifecycleState {
  initializing,
  unauthenticated,
  authenticating,
  authenticated,
  sessionExpired,
  error;

  static const AuthLifecycleState uninitialized =
      AuthLifecycleState.initializing;
}

/// Clean Architecture Presentation Provider for Authentication, Onboarding State,
/// and Account Deletion orchestration. Communicates strictly via Domain UseCases.
class AuthProvider extends ChangeNotifier {
  final IAuthRepository _authRepository;
  final CheckAuthStatusUseCase _checkAuthStatus;
  final LoginWithEmailUseCase _loginWithEmail;
  final LoginWithGoogleUseCase _loginWithGoogle;
  final RegisterUserUseCase _registerUser;
  final SendPasswordResetUseCase _sendPasswordReset;
  final LogoutUseCase _logout;
  final CheckOnboardingStatusUseCase _checkOnboardingStatus;
  final CompleteOnboardingUseCase _completeOnboarding;
  final DeleteAccountUseCase? _deleteAccount;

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
  bool? _savedIsProfileComplete;
  VoidCallback? onLogout;

  AuthProvider(
    IAuthRepository authRepository, {
    IAccountDeletionRepository? accountDeletionRepository,
    CheckAuthStatusUseCase? checkAuthStatus,
    LoginWithEmailUseCase? loginWithEmail,
    LoginWithGoogleUseCase? loginWithGoogle,
    RegisterUserUseCase? registerUser,
    SendPasswordResetUseCase? sendPasswordReset,
    LogoutUseCase? logout,
    CheckOnboardingStatusUseCase? checkOnboardingStatus,
    CompleteOnboardingUseCase? completeOnboarding,
    DeleteAccountUseCase? deleteAccount,
  }) : _authRepository = authRepository,
       _checkAuthStatus =
           checkAuthStatus ?? CheckAuthStatusUseCase(authRepository),
       _loginWithEmail = loginWithEmail ?? LoginWithEmailUseCase(authRepository),
       _loginWithGoogle =
           loginWithGoogle ?? LoginWithGoogleUseCase(authRepository),
       _registerUser = registerUser ?? RegisterUserUseCase(authRepository),
       _sendPasswordReset =
           sendPasswordReset ?? SendPasswordResetUseCase(authRepository),
       _logout = logout ?? LogoutUseCase(authRepository),
       _checkOnboardingStatus =
           checkOnboardingStatus ??
           CheckOnboardingStatusUseCase(authRepository),
       _completeOnboarding =
           completeOnboarding ?? CompleteOnboardingUseCase(authRepository),
       _deleteAccount =
           deleteAccount ??
           (accountDeletionRepository != null
               ? DeleteAccountUseCase(accountDeletionRepository)
               : null);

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
  bool get isProfileComplete =>
      _currentUser?.isProfileComplete ?? _savedIsProfileComplete ?? false;

  // --- Provider Introspection ---
  List<String> get signInProviders => _authRepository.getSignInProviders();
  bool get hasPasswordProvider => _authRepository.hasPasswordProvider();
  bool get hasGoogleProvider => _authRepository.hasGoogleProvider();
  String get primaryProviderId => _authRepository.getPrimaryProviderId();

  Future<bool> hasCompletedOnboarding() async {
    try {
      return await _checkOnboardingStatus();
    } catch (_) {
      return false;
    }
  }

  Future<void> completeOnboarding() async {
    try {
      await _completeOnboarding();
    } catch (_) {
      // Fail-open so user is never trapped on onboarding screen.
    }
  }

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
    _savedIsProfileComplete = true;
    notifyListeners();
  }

  void clearProfileCompletion() {
    _savedIsProfileComplete = false;
    if (_currentUser != null) {
      _currentUser = _currentUser!.copyWith(
        isProfileComplete: false,
        clearProfile: true,
      );
    }
    notifyListeners();
  }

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

  void clearError() {
    _errorMessage = null;
    _errorCode = null;
    notifyListeners();
  }

  void setCurrentUser(User user) {
    _currentUser = user;
    _isLoggedIn = true;
    _savedRole = user.role;
    _savedName = user.fullName;
    _savedEmail = user.email;
    _savedIsProfileComplete = user.isProfileComplete;
    notifyListeners();
  }

  Future<void> checkAuthStatus() async {
    _isLoading = true;
    _lifecycleState = AuthLifecycleState.authenticating;
    notifyListeners();

    try {
      final result = await _checkAuthStatus();
      result.fold(
        onFailure: (failure) {
          _resetSessionState();
          _applyFailure(failure);
          _lifecycleState = failure.code == 'SESSION_EXPIRED'
              ? AuthLifecycleState.sessionExpired
              : AuthLifecycleState.unauthenticated;
          if (failure.code == 'ACCOUNT_DEACTIVATED' ||
              failure.code == 'SESSION_EXPIRED') {
            onLogout?.call();
          }
        },
        onSuccess: (snapshot) {
          if (snapshot.isLoggedIn) {
            _isLoggedIn = true;
            _savedRole = snapshot.role;
            _savedName = snapshot.name;
            _savedEmail = snapshot.email;
            if (snapshot.isProfileComplete != null) {
              _savedIsProfileComplete = snapshot.isProfileComplete;
              if (_currentUser != null) {
                _currentUser = _currentUser!.copyWith(
                  isProfileComplete: snapshot.isProfileComplete,
                );
              }
            }
            _lifecycleState = AuthLifecycleState.authenticated;
          } else {
            _resetSessionState();
            _lifecycleState = AuthLifecycleState.unauthenticated;
          }
        },
      );
    } catch (e) {
      final failure = ErrorMapper.mapException(e);
      _resetSessionState();
      if (failure.code == 'ACCOUNT_DEACTIVATED' ||
          failure.code == 'SESSION_EXPIRED') {
        _applyFailure(failure);
        _lifecycleState = failure.code == 'SESSION_EXPIRED'
            ? AuthLifecycleState.sessionExpired
            : AuthLifecycleState.unauthenticated;
        onLogout?.call();
      } else {
        _lifecycleState = AuthLifecycleState.unauthenticated;
      }
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<void> switchAccount() async {
    _isLoading = true;
    _lifecycleState = AuthLifecycleState.authenticating;
    notifyListeners();

    try {
      await _logout();
    } catch (_) {}

    _resetSessionState();
    _lifecycleState = AuthLifecycleState.unauthenticated;
    onLogout?.call();
    _isLoading = false;
    notifyListeners();
  }

  Future<User?> login(String email, String password) async {
    _isLoading = true;
    _errorMessage = null;
    _errorCode = null;
    _lifecycleState = AuthLifecycleState.authenticating;
    notifyListeners();

    try {
      final result = await _loginWithEmail(email: email, password: password);
      final loggedUser = result.fold<User?>(
        onFailure: (failure) {
          _applyFailure(failure);
          _lifecycleState = AuthLifecycleState.unauthenticated;
          return null;
        },
        onSuccess: (user) {
          _isLoggedIn = true;
          _currentUser = user;
          _savedRole = user.role;
          _savedName = user.fullName;
          _savedEmail = user.email;
          _savedIsProfileComplete = user.isProfileComplete;
          _lifecycleState = AuthLifecycleState.authenticated;
          return user;
        },
      );
      return loggedUser;
    } catch (_) {
      _errorMessage = 'Gagal terhubung ke server.';
      _lifecycleState = AuthLifecycleState.unauthenticated;
      return null;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<User?> loginWithGoogle() async {
    _isGoogleLoading = true;
    _errorMessage = null;
    _errorCode = null;
    _lifecycleState = AuthLifecycleState.authenticating;
    notifyListeners();

    try {
      final result = await _loginWithGoogle();
      final loggedUser = result.fold<User?>(
        onFailure: (failure) {
          _applyFailure(failure);
          _lifecycleState = AuthLifecycleState.unauthenticated;
          return null;
        },
        onSuccess: (user) {
          if (user == null) {
            _lifecycleState = AuthLifecycleState.unauthenticated;
            return null;
          }
          _isLoggedIn = true;
          _currentUser = user;
          _savedRole = user.role;
          _savedName = user.fullName;
          _savedEmail = user.email;
          _savedIsProfileComplete = user.isProfileComplete;
          _lifecycleState = AuthLifecycleState.authenticated;
          return user;
        },
      );
      return loggedUser;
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
      final result = await _sendPasswordReset(email);
      final ok = result.fold<bool>(
        onFailure: (failure) {
          _applyFailure(failure);
          return false;
        },
        onSuccess: (_) => true,
      );
      return ok;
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
      final result = await _registerUser(
        email: email,
        password: password,
        fullName: fullName,
      );
      final loggedUser = result.fold<User?>(
        onFailure: (failure) {
          _applyFailure(failure);
          _lifecycleState = AuthLifecycleState.unauthenticated;
          return null;
        },
        onSuccess: (user) {
          _isLoggedIn = true;
          _currentUser = user;
          _savedRole = user.role;
          _savedName = user.fullName;
          _savedEmail = user.email;
          _savedIsProfileComplete = user.isProfileComplete;
          _lifecycleState = AuthLifecycleState.authenticated;
          return user;
        },
      );
      return loggedUser;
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
      await _logout();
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
    final useCase = _deleteAccount;
    if (useCase == null) {
      _errorCode = 'SERVICE_UNAVAILABLE';
      _errorMessage = 'Layanan penghapusan akun belum tersedia.';
      notifyListeners();
      return false;
    }

    _isLoading = true;
    _errorMessage = null;
    _errorCode = null;
    notifyListeners();

    try {
      final result = await useCase(
        password: password,
        useGoogleReauth: useGoogleReauth,
      );
      final ok = result.fold<bool>(
        onFailure: (failure) {
          _applyFailure(failure);
          return false;
        },
        onSuccess: (_) {
          _resetSessionState();
          _lifecycleState = AuthLifecycleState.unauthenticated;
          onLogout?.call();
          return true;
        },
      );
      return ok;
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

  void _applyFailure(Failure failure) {
    _errorCode = failure.code;
    _errorMessage = ErrorMapper.sanitizeMessage(failure.userMessage);
  }

  void _resetSessionState() {
    _isLoggedIn = false;
    _currentUser = null;
    _savedRole = null;
    _savedName = null;
    _savedEmail = null;
    _savedIsProfileComplete = null;
    _errorMessage = null;
    _errorCode = null;
  }
}
