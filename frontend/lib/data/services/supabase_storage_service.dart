import 'dart:async';
import 'dart:convert';
import 'dart:isolate';

import 'package:flutter/foundation.dart';
import 'package:image/image.dart' as img;
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:oopsieeats/core/config/supabase_config.dart';
import 'package:oopsieeats/core/profile_photo_logger.dart';
import 'package:oopsieeats/data/models/meal.dart';
import 'package:oopsieeats/data/services/supabase_client_registry.dart';

class _CompressedResult {
  final Uint8List bytes;
  final int width;
  final int height;

  const _CompressedResult(this.bytes, this.width, this.height);
}

/// Standalone top-level worker function executed in an isolated background thread.
/// Decodes the source image, bakes EXIF orientation, resizes to max dimension,
/// and compresses to high-efficiency JPEG format.
_CompressedResult _compressImageWorker(Uint8List rawBytes) {
  img.Image? decoded = img.decodeImage(rawBytes);
  if (decoded == null) {
    throw const FormatException(
      'Gambar tidak valid atau format tidak didukung.',
    );
  }

  decoded = img.bakeOrientation(decoded);

  // Resize if image exceeds maximum configured dimension
  int targetW = decoded.width;
  int targetH = decoded.height;
  const maxDim = SupabaseConfig.maxImageDimension;

  if (targetW > maxDim || targetH > maxDim) {
    if (targetW >= targetH) {
      targetH = (targetH * maxDim / targetW).round();
      targetW = maxDim;
    } else {
      targetW = (targetW * maxDim / targetH).round();
      targetH = maxDim;
    }

    decoded = img.copyResize(
      decoded,
      width: targetW,
      height: targetH,
      interpolation: img.Interpolation.linear,
    );
  }

  final jpgBytes = img.encodeJpg(decoded, quality: SupabaseConfig.jpegQuality);
  return _CompressedResult(
    Uint8List.fromList(jpgBytes),
    decoded.width,
    decoded.height,
  );
}

/// Standalone top-level worker function executed in an isolated background thread.
/// Crops center square 1:1, downscales to max 512x512, and encodes to JPEG (quality: 85).
_CompressedResult _compressProfilePhotoWorker(Uint8List rawBytes) {
  img.Image? decoded = img.decodeImage(rawBytes);
  if (decoded == null) {
    throw const FormatException(
      'Gambar tidak valid atau format tidak didukung.',
    );
  }

  decoded = img.bakeOrientation(decoded);

  final w = decoded.width;
  final h = decoded.height;
  if (w != h) {
    final cropSize = w < h ? w : h;
    final x = (w - cropSize) ~/ 2;
    final y = (h - cropSize) ~/ 2;
    decoded = img.copyCrop(
      decoded,
      x: x,
      y: y,
      width: cropSize,
      height: cropSize,
    );
  }

  const maxDim = 512;
  if (decoded.width > maxDim || decoded.height > maxDim) {
    decoded = img.copyResize(
      decoded,
      width: maxDim,
      height: maxDim,
      interpolation: img.Interpolation.linear,
    );
  }

  final jpgBytes = img.encodeJpg(decoded, quality: 85);
  return _CompressedResult(
    Uint8List.fromList(jpgBytes),
    decoded.width,
    decoded.height,
  );
}

/// Service dedicated to food detection and user profile photos in Supabase Storage.
///
/// Implements least-privilege folder isolation (`food-history-images/{userId}/{mealId}/...`),
/// in-memory signed URL caching with TTL, isolate-backed image compression,
/// and resilient lifecycle cleanup.
class SupabaseStorageService {
  final SupabaseClient? _customClient;
  final SupabaseClientRegistry? _registry;
  final SupabaseAuthMode _authMode;
  final String _bucket;
  final FirebaseIdTokenProvider? _firebaseTokenProvider;

  static const String _accountServiceFn = 'user-account-service';

  // In-memory cache for generated signed URLs: path -> (url, expiresAt)
  final Map<String, ({String url, DateTime expiresAt})> _signedUrlCache = {};

