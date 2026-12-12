/// Data-layer exception hierarchy with safe Indonesian user message mapping
/// and strict sanitization to prevent sensitive credential/query leaks.
class ApiException implements Exception {
  final int statusCode;
  final String code;
  final String message;
  final List<dynamic>? details;

  ApiException({
    required this.statusCode,
    required this.code,
    required this.message,
    this.details,
  });

  @override
  String toString() => message;

  String get friendlyMessage {
    switch (code) {
      case 'INVALID_CREDENTIALS':
        return 'Email atau kata sandi yang Anda masukkan salah.';
      case 'EMAIL_ALREADY_REGISTERED':
        return 'Email sudah terdaftar. Silakan gunakan email lain atau login.';
      case 'PROFILE_INCOMPLETE':
        return 'Profil Anda belum lengkap. Silakan lengkapi profil terlebih dahulu.';
      case 'MODEL_UNAVAILABLE':
        return 'Layanan deteksi makanan di perangkat saat ini belum siap. Anda dapat mencatat makanan secara manual.';
      case 'FOOD_NOT_FOUND':
        return 'Makanan yang dipilih tidak ditemukan.';
      case 'FILE_TOO_LARGE':
        return 'Ukuran foto melebihi batas 5 MB. Silakan gunakan foto lain.';
      case 'UNSUPPORTED_IMAGE_TYPE':
        return 'Format file tidak didukung. Harap gunakan gambar JPEG, PNG, atau WebP.';
      case 'INVALID_IMAGE':
        return 'Berkas yang diunggah bukan gambar yang valid.';
      case 'TOKEN_EXPIRED':
      case 'TOKEN_REVOKED':
      case 'SESSION_EXPIRED':
      case 'UNAUTHORIZED':
        return 'Sesi login telah berakhir. Silakan login kembali.';
      case 'ACCOUNT_DEACTIVATED':
        return 'Akun Anda telah dinonaktifkan oleh administrator.';
      case 'WRONG_PASSWORD':
        return 'Kata sandi salah. Silakan coba lagi.';
      case 'SERVICE_UNAVAILABLE':
        return 'Layanan sedang tidak tersedia. Periksa koneksi Anda dan coba lagi.';
      case 'VALIDATION_ERROR':
        if (details != null && details!.isNotEmpty) {
          final first = details!.first;
          if (first is Map && first.containsKey('message')) {
            return sanitizeMessage(first['message'].toString());
          }
        }
        return sanitizeMessage(message);
      default:
        return sanitizeMessage(
          message,
          fallback: 'Terjadi kesalahan pada sistem. Silakan coba lagi.',
        );
    }
  }

  /// Sanitizes any raw error message to prevent leaking internal stack traces,
  /// Firestore/SQL query syntax, internal URLs, raw Firebase error codes,
  /// or API keys to the presentation layer.
  static String sanitizeMessage(
    String? raw, {
    String fallback = 'Terjadi kesalahan pada sistem. Silakan coba lagi.',
  }) {
    if (raw == null || raw.trim().isEmpty) return fallback;
    final trimmed = raw.trim();

    final hasStackTrace = trimmed.contains('#0 ') ||
        trimmed.contains('package:') ||
        trimmed.contains('dart:') ||
        trimmed.contains('Exception') ||
        trimmed.contains('Error:');
    final hasDbQuery = RegExp(
      r'\b(SELECT|INSERT|UPDATE|DELETE|FROM|WHERE|TABLE|COLUMN|POSTGRES|FIRESTORE|SQLITE)\b',
      caseSensitive: false,
    ).hasMatch(trimmed);
    final hasApiKey = RegExp(
      r'(AIza[0-9A-Za-z-_]{35}|sb_[a-zA-Z0-9_-]{20,}|Bearer\s+[a-zA-Z0-9_\-\.]+)',
      caseSensitive: false,
    ).hasMatch(trimmed);
    final hasUrl = trimmed.contains('http://') || trimmed.contains('https://');
    final hasRawFirebaseCode = RegExp(
      r'\[(firebase_auth|cloud_firestore|storage)/[a-zA-Z0-9_\-]+\]',
    ).hasMatch(trimmed);

    if (hasStackTrace ||
        hasDbQuery ||
        hasApiKey ||
        hasUrl ||
        hasRawFirebaseCode) {
      return fallback;
    }

    return trimmed;
  }
}

class AuthException extends ApiException {
  AuthException({
    super.statusCode = 401,
    required super.code,
    required super.message,
    super.details,
  });
}

class StorageException extends ApiException {
  StorageException({
    super.statusCode = 500,
    required super.code,
    required super.message,
    super.details,
  });
}

class NetworkException extends ApiException {
  NetworkException({
    super.statusCode = 503,
    super.code = 'SERVICE_UNAVAILABLE',
    super.message = 'Layanan sedang tidak tersedia. Periksa koneksi Anda dan coba lagi.',
    super.details,
  });
}

class ValidationException extends ApiException {
  ValidationException({
    super.statusCode = 422,
    super.code = 'VALIDATION_ERROR',
    required super.message,
    super.details,
  });
}

class NotFoundException extends ApiException {
  NotFoundException({
    super.statusCode = 404,
    required super.code,
    required super.message,
    super.details,
  });
}

class MlException extends ApiException {
  MlException({
    super.statusCode = 503,
    super.code = 'MODEL_UNAVAILABLE',
    required super.message,
    super.details,
  });
}
