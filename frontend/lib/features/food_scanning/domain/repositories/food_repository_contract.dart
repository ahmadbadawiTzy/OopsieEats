import 'dart:typed_data';

import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart';

/// Pure-Dart Domain Repository Contract for Food Catalog Search & On-Device Recognition.
abstract interface class IFoodRepository {
  Future<Result<List<FoodItem>>> searchFoods({
    String? query,
    int page = 1,
    int pageSize = 20,
  });

  Future<Result<FoodDetail>> getFoodDetail(int id);

  /// Runs on-device 29-class YOLO food recognition from raw image bytes and maps
  /// detections against the TKPI / Firestore food nutrition catalog.
  Future<Result<List<DetectionItem>>> detectFoodFromBytes(Uint8List imageBytes);

  void invalidateCache();
}