  SupabaseStorageService({
    SupabaseClient? client,
    SupabaseClientRegistry? registry,
    SupabaseAuthMode? authMode,
    String? bucket,
    FirebaseIdTokenProvider? firebaseTokenProvider,
  }) : _customClient = client,
       _registry = registry,
       _authMode = authMode ?? SupabaseConfig.activeAuthMode,
       _bucket = bucket ?? SupabaseConfig.bucket,
       _firebaseTokenProvider = firebaseTokenProvider;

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

  /// Validates that an identifier (such as userId) is safe and contains no directory traversal
  /// sequences, separators, or invalid characters.
  static bool isSafeIdentifier(String id) {
    if (id.isEmpty || id.length > 128) return false;
    return RegExp(r'^[a-zA-Z0-9_\-]+$').hasMatch(id);
  }

  /// Validates that an object path contains no directory traversal sequences ('../'),
  /// leading/trailing slashes, backslashes, null bytes, or percent-encoded attacks.
  static bool isSafePath(String path) {
    if (path.isEmpty || path.length > 1024) return false;
    if (path.startsWith('/') || path.endsWith('/')) return false;
    if (path.contains('\\') || path.contains('\x00')) return false;

    final lower = path.toLowerCase();
    if (lower.contains('%2e') || lower.contains('%2f') || lower.contains('%5c')) {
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

  SupabaseAuthMode get authMode => _authMode;

  SupabaseClient? get client {
    if (_customClient != null) return _customClient;
    if (_registry != null && _authMode == SupabaseAuthMode.legacyAnon) {
      return _registry.legacyClient;
    }
    if (_authMode == SupabaseAuthMode.firebaseThirdPartyAuth) {
      return _registry?.firebaseTpaClient;
    }
    try {
      return Supabase.instance.client;
    } catch (_) {
      return null;
    }
  }

  /// Resolves the active Supabase client using explicit authentication routing.
  ///
  /// Never silently falls back to anonymous access when [SupabaseAuthMode.firebaseThirdPartyAuth]
  /// is active and Firebase authentication is missing.
  Future<SupabaseClient?> _resolveClient({
    required String stage,
    String? uid,
    String? path,
  }) async {
    if (_customClient != null) return _customClient;
    if (_registry != null) {
      try {
        return await _registry.resolveClient(mode: _authMode);
      } catch (e) {
        ProfilePhotoLogger.log(
          stage: stage,
          status: 'FAILED',
          uid: uid,
          bucket: _bucket,
          path: path,
          error: 'authMode=${_authMode.name}: $e',
        );
        rethrow;
      }
    }
    if (_authMode == SupabaseAuthMode.firebaseThirdPartyAuth) {
      final err = StateError(
        'Firebase Third-Party Auth aktif namun registry/token provider tidak tersedia.',
      );
      ProfilePhotoLogger.log(
        stage: stage,
        status: 'FAILED',
        uid: uid,
        bucket: _bucket,
        path: path,
        error: 'authMode=${_authMode.name}: $err',
      );
      throw err;
    }
    return client;
  }

  /// Compress and upload an inspected food photo to Supabase Storage.
  ///
  /// Returns [MealImageMetadata] containing the stored path and file attributes.
  Future<MealImageMetadata> uploadFoodImage({
    required String userId,
    required int mealId,
    required Uint8List imageBytes,
  }) async {
    if (!isSafeIdentifier(userId)) {
      throw ArgumentError(
        'Invalid userId: contains path traversal or illegal characters.',
      );
    }

    if (imageBytes.isEmpty) {
      throw ArgumentError('File gambar kosong.');
    }

    if (imageBytes.length > 20 * 1024 * 1024) {
      throw ArgumentError(
        'Ukuran foto mentah terlalu besar (> 20MB). Silakan pilih foto yang lebih kecil.',
      );
    }

    final sb = await _resolveClient(
      stage: 'STAGE_6_CLIENT_AUTH',
      uid: userId,
    );
    if (sb == null) {
      throw StateError('Supabase client belum diinisialisasi.');
    }

    // 1. Offload heavy image compression and resizing to background isolate
    final compressed = await Isolate.run(
      () => _compressImageWorker(imageBytes),
    );

    if (compressed.bytes.length > SupabaseConfig.maxUploadSizeBytes) {
      throw ArgumentError(
        'Ukuran foto terkompresi melebihi batas maksimal 5MB.',
      );
    }

    // 2. Generate unique, collision-resistant path under user-isolated directory
    final timestamp = DateTime.now().millisecondsSinceEpoch;
    final objectPath = '$userId/$mealId/food_$timestamp.jpg';

    // 3. Upload binary to private bucket
    await sb.storage
        .from(_bucket)
        .uploadBinary(
          objectPath,
          compressed.bytes,
          fileOptions: const FileOptions(
            contentType: 'image/jpeg',
            upsert: true,
          ),
        );

    return MealImageMetadata(
      provider: 'supabase',
      bucket: _bucket,
      path: objectPath,
      mimeType: 'image/jpeg',
      sizeBytes: compressed.bytes.length,
      width: compressed.width,
      height: compressed.height,
    );
  }

  bool get canUseAccountEdgeFunction =>
      _customClient == null &&
      _firebaseTokenProvider != null &&
      SupabaseConfig.isConfigured;

  Future<Map<String, dynamic>> _invokeAccountService(
    SupabaseClient sb,
    Map<String, dynamic> body, {
    Duration timeout = const Duration(seconds: 20),
    bool forceRefreshToken = false,
  }) async {
    final provider = _firebaseTokenProvider;
    if (provider == null) {
      throw StateError('Firebase token provider belum dikonfigurasi.');
    }
    final token = await provider(forceRefresh: forceRefreshToken);
    if (token == null || token.trim().isEmpty) {
      throw StateError('Sesi autentikasi Firebase tidak aktif. Silakan login kembali.');
    }

    final response = await sb.functions
        .invoke(
          _accountServiceFn,
          headers: {'Authorization': 'Bearer $token'},
          body: body,
        )
        .timeout(timeout);

    final data = response.data;
    if (data is Map<String, dynamic>) return data;
    if (data is Map) return Map<String, dynamic>.from(data);
    if (data is String && data.isNotEmpty) {
      final decoded = jsonDecode(data);
      if (decoded is Map) return Map<String, dynamic>.from(decoded);
    }
    throw StateError('Respons server penyimpanan tidak valid.');
  }

  /// Retrieves a temporary signed URL to view a private food inspection image.
  ///
  /// Enforces secure TTL (15-60 min), employs an in-memory cache to prevent
  /// rate limits, blocks directory traversal attempts, and guarantees zero fallback
  /// to public/unsigned URLs for private food images.
  Future<String?> getSignedImageUrl(
    String path, {
    Duration expiresIn = SupabaseConfig.signedUrlTtl,
  }) async {
    if (path.isEmpty || !isSafePath(path)) {
      if (kDebugMode && path.isNotEmpty) {
        debugPrint(
          '[SupabaseStorageService] Security violation blocked: unsafe path "$path"',
        );
      }
      return null;
    }

    // Enforce secure bounded expiration TTL (15 to 60 minutes)
    final effectiveTtlSeconds = expiresIn.inSeconds.clamp(15 * 60, 60 * 60);
    final effectiveExpiresIn = Duration(seconds: effectiveTtlSeconds);

    final now = DateTime.now();
    final cached = _signedUrlCache[path];
    // Return cached URL if it has more than 5 minutes of valid lifetime remaining
    if (cached != null &&
        cached.expiresAt.difference(now) > const Duration(minutes: 5)) {
      return cached.url;
    }

    final sb = await _resolveClient(
      stage: 'STAGE_8_SIGNED_URL',
      path: path,
    );
    if (sb == null) return null;

    final stopwatch = Stopwatch()..start();
    try {
      final String signedUrl;
      if (path.contains('/profile/') && canUseAccountEdgeFunction) {
        final res = await _invokeAccountService(
          sb,
          {
            'action': 'sign-profile-photo',
            'storagePath': path,
            'expiresInSeconds': effectiveExpiresIn.inSeconds,
          },
          timeout: const Duration(seconds: 8),
        );
        final url = res['signedUrl'] as String?;
        if (url == null || url.isEmpty) {
          throw StateError('Signed URL kosong dari server.');
        }
        signedUrl = url;
      } else {
        signedUrl = await sb.storage
            .from(_bucket)
            .createSignedUrl(path, effectiveExpiresIn.inSeconds);
      }

      _signedUrlCache[path] = (url: signedUrl, expiresAt: now.add(effectiveExpiresIn));

      if (path.contains('/profile/')) {
        ProfilePhotoLogger.log(
          stage: 'STAGE_8_SIGNED_URL',
          status: 'SUCCESS',
          bucket: _bucket,
          path: path,
          durationMs: stopwatch.elapsedMilliseconds,
        );
      }

      return signedUrl;
    } catch (e) {
      if (path.contains('/profile/')) {
        ProfilePhotoLogger.log(
          stage: 'STAGE_8_SIGNED_URL',
          status: 'FAILED',
          bucket: _bucket,
          path: path,
          durationMs: stopwatch.elapsedMilliseconds,
          error: e,
        );
      }
      if (kDebugMode) {
        debugPrint(
          '[SupabaseStorageService] Failed to create signed URL for $path: $e',
        );
      }
      // Zero fallback to public or unsigned URLs for private food history images
      return null;
    }
  }

  /// Deletes a specific food detection image from the storage bucket.
  Future<void> deleteFoodImage(String path) async {
    if (path.isEmpty || !isSafePath(path)) return;

    _signedUrlCache.remove(path);
    final sb = await _resolveClient(
      stage: 'STAGE_10_STORAGE_CLEANUP',
      path: path,
    );
    if (sb == null) return;

    try {
      await sb.storage.from(_bucket).remove([path]);
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[SupabaseStorageService] Failed to delete image ${ProfilePhotoLogger.maskPath(path)}: $e',
        );
      }
    }
  }

