import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';

/// Session snapshot restored during app startup.
class AuthSessionSnapshot {
  final bool isLoggedIn;
  final String? role;
  final String? name;
  final String? email;
  final bool? isProfileComplete;

  const AuthSessionSnapshot({
    required this.isLoggedIn,
    this.role,
    this.name,
    this.email,
    this.isProfileComplete,
  });
}

class CheckAuthStatusUseCase {
  final IAuthRepository _repository;

  const CheckAuthStatusUseCase(this._repository);

  Future<Result<AuthSessionSnapshot>> call() async {
    try {
      await _repository.clearLegacyBiometricData();
    } catch (_) {
      // Safe best-effort cleanup for users upgrading from older builds.
    }

    final loggedInResult = await _repository.isLoggedIn();
    return loggedInResult.fold(
      onFailure: (failure) => Err(failure),
      onSuccess: (loggedIn) async {
        if (!loggedIn) {
          return const Success(AuthSessionSnapshot(isLoggedIn: false));
        }
        final role = await _repository.getRole();
        final isProfileComplete = _repository.isProfileCompleteSnapshot;
        final name = await _repository.getUserName();
        final email = await _repository.getUserEmail();
        return Success(
          AuthSessionSnapshot(
            isLoggedIn: true,
            role: role,
            name: name,
            email: email,
            isProfileComplete: isProfileComplete,
          ),
        );
      },
    );
  }
}

class LoginWithEmailUseCase {
  final IAuthRepository _repository;

  const LoginWithEmailUseCase(this._repository);

  Future<Result<User>> call({
    required String email,
    required String password,
  }) async {
    final cleanEmail = email.trim();
    if (cleanEmail.isEmpty || !cleanEmail.contains('@')) {
      return const Err(
        ValidationFailure(message: 'Masukkan alamat email yang valid.'),
      );
    }
    if (password.isEmpty) {
      return const Err(
        ValidationFailure(message: 'Kata sandi wajib diisi.'),
      );
    }
    return _repository.login(email: cleanEmail, password: password);
  }
}

class LoginWithGoogleUseCase {
  final IAuthRepository _repository;

  const LoginWithGoogleUseCase(this._repository);

  Future<Result<User?>> call() => _repository.loginWithGoogle();
}

class RegisterUserUseCase {
  final IAuthRepository _repository;

  const RegisterUserUseCase(this._repository);

  Future<Result<User>> call({
    required String email,
    required String password,
    required String fullName,
  }) async {
    final cleanEmail = email.trim();
    final cleanName = fullName.trim();

    if (cleanName.isEmpty) {
      return const Err(
        ValidationFailure(message: 'Nama lengkap wajib diisi.'),
      );
    }
    if (cleanEmail.isEmpty || !cleanEmail.contains('@')) {
      return const Err(
        ValidationFailure(message: 'Masukkan alamat email yang valid.'),
      );
    }
    if (password.length < 8) {
      return const Err(
        ValidationFailure(message: 'Kata sandi minimal 8 karakter.'),
      );
    }

    return _repository.register(
      email: cleanEmail,
      password: password,
      fullName: cleanName,
    );
  }
}

class SendPasswordResetUseCase {
  final IAuthRepository _repository;

  const SendPasswordResetUseCase(this._repository);

  Future<Result<void>> call(String email) async {
    final cleanEmail = email.trim();
    if (cleanEmail.isEmpty || !cleanEmail.contains('@')) {
      return const Err(
        ValidationFailure(message: 'Masukkan alamat email yang valid.'),
      );
    }
    return _repository.sendPasswordResetEmail(cleanEmail);
  }
}

class LogoutUseCase {
  final IAuthRepository _repository;

  const LogoutUseCase(this._repository);

  Future<Result<void>> call() => _repository.logout();
}

class CheckOnboardingStatusUseCase {
  final IAuthRepository _repository;

  const CheckOnboardingStatusUseCase(this._repository);

  Future<bool> call() => _repository.hasCompletedOnboarding();
}

class CompleteOnboardingUseCase {
  final IAuthRepository _repository;

  const CompleteOnboardingUseCase(this._repository);

  Future<void> call() => _repository.saveOnboardingCompleted(true);
}
