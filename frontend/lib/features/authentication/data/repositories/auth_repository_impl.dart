import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/authentication/data/datasources/local/auth_local_datasource.dart';
import 'package:oopsieeats/features/authentication/data/datasources/remote/firebase_auth_remote_datasource.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';

/// Clean Architecture Repository Implementation for Authentication & Session Lifecycle.
class AuthRepositoryImpl implements IAuthRepository {
  final FirebaseAuthRemoteDataSource _remoteDataSource;
  final AuthLocalDataSource _localDataSource;
  bool? _lastKnownProfileComplete;

  AuthRepositoryImpl({
    required FirebaseAuthRemoteDataSource remoteDataSource,
    required AuthLocalDataSource localDataSource,
  }) : _remoteDataSource = remoteDataSource,
       _localDataSource = localDataSource;

  @override
  bool? get isProfileCompleteSnapshot => _lastKnownProfileComplete;

  @override
  Future<Result<User>> register({
    required String email,
    required String password,
    required String fullName,
  }) async {
    try {
      final result = await _remoteDataSource.register(
        email: email,
        password: password,
        fullName: fullName,
      );
      await _localDataSource.saveToken(result.uid);
      await _localDataSource.saveUserSession(
        role: result.user.role,
        name: result.user.fullName,
        email: result.user.email,
      );
      _lastKnownProfileComplete = result.user.isProfileComplete;
      return Success(result.user);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Terjadi kesalahan sistem saat mendaftar.',
        ),
      );
    }
  }

  @override
  Future<Result<User>> login({
    required String email,
    required String password,
  }) async {
    try {
      final result = await _remoteDataSource.login(
        email: email,
        password: password,
        fallbackRole: _localDataSource.getRole,
        fallbackName: _localDataSource.getUserName,
      );
      await _localDataSource.saveToken(result.uid);
      await _localDataSource.saveUserSession(
        role: result.user.role,
        name: result.user.fullName,
        email: result.user.email,
      );
      _lastKnownProfileComplete = result.user.isProfileComplete;
      return Success(result.user);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Email atau kata sandi yang Anda masukkan salah.',
        ),
      );
    }
  }

  @override
  Future<Result<User?>> loginWithGoogle() async {
    try {
      final result = await _remoteDataSource.loginWithGoogle();
      if (result == null) {
        return const Success(null);
      }
      await _localDataSource.saveToken(result.uid);
      await _localDataSource.saveUserSession(
        role: result.user.role,
        name: result.user.fullName,
        email: result.user.email,
      );
      _lastKnownProfileComplete = result.user.isProfileComplete;
      return Success(result.user);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal terhubung ke layanan Google.',
        ),
      );
    }
  }

  @override
  Future<Result<void>> logout() async {
    try {
      await _remoteDataSource.signOut();
    } finally {
      _lastKnownProfileComplete = null;
      await _localDataSource.clearLegacyBiometricData();
      await _localDataSource.clearSession();
    }
    return const Success(null);
  }

  @override
  Future<Result<void>> sendPasswordResetEmail(String email) async {
    try {
      await _remoteDataSource.sendPasswordResetEmail(email);
      return const Success(null);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal mengirim instruksi pemulihan kata sandi.',
        ),
      );
    }
  }

  @override
  Future<void> clearLegacyBiometricData() =>
      _localDataSource.clearLegacyBiometricData();

  @override
  Future<Result<bool>> isLoggedIn() async {
    try {
      if (_remoteDataSource.currentFirebaseUser != null) {
        return const Success(true);
      }
      final token = await _localDataSource.getToken();
      return Success(token != null && token.isNotEmpty);
    } catch (e) {
      return Err(ErrorMapper.mapException(e));
    }
  }

  @override
  Future<String?> getRole() async {
    try {
      final snapshot = await _remoteDataSource.fetchServerRoleSnapshot();
      if (snapshot.isDeactivated) {
        _lastKnownProfileComplete = null;
        await _localDataSource.clearLegacyBiometricData();
        await _localDataSource.clearSession();
        throw AuthException(
          statusCode: 403,
          code: 'ACCOUNT_DEACTIVATED',
          message: 'Akun Anda telah dinonaktifkan oleh administrator.',
        );
      }
      _lastKnownProfileComplete = snapshot.isProfileComplete;
      if (snapshot.role != null && snapshot.role!.isNotEmpty) {
        await _localDataSource.saveUserSession(
          role: snapshot.role!,
          name: snapshot.fullName ?? '',
          email: snapshot.email ?? '',
        );
        return snapshot.role;
      }
    } on ApiException {
      rethrow;
    } catch (_) {
      // Offline fallback to cached session role.
    }
    return _localDataSource.getRole();
  }

  @override
  Future<String?> getUserName() async {
    return _remoteDataSource.currentFirebaseUser?.displayName ??
        await _localDataSource.getUserName();
  }

  @override
  Future<String?> getUserEmail() async {
    return _remoteDataSource.currentFirebaseUser?.email ??
        await _localDataSource.getUserEmail();
  }

  @override
  Future<bool> hasCompletedOnboarding() =>
      _localDataSource.hasCompletedOnboarding();

  @override
  Future<void> saveOnboardingCompleted(bool completed) =>
      _localDataSource.saveOnboardingCompleted(completed);

  @override
  List<String> getSignInProviders() => _remoteDataSource.getSignInProviders();

  @override
  bool hasPasswordProvider() => _remoteDataSource.hasPasswordProvider();

  @override
  bool hasGoogleProvider() => _remoteDataSource.hasGoogleProvider();

  @override
  String getPrimaryProviderId() => _remoteDataSource.getPrimaryProviderId();
}
