import 'dart:io';
import 'dart:typed_data';

import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/food_scanning/data/datasources/local/food_seed_local_datasource.dart';
import 'package:oopsieeats/features/food_scanning/data/datasources/local/yolo_ml_datasource.dart';
import 'package:oopsieeats/features/food_scanning/data/datasources/remote/food_firestore_datasource.dart';
import 'package:oopsieeats/features/food_scanning/data/models/food_models.dart';
import 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart';
import 'package:oopsieeats/features/food_scanning/domain/repositories/food_repository_contract.dart';
import 'package:oopsieeats/infrastructure/ai/yolo_detector.dart';

/// Clean Architecture Repository Implementation combining Firestore catalog,
/// offline TKPI seed fallback, and 29-class YOLO on-device inference.
class FoodRepositoryImpl implements IFoodRepository {
  final FoodFirestoreDataSource _remoteDataSource;
  final FoodSeedLocalDataSource _localSeedDataSource;
  final YoloMlDataSource _mlDataSource;

  FoodRepositoryImpl({
    required FoodFirestoreDataSource remoteDataSource,
    required FoodSeedLocalDataSource localSeedDataSource,
    required YoloMlDataSource mlDataSource,
  }) : _remoteDataSource = remoteDataSource,
       _localSeedDataSource = localSeedDataSource,
       _mlDataSource = mlDataSource;

  @override
  void invalidateCache() {
    _remoteDataSource.invalidateCache();
    _localSeedDataSource.invalidateCache();
  }

  Future<List<Map<String, dynamic>>> _getAllFoods({
    bool forceRefresh = false,
  }) async {
    try {
      final remote = await _remoteDataSource.fetchActiveFoods(
        forceRefresh: forceRefresh,
      );
      if (remote != null) return remote;
    } catch (_) {
      // Offline-first fallback to bundled TKPI seeds.
    }
    return _localSeedDataSource.loadSeedFoods();
  }

  @override
  Future<Result<List<FoodItem>>> searchFoods({
    String? query,
    int page = 1,
    int pageSize = 20,
  }) async {
    try {
      final allFoods = await _getAllFoods();
      var filtered = allFoods.where((f) => f['is_active'] == true).toList();

      if (query != null && query.trim().isNotEmpty) {
        final cleanQuery = query.trim().toLowerCase();
        filtered = filtered.where((f) {
          final name = (f['name'] as String? ?? '').toLowerCase();
          final yoloClass = (f['yolo_class'] as String? ?? '').toLowerCase();
          return name.contains(cleanQuery) || yoloClass.contains(cleanQuery);
        }).toList();
      }

      final startIndex = (page - 1) * pageSize;
      if (startIndex >= filtered.length) {
        return const Success(<FoodItem>[]);
      }
      final paginated = filtered.skip(startIndex).take(pageSize).toList();
      return Success(
        paginated.map((json) => FoodItemModel.fromJson(json).toEntity()).toList(),
      );
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memuat daftar makanan.',
        ),
      );
    }
  }

  @override
  Future<Result<FoodDetail>> getFoodDetail(int id) async {
    try {
      final allFoods = await _getAllFoods();
      final item = allFoods.cast<Map<String, dynamic>?>().firstWhere(
        (f) => f?['id'] == id,
        orElse: () => null,
      );

      if (item == null) {
        return Err(
          NotFoundFailure(
            code: 'FOOD_NOT_FOUND',
            message: 'Makanan dengan ID $id tidak ditemukan.',
          ),
        );
      }

      return Success(FoodDetailModel.fromJson(item).toEntity());
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memuat detail nutrisi makanan.',
        ),
      );
    }
  }

  @override
  Future<Result<List<DetectionItem>>> detectFoodFromBytes(
    Uint8List imageBytes,
  ) async {
    try {
      final rawDetections = await _mlDataSource.detectFromBytes(imageBytes);
      final mapped = await _mapDetectionsToCatalog(rawDetections);
      return Success(mapped);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memproses gambar makanan. Silakan coba lagi.',
        ),
      );
    }
  }

  /// Helper for legacy file-based invocation paths.
  Future<Result<List<DetectionItem>>> detectFoodFromFile(File imageFile) async {
    try {
      final rawDetections = await _mlDataSource.detectFromFile(imageFile);
      final mapped = await _mapDetectionsToCatalog(rawDetections);
      return Success(mapped);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memproses gambar makanan. Silakan coba lagi.',
        ),
      );
    }
  }

  Future<List<DetectionItem>> _mapDetectionsToCatalog(
    List<RawDetection> rawDetections,
  ) async {
    final allFoods = await _getAllFoods();
    final List<DetectionItem> result = [];

    for (final raw in rawDetections) {
      final normalizedRawClass = raw.className.trim().toLowerCase();

      final matchedFood = allFoods.cast<Map<String, dynamic>?>().firstWhere(
        (f) =>
            (f?['yolo_class'] as String?)?.trim().toLowerCase() ==
                normalizedRawClass ||
            (f?['name'] as String?)?.trim().toLowerCase() == normalizedRawClass,
        orElse: () => null,
      );

      String status = 'mapped';
      String? errorMessage;
      int? foodId;
      String? foodName;
      double? calories;
      double? protein;
      double? carbs;
      double? fat;
      bool hasNutrition = false;

      if (matchedFood != null) {
        foodId = (matchedFood['id'] as num?)?.toInt();
        foodName = matchedFood['name'] as String?;
        final isActive = matchedFood['is_active'] as bool? ?? true;
        hasNutrition =
            matchedFood['has_nutrition_data'] as bool? ??
            (matchedFood['calories_kcal_per_100g'] != null);

        if (!isActive) {
          status = 'food_unavailable';
          errorMessage =
              "Makanan '$foodName' sedang dinonaktifkan oleh administrator.";
        } else if (!hasNutrition) {
          status = 'nutrition_unavailable';
          errorMessage =
              "Informasi nilai gizi untuk '$foodName' belum tersedia.";
        } else {
          status = 'mapped';
          calories = (matchedFood['calories_kcal_per_100g'] as num?)
              ?.toDouble();
          protein = (matchedFood['protein_g_per_100g'] as num?)?.toDouble();
          carbs = (matchedFood['carbs_g_per_100g'] as num?)?.toDouble();
          fat = (matchedFood['fat_g_per_100g'] as num?)?.toDouble();
        }
      } else {
        status = 'unmapped';
        errorMessage =
            "Class '${raw.className}' tidak terdaftar di database makanan.";
      }

      result.add(
        DetectionItem(
          foodId: foodId,
          foodName: foodName,
          yoloClass: raw.className,
          confidence: double.parse(raw.confidence.toStringAsFixed(4)),
          lowConfidence: raw.confidence < 0.30,
          classId: raw.classId,
          className: raw.className,
          boundingBox: raw.boundingBox,
          status: status,
          error: errorMessage,
          caloriesPer100g: calories,
          proteinPer100g: protein,
          carbsPer100g: carbs,
          fatPer100g: fat,
          hasNutritionData: hasNutrition && status == 'mapped',
        ),
      );
    }

    result.sort((a, b) => b.confidence.compareTo(a.confidence));
    return result;
  }
}
