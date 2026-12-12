import 'dart:typed_data';

/// Pure-Dart abstraction for resolving signed image URLs in UI widgets
/// (e.g., [NeoImageThumbnail]) without coupling widgets to Supabase SDK.
abstract interface class MediaUrlResolver {
  Future<String?> getSignedImageUrl(
    String path, {
    Duration expiresIn = const Duration(hours: 1),
  });

  void clearUrlCache();
}

/// Pure-Dart metadata transfer object for uploaded meal/inspection images.
class UploadedMediaInfo {
  final String provider;
  final String bucket;
  final String path;
  final String? mimeType;
  final int? sizeBytes;
  final int? width;
  final int? height;

  const UploadedMediaInfo({
    this.provider = 'supabase',
    this.bucket = 'food-history-images',
    required this.path,
    this.mimeType,
    this.sizeBytes,
    this.width,
    this.height,
  });
}

/// Pure-Dart gateway contract for remote media storage & account storage cleanup.
abstract interface class MediaStorageGateway implements MediaUrlResolver {
  bool get canUseAccountEdgeFunction;

  Future<UploadedMediaInfo> uploadFoodImageInfo({
    required String userId,
    required int mealId,
    required Uint8List imageBytes,
  });

  Future<void> deleteFoodImage(String path);

  Future<void> deleteUserFoodImages(String userId);

  Future<String> uploadProfilePhoto({
    required String userId,
    required Uint8List imageBytes,
  });

  Future<void> deleteProfilePhoto(String path);

  Future<({bool authDeleted, int deletedMeals, int deletedStorageObjects})>
  deleteAccountBackend(String userId);
}
