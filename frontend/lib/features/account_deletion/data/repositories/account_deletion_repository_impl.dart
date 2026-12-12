import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/account_deletion/data/datasources/remote/account_deletion_remote_datasource.dart';
import 'package:oopsieeats/features/account_deletion/domain/repositories/account_deletion_repository_contract.dart';

/// Clean Architecture Repository Implementation for Self-Service Account Deletion.
class AccountDeletionRepositoryImpl implements IAccountDeletionRepository {
  final AccountDeletionRemoteDataSource _remoteDataSource;

  const AccountDeletionRepositoryImpl(this._remoteDataSource);

  @override
  Future<Result<void>> deleteAccount({
    String? password,
    bool useGoogleReauth = false,
  }) async {
    try {
      await _remoteDataSource.executeAccountDeletion(
        password: password,
        useGoogleReauth: useGoogleReauth,
      );
      return const Success(null);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal menghapus akun.',
        ),
      );
    }
  }
}
