import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/core/failures/failure.dart';

/// Centralized mapper converting raw exceptions from Data/Infrastructure layers
/// into safe, typed Domain [Failure] objects.
class ErrorMapper {
  const ErrorMapper._();

  static String sanitizeMessage(
    String? raw, {
    String fallback = 'Terjadi kesalahan pada sistem. Silakan coba lagi.',
  }) => ApiException.sanitizeMessage(raw, fallback: fallback);

  static Failure mapException(
    Object error, {
    String fallbackMessage = 'Terjadi kesalahan pada sistem. Silakan coba lagi.',
  }) {
    if (error is Failure) return error;

    if (error is ApiException) {
      return _mapApiException(error);
    }

    if (error is FormatException) {
      return ValidationFailure(
        code: 'INVALID_FORMAT',
        message: sanitizeMessage(
          error.message,
          fallback: 'Format data tidak valid.',
        ),
      );
    }

    if (error is ArgumentError) {
      return ValidationFailure(
        code: 'VALIDATION_ERROR',
        message: sanitizeMessage(
          error.message?.toString(),
          fallback: 'Data yang dimasukkan tidak valid.',
        ),
      );
    }

    if (error is StateError) {
      return MlFailure(
        code: 'MODEL_UNAVAILABLE',
        message:
            'Model deteksi makanan belum siap. Anda dapat mencatat makanan secara manual.',
      );
    }

    return ServerFailure(
      code: 'UNKNOWN_ERROR',
      message: fallbackMessage,
    );
  }

  static Failure _mapApiException(ApiException e) {
    final friendly = e.friendlyMessage;
    final code = e.code;

    if (e is AuthException ||
        code == 'UNAUTHORIZED' ||
        code == 'INVALID_CREDENTIALS' ||
        code == 'EMAIL_ALREADY_REGISTERED' ||
        code == 'TOKEN_EXPIRED' ||
        code == 'TOKEN_REVOKED' ||
        code == 'SESSION_EXPIRED' ||
        code == 'ACCOUNT_DEACTIVATED' ||
        code == 'WRONG_PASSWORD' ||
        code == 'REAUTH_REQUIRED' ||
        code == 'REAUTH_CANCELLED' ||
        code == 'GOOGLE_SIGNIN_CANCELLED' ||
        e.statusCode == 401 ||
        e.statusCode == 403) {
      return AuthFailure(
        code: code,
        message: friendly,
        statusCode: e.statusCode,
      );
    }

    if (e is StorageException ||
        code == 'FILE_TOO_LARGE' ||
        code == 'UNSUPPORTED_IMAGE_TYPE' ||
        code == 'INVALID_IMAGE' ||
        code == 'STORAGE_ERROR' ||
        code == 'STORAGE_NOT_CONFIGURED' ||
        code == 'UPLOAD_FAILED') {
      return StorageFailure(
        code: code,
        message: friendly,
        statusCode: e.statusCode,
      );
    }

    if (e is MlException || code == 'MODEL_UNAVAILABLE') {
      return MlFailure(
        code: code,
        message: friendly,
        statusCode: e.statusCode,
      );
    }

    if (e is NotFoundException ||
        code.endsWith('_NOT_FOUND') ||
        e.statusCode == 404) {
      return NotFoundFailure(
        code: code,
        message: friendly,
        statusCode: e.statusCode,
      );
    }

    if (e is ValidationException ||
        code == 'VALIDATION_ERROR' ||
        code == 'PROFILE_INCOMPLETE' ||
        e.statusCode == 400 ||
        e.statusCode == 422) {
      return ValidationFailure(
        code: code,
        message: friendly,
        statusCode: e.statusCode,
      );
    }

    if (e is NetworkException ||
        code == 'SERVICE_UNAVAILABLE' ||
        code == 'NETWORK_ERROR' ||
        e.statusCode == 503) {
      return NetworkFailure(
        code: code,
        message: friendly,
        statusCode: e.statusCode,
      );
    }

    return ServerFailure(
      code: code,
      message: friendly,
      statusCode: e.statusCode,
    );
  }
}
