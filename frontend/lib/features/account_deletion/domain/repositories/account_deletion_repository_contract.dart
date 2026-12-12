import 'package:oopsieeats/core/result/result.dart';

/// Pure-Dart Domain Repository Contract for Self-Service Account Deletion.
/// Explicitly separated from [IAuthRepository] to respect Single Responsibility.
abstract interface class IAccountDeletionRepository {
  Future<Result<void>> deleteAccount({
    String? password,
    bool useGoogleReauth = false,
  });
}
