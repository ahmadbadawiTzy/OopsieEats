/// Base sealed hierarchy for all Domain Layer failures.
/// Pure Dart — never exposes raw backend exceptions, tokens, or stack traces.
sealed class Failure {
  final String code;
  final String message;
  final int? statusCode;

  const Failure({
    required this.code,
    required this.message,
    this.statusCode,
  });

  /// Safe, user-facing Indonesian error message for Presentation Layer.
  String get userMessage => message;

  @override
  String toString() => '$runtimeType(code: $code, message: $message)';

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is Failure &&
          runtimeType == other.runtimeType &&
          code == other.code &&
          message == other.message &&
          statusCode == other.statusCode;

  @override
  int get hashCode => Object.hash(runtimeType, code, message, statusCode);
}

final class AuthFailure extends Failure {
  const AuthFailure({
    required super.code,
    required super.message,
    super.statusCode = 401,
  });
}

final class NetworkFailure extends Failure {
  const NetworkFailure({
    super.code = 'NETWORK_ERROR',
    super.message = 'Gagal terhubung ke server. Periksa koneksi internet Anda.',
    super.statusCode = 503,
  });
}

final class ServerFailure extends Failure {
  const ServerFailure({
    super.code = 'SERVER_ERROR',
    super.message = 'Terjadi kesalahan pada sistem. Silakan coba lagi.',
    super.statusCode = 500,
  });
}

final class StorageFailure extends Failure {
  const StorageFailure({
    required super.code,
    required super.message,
    super.statusCode = 500,
  });
}

final class ValidationFailure extends Failure {
  const ValidationFailure({
    super.code = 'VALIDATION_ERROR',
    required super.message,
    super.statusCode = 422,
  });
}

final class NotFoundFailure extends Failure {
  const NotFoundFailure({
    required super.code,
    required super.message,
    super.statusCode = 404,
  });
}

final class MlFailure extends Failure {
  const MlFailure({
    required super.code,
    required super.message,
    super.statusCode = 503,
  });
}
