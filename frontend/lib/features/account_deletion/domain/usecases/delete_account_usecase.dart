import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/account_deletion/domain/repositories/account_deletion_repository_contract.dart';

/// Domain Use Case orchestrating self-service account deletion with input validation.
class DeleteAccountUseCase {
  final IAccountDeletionRepository _repository;

  const DeleteAccountUseCase(this._repository);

  Future<Result<void>> call({
    String? password,
    bool useGoogleReauth = false,
  }) async {
    if (!useGoogleReauth && password != null && password.trim().isEmpty) {
      return const Err(
        ValidationFailure(
          message: 'Masukkan kata sandi Anda untuk verifikasi penghapusan akun.',
        ),
      );
    }

    return _repository.deleteAccount(
      password: password,
      useGoogleReauth: useGoogleReauth,
    );
  }
}
