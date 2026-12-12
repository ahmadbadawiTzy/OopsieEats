import 'dart:typed_data';

/// Pure-Dart image magic-byte & path security validator.
/// Shared by Presentation and Infrastructure layers so UI never imports
/// concrete Supabase storage services just to validate image files.
class ImageFormatValidator {
  const ImageFormatValidator._();

  static const int maxProfilePhotoBytes = 5 * 1024 * 1024;
  static const int maxMealPhotoBytes = 10 * 1024 * 1024;

  /// Validates that raw bytes represent a supported image format using magic bytes
  /// (JPEG, PNG, WebP, GIF, or BMP) so corrupted/non-image files are rejected early.
  static bool isSupportedImageFormat(Uint8List bytes) {
    if (bytes.length < 4) return false;
    // JPEG: FF D8 FF
    if (bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF) return true;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (bytes.length >= 8 &&
        bytes[0] == 0x89 &&
        bytes[1] == 0x50 &&
        bytes[2] == 0x4E &&
        bytes[3] == 0x47 &&
        bytes[4] == 0x0D &&
        bytes[5] == 0x0A &&
        bytes[6] == 0x1A &&
        bytes[7] == 0x0A) {
      return true;
    }
    // WebP: RIFF....WEBP
    if (bytes.length >= 12 &&
        bytes[0] == 0x52 &&
        bytes[1] == 0x49 &&
        bytes[2] == 0x46 &&
        bytes[3] == 0x46 &&
        bytes[8] == 0x57 &&
        bytes[9] == 0x45 &&
        bytes[10] == 0x42 &&
        bytes[11] == 0x50) {
      return true;
    }
    // GIF: GIF87a / GIF89a
    if (bytes.length >= 6 &&
        bytes[0] == 0x47 &&
        bytes[1] == 0x49 &&
        bytes[2] == 0x46 &&
        bytes[3] == 0x38) {
      return true;
    }
    // BMP: BM
    if (bytes[0] == 0x42 && bytes[1] == 0x4D) return true;
    return false;
  }

  static bool isSafeIdentifier(String id) {
    if (id.isEmpty || id.length > 128) return false;
    return RegExp(r'^[a-zA-Z0-9_\-]+$').hasMatch(id);
  }

  static bool isSafePath(String path) {
    if (path.isEmpty || path.length > 1024) return false;
    if (path.startsWith('/') || path.endsWith('/')) return false;
    if (path.contains('\\') || path.contains('\x00')) return false;

    final lower = path.toLowerCase();
    if (lower.contains('%2e') ||
        lower.contains('%2f') ||
        lower.contains('%5c')) {
      return false;
    }

    final segments = path.split('/');
    for (final seg in segments) {
      if (seg.isEmpty || seg == '.' || seg == '..') {
        return false;
      }
      if (seg.contains('..')) return false;
    }
    return true;
  }
}