  /// Lists all objects under [folderPath] across paginated 100-item pages.
  Future<List<FileObject>> _listAllInFolder(
    SupabaseClient sb,
    String folderPath,
  ) async {
    const pageSize = 100;
    final allItems = <FileObject>[];
    var offset = 0;

    while (true) {
      final page = await sb.storage
          .from(_bucket)
          .list(
            path: folderPath,
            searchOptions: SearchOptions(limit: pageSize, offset: offset),
          );
      if (page.isEmpty) break;
      allItems.addAll(page);
      if (page.length < pageSize) break;
      offset += pageSize;
    }

    return allItems;
  }

  /// Recursively cleans up all stored food and profile images for a given user.
  /// Paginates all storage folders (>100 entries) and chunks removal batches.
  /// Used during the cascading Account Deletion workflow.
  ///
  /// Throws on failure so the caller never reports a false-positive deletion.
  Future<void> deleteUserFoodImages(String userId) async {
    if (userId.isEmpty || !isSafeIdentifier(userId)) return;

    final sb = await _resolveClient(
      stage: 'STAGE_10_STORAGE_CLEANUP',
      uid: userId,
    );
    if (sb == null) {
      if (SupabaseConfig.isConfigured) {
        throw StateError('Supabase client belum diinisialisasi.');
      }
      return;
    }

    try {
      if (canUseAccountEdgeFunction) {
        await _invokeAccountService(
          sb,
          {'action': 'delete-account-storage'},
          timeout: const Duration(seconds: 25),
          forceRefreshToken: true,
        );
        _signedUrlCache.removeWhere((path, _) => path.startsWith('$userId/'));
        return;
      }

      // List all meal & profile directories under user folder with full pagination
      final mealFolders = await _listAllInFolder(sb, userId);
      final List<String> pathsToDelete = [];

      for (final item in mealFolders) {
        if (item.id == null && item.name.isNotEmpty) {
          // Subdirectory: list all contents across pages
          final subPath = '$userId/${item.name}';
          final subItems = await _listAllInFolder(sb, subPath);
          for (final sub in subItems) {
            if (sub.name.isNotEmpty) {
              pathsToDelete.add('$subPath/${sub.name}');
            }
          }
        } else if (item.name.isNotEmpty) {
          pathsToDelete.add('$userId/${item.name}');
        }
      }

      if (pathsToDelete.isNotEmpty) {
        const chunkSize = 100;
        for (var i = 0; i < pathsToDelete.length; i += chunkSize) {
          final end = (i + chunkSize > pathsToDelete.length)
              ? pathsToDelete.length
              : i + chunkSize;
          final chunk = pathsToDelete.sublist(i, end);
          await sb.storage.from(_bucket).remove(chunk);
          for (final p in chunk) {
            _signedUrlCache.remove(p);
          }
        }
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[SupabaseStorageService] Failed to purge user folder ${ProfilePhotoLogger.maskUid(userId)}: $e',
        );
      }
      rethrow;
    }
  }

  /// Executes trusted backend account deletion via `user-account-service` Edge Function.
  /// Deletes Firestore user data & subcollections first, then purges Storage objects,
  /// and optionally deletes the Firebase Auth account if configured on the server.
  Future<({bool authDeleted, int deletedMeals, int deletedStorageObjects})>
      deleteAccountBackend(String userId) async {
    if (userId.isEmpty || !isSafeIdentifier(userId)) {
      throw ArgumentError('Invalid userId.');
    }
    final sb = await _resolveClient(
      stage: 'STAGE_10_STORAGE_CLEANUP',
      uid: userId,
    );
    if (sb == null) {
      throw StateError('Supabase client belum diinisialisasi.');
    }

    final res = await _invokeAccountService(
      sb,
      {'action': 'delete-account'},
      timeout: const Duration(seconds: 30),
      forceRefreshToken: true,
    );
    _signedUrlCache.removeWhere((path, _) => path.startsWith('$userId/'));

    return (
      authDeleted: res['authDeleted'] == true,
      deletedMeals: (res['deletedMeals'] as num?)?.toInt() ?? 0,
      deletedStorageObjects:
          (res['deletedStorageObjects'] as num?)?.toInt() ?? 0,
    );
  }

  /// Compresses and uploads a user profile photo to Supabase Storage.
  ///
  /// Crops center 1:1, resizes to max 512px, encodes JPEG.
  /// Path pattern: `$userId/profile/profile_$timestamp.jpg`
  /// Returns the relative object path stored in the bucket.
  Future<String> uploadProfilePhoto({
    required String userId,
    required Uint8List imageBytes,
  }) async {
    if (!isSafeIdentifier(userId)) {
      throw ArgumentError(
        'Invalid userId: contains path traversal or illegal characters.',
      );
    }

    if (imageBytes.isEmpty) {
      throw const FormatException('File gambar kosong atau rusak.');
    }

    if (imageBytes.length > SupabaseConfig.maxUploadSizeBytes) {
      throw const FormatException('Ukuran foto terlalu besar. Maksimal 5 MB.');
    }

    if (!isSupportedImageFormat(imageBytes)) {
      throw const FormatException(
        'Format gambar tidak didukung. Gunakan file JPG, PNG, atau WebP.',
      );
    }

    final sb = await _resolveClient(
      stage: 'STAGE_6_CLIENT_AUTH',
      uid: userId,
    );
    if (sb == null) {
      ProfilePhotoLogger.log(
        stage: 'STAGE_6_CLIENT_AUTH',
        status: 'FAILED',
        uid: userId,
        bucket: _bucket,
        error: 'Supabase client belum diinisialisasi (authMode=${_authMode.name}).',
      );
      throw StateError('Supabase client belum diinisialisasi.');
    }

    ProfilePhotoLogger.log(
      stage: 'STAGE_6_CLIENT_AUTH',
      status: 'SUCCESS',
      uid: userId,
      bucket: _bucket,
      path: 'authMode=${_authMode.name}',
    );

    final compStopwatch = Stopwatch()..start();
    final _CompressedResult compressed;
    try {
      compressed = await Isolate.run(
        () => _compressProfilePhotoWorker(imageBytes),
      );
      ProfilePhotoLogger.log(
        stage: 'STAGE_5_COMPRESSION',
        status: 'SUCCESS',
        uid: userId,
        durationMs: compStopwatch.elapsedMilliseconds,
      );
    } catch (e) {
      ProfilePhotoLogger.log(
        stage: 'STAGE_5_COMPRESSION',
        status: 'FAILED',
        uid: userId,
        durationMs: compStopwatch.elapsedMilliseconds,
        error: e,
      );
      rethrow;
    }

    if (compressed.bytes.length > SupabaseConfig.maxUploadSizeBytes) {
      throw const FormatException(
        'Ukuran foto terkompresi melebihi batas maksimal 5 MB.',
      );
    }

    final uploadStopwatch = Stopwatch()..start();
    var objectPath = '$userId/profile/profile_${DateTime.now().millisecondsSinceEpoch}.jpg';

    try {
      if (canUseAccountEdgeFunction) {
        final res = await _invokeAccountService(
          sb,
          {
            'action': 'upload-profile-photo',
            'mimeType': 'image/jpeg',
            'base64Data': base64Encode(compressed.bytes),
          },
          timeout: const Duration(seconds: 25),
        );
        final serverPath = res['path'] as String?;
        final serverSignedUrl = res['signedUrl'] as String?;
        if (serverPath == null || serverPath.isEmpty || !isSafePath(serverPath)) {
          throw StateError('Path foto profil tidak valid dari server.');
        }
        objectPath = serverPath;
        if (serverSignedUrl != null && serverSignedUrl.isNotEmpty) {
          _signedUrlCache[objectPath] = (
            url: serverSignedUrl,
            expiresAt: DateTime.now().add(const Duration(minutes: 55)),
          );
        }
      } else {
        await sb.storage
            .from(_bucket)
            .uploadBinary(
              objectPath,
              compressed.bytes,
              fileOptions: const FileOptions(
                contentType: 'image/jpeg',
                upsert: true,
              ),
            );
      }
      ProfilePhotoLogger.log(
        stage: 'STAGE_7_STORAGE_UPLOAD',
        status: 'SUCCESS',
        uid: userId,
        bucket: _bucket,
        path: objectPath,
        durationMs: uploadStopwatch.elapsedMilliseconds,
      );
    } catch (e) {
      ProfilePhotoLogger.log(
        stage: 'STAGE_7_STORAGE_UPLOAD',
        status: 'FAILED',
        uid: userId,
        bucket: _bucket,
        path: objectPath,
        durationMs: uploadStopwatch.elapsedMilliseconds,
        error: e,
      );
      rethrow;
    }

    return objectPath;
  }

  /// Deletes a specific profile photo from the storage bucket.
  Future<void> deleteProfilePhoto(String path) async {
    if (path.isEmpty || !isSafePath(path)) return;

    _signedUrlCache.remove(path);
    final sb = await _resolveClient(
      stage: 'STAGE_10_STORAGE_CLEANUP',
      path: path,
    );
    if (sb == null) return;

    final stopwatch = Stopwatch()..start();
    try {
      if (canUseAccountEdgeFunction) {
        await _invokeAccountService(
          sb,
          {
            'action': 'delete-profile-photo',
            'storagePath': path,
          },
          timeout: const Duration(seconds: 10),
        );
      } else {
        await sb.storage.from(_bucket).remove([path]);
      }
      ProfilePhotoLogger.log(
        stage: 'STAGE_10_STORAGE_CLEANUP',
        status: 'SUCCESS',
        bucket: _bucket,
        path: path,
        durationMs: stopwatch.elapsedMilliseconds,
      );
    } catch (e) {
      ProfilePhotoLogger.log(
        stage: 'STAGE_10_STORAGE_CLEANUP',
        status: 'FAILED',
        bucket: _bucket,
        path: path,
        durationMs: stopwatch.elapsedMilliseconds,
        error: e,
      );
      if (kDebugMode) {
        debugPrint(
          '[SupabaseStorageService] Failed to delete profile photo $path: $e',
        );
      }
    }
  }

  /// Clears the in-memory signed URL cache.
  void clearUrlCache() {
    _signedUrlCache.clear();
  }

  @visibleForTesting
  Future<({Uint8List bytes, int width, int height})> compressInspectionImage(
    Uint8List imageBytes,
  ) async {
    final result = await Isolate.run(() => _compressImageWorker(imageBytes));
    return (bytes: result.bytes, width: result.width, height: result.height);
  }

  @visibleForTesting
  Future<({Uint8List bytes, int width, int height})> compressProfilePhoto(
    Uint8List imageBytes,
  ) async {
    final result = await Isolate.run(
      () => _compressProfilePhotoWorker(imageBytes),
    );
    return (bytes: result.bytes, width: result.width, height: result.height);
  }

  @visibleForTesting
  void seedSignedUrlCache(String path, String url, DateTime expiresAt) {
    _signedUrlCache[path] = (url: url, expiresAt: expiresAt);
  }
}
