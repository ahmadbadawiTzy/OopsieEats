import 'dart:typed_data';

import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/logging/app_logger.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/storage/media_storage_gateway.dart';
import 'package:oopsieeats/core/utils/date_utils.dart';
import 'package:oopsieeats/features/food_scanning/domain/repositories/food_repository_contract.dart';
import 'package:oopsieeats/features/meal_history/data/datasources/remote/meal_firestore_datasource.dart';
import 'package:oopsieeats/features/meal_history/data/models/meal_models.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';
import 'package:oopsieeats/features/nutrition/domain/services/nutrition_calculator_service.dart';

/// Clean Architecture Repository Implementation for Meal History & Record Creation.
/// Encapsulates resilient image upload + Firestore write + automatic orphan rollback.
class MealRepositoryImpl implements IMealRepository {
  final MealFirestoreDataSource _firestoreDataSource;
  final IFoodRepository _foodRepository;
  final MediaStorageGateway? _storageGateway;

  const MealRepositoryImpl({
    required MealFirestoreDataSource firestoreDataSource,
    required IFoodRepository foodRepository,
    MediaStorageGateway? storageGateway,
  }) : _firestoreDataSource = firestoreDataSource,
       _foodRepository = foodRepository,
       _storageGateway = storageGateway;

  @override
  Future<Result<MealRecord>> createMeal({
    required String mealType,
    required DateTime consumedAt,
    required List<CreateMealItemInput> items,
    MealImageMetadata? imageMetadata,
    Uint8List? imageBytes,
    int? customMealId,
  }) async {
    MealImageMetadata? resolvedMetadata = imageMetadata;
    bool uploadedDuringCall = false;

    try {
      final uid = await _firestoreDataSource.resolveUserId();
      final mealId = customMealId ?? DateTime.now().millisecondsSinceEpoch;
      final consumedDate = formatIsoDate(consumedAt);

      // 1. Upload meal image to cloud storage if raw bytes provided & metadata absent.
      if (resolvedMetadata == null &&
          imageBytes != null &&
          _storageGateway != null) {
        try {
          final uploaded = await _storageGateway.uploadFoodImageInfo(
            userId: uid,
            mealId: mealId,
            imageBytes: imageBytes,
          );
          resolvedMetadata = MealImageMetadataModel.fromUploadedInfo(
            uploaded,
          ).toEntity();
          uploadedDuringCall = true;
        } catch (storageErr) {
          AppLogger.error(
            'MealRepositoryImpl',
            'SupabaseStorage upload failure',
            storageErr,
          );
          return const Err(
            StorageFailure(
              code: 'UPLOAD_FAILED',
              message:
                  'Gagal mengunggah foto makanan ke penyimpanan cloud. Periksa koneksi internet Anda dan coba lagi.',
            ),
          );
        }
      }

      // 2. Resolve nutrition details for every food item via IFoodRepository.
      final detailResults = await Future.wait(
        items.map((raw) => _foodRepository.getFoodDetail(raw.foodId)),
      );

      double totalCalories = 0.0;
      double totalProtein = 0.0;
      double totalCarbs = 0.0;
      double totalFat = 0.0;
      final List<Map<String, dynamic>> processedItems = [];

      for (var i = 0; i < items.length; i++) {
        final rawItem = items[i];
        final detailRes = detailResults[i];
        if (detailRes.isFailure) {
          if (uploadedDuringCall && resolvedMetadata != null) {
            await _rollbackImage(resolvedMetadata.path);
          }
          return Err(detailRes.failureOrNull!);
        }

        final foodDetail = detailRes.dataOrNull!;
        final nutrition = NutritionCalculator.calculatePortionNutrition(
          portionGrams: rawItem.portionGrams,
          caloriesPer100g: foodDetail.caloriesPer100g,
          proteinPer100g: foodDetail.proteinPer100g,
          carbsPer100g: foodDetail.carbsPer100g,
          fatPer100g: foodDetail.fatPer100g,
        );

        final itemCal = nutrition['calories_kcal']!;
        final itemPro = nutrition['protein_g']!;
        final itemCarb = nutrition['carbs_g']!;
        final itemFat = nutrition['fat_g']!;

        totalCalories += itemCal;
        totalProtein += itemPro;
        totalCarbs += itemCarb;
        totalFat += itemFat;

        final itemSource = rawItem.source.trim().isNotEmpty
            ? rawItem.source.trim()
            : foodDetail.source;

        processedItems.add({
          'id': i + 1,
          'food_id': rawItem.foodId,
          'food_name': foodDetail.name,
          'portion_grams': rawItem.portionGrams,
          'calories_kcal': itemCal,
          'protein_g': itemPro,
          'carbs_g': itemCarb,
          'fat_g': itemFat,
          'source': itemSource,
          'detection_confidence': rawItem.detectionConfidence,
        });
      }

      final totalsMap = {
        'calories_kcal': NutritionCalculator.roundHalfUp(totalCalories, 1),
        'protein_g': NutritionCalculator.roundHalfUp(totalProtein, 1),
        'carbs_g': NutritionCalculator.roundHalfUp(totalCarbs, 1),
        'fat_g': NutritionCalculator.roundHalfUp(totalFat, 1),
      };

      final mealData = <String, dynamic>{
        'id': mealId,
        'meal_type': mealType,
        'consumed_at': consumedAt.toIso8601String(),
        'consumed_date': consumedDate,
        'items': processedItems,
        'totals': totalsMap,
        'created_at': DateTime.now().toIso8601String(),
        if (resolvedMetadata != null)
          'image': MealImageMetadataModel.fromEntity(resolvedMetadata).toJson(),
      };

      // 3. Persist meal document with automatic image rollback on write error.
      try {
        await _firestoreDataSource.saveMeal(
          uid: uid,
          mealId: mealId,
          mealData: mealData,
        );
      } catch (writeErr) {
        if (uploadedDuringCall && resolvedMetadata != null) {
          await _rollbackImage(resolvedMetadata.path);
        }
        rethrow;
      }

      return Success(MealRecordModel.fromJson(mealData).toEntity());
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal menyimpan catatan makan ke server.',
        ),
      );
    }
  }

  Future<void> _rollbackImage(String path) async {
    if (_storageGateway == null) return;
    try {
      await _storageGateway.deleteFoodImage(path);
    } catch (rollbackErr) {
      AppLogger.warn(
        'MealRepositoryImpl',
        'Failed to rollback orphaned meal image: $rollbackErr',
      );
    }
  }

  @override
  Future<Result<void>> deleteMeal(int mealId) async {
    try {
      final uid = await _firestoreDataSource.resolveUserId();
      final imagePath = await _firestoreDataSource.deleteMealAndReturnImagePath(
        uid: uid,
        mealId: mealId,
      );
      if (imagePath != null && imagePath.isNotEmpty) {
        await _storageGateway?.deleteFoodImage(imagePath);
      }
      return const Success(null);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal menghapus catatan makan.',
        ),
      );
    }
  }

  @override
  Future<Result<List<MealRecord>>> getMeals({
    DateTime? dateFrom,
    DateTime? dateTo,
    int page = 1,
    int pageSize = 20,
  }) async {
    try {
      final uid = await _firestoreDataSource.resolveUserId();

      String? exactDate;
      final fromStr = dateFrom != null ? formatIsoDate(dateFrom) : null;
      final toStr = dateTo != null ? formatIsoDate(dateTo) : null;
      if (fromStr != null && toStr != null && fromStr == toStr) {
        exactDate = fromStr;
      }

      final safePage = page < 1 ? 1 : page;
      final safePageSize = pageSize < 1 ? 20 : pageSize;
      final fetchLimit = safePage * safePageSize;

      final rawDocs = await _firestoreDataSource.fetchMeals(
        uid: uid,
        exactDateStr: exactDate,
        dateFromStr: exactDate == null ? fromStr : null,
        dateToStr: exactDate == null ? toStr : null,
        limitCount: fetchLimit,
      );

      var meals = rawDocs
          .map((data) => MealRecordModel.fromJson(data).toEntity())
          .toList();

      if (exactDate == null) {
        if (fromStr != null) {
          meals = meals
              .where((m) => m.consumedDate.compareTo(fromStr) >= 0)
              .toList();
        }
        if (toStr != null) {
          meals = meals
              .where((m) => m.consumedDate.compareTo(toStr) <= 0)
              .toList();
        }
      }

      meals.sort((a, b) => b.consumedAt.compareTo(a.consumedAt));
      final startIndex = (safePage - 1) * safePageSize;
      if (startIndex >= meals.length) {
        return const Success(<MealRecord>[]);
      }
      return Success(meals.skip(startIndex).take(safePageSize).toList());
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memuat riwayat makan.',
        ),
      );
    }
  }

  @override
  Future<Result<MealRecord>> getMealDetail(int id) async {
    try {
      final uid = await _firestoreDataSource.resolveUserId();
      final raw = await _firestoreDataSource.fetchMealById(
        uid: uid,
        mealId: id,
      );
      return Success(MealRecordModel.fromJson(raw).toEntity());
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memuat detail catatan makan.',
        ),
      );
    }
  }
}
