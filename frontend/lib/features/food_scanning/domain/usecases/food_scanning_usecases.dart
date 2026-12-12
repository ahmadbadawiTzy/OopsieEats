import 'dart:typed_data';

import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/utils/image_format_validator.dart';
import 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart';
import 'package:oopsieeats/features/food_scanning/domain/repositories/food_repository_contract.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';

class ScanFoodUseCase {
  final IFoodRepository _foodRepository;

  const ScanFoodUseCase(this._foodRepository);

  Future<Result<List<DetectionItem>>> call(Uint8List imageBytes) async {
    if (imageBytes.isEmpty) {
      return const Err(
        ValidationFailure(
          code: 'INVALID_IMAGE',
          message: 'Data gambar tidak boleh kosong.',
        ),
      );
    }
    if (imageBytes.length > ImageFormatValidator.maxMealPhotoBytes) {
      return const Err(
        StorageFailure(
          code: 'FILE_TOO_LARGE',
          message: 'Ukuran foto melebihi batas maksimum.',
          statusCode: 413,
        ),
      );
    }
    return _foodRepository.detectFoodFromBytes(imageBytes);
  }
}

class SearchFoodsUseCase {
  final IFoodRepository _foodRepository;

  const SearchFoodsUseCase(this._foodRepository);

  Future<Result<List<FoodItem>>> call({
    String? query,
    int page = 1,
    int pageSize = 20,
  }) {
    final safePage = page < 1 ? 1 : page;
    final safeSize = pageSize.clamp(1, 50);
    return _foodRepository.searchFoods(
      query: query?.trim(),
      page: safePage,
      pageSize: safeSize,
    );
  }
}

class GetFoodDetailUseCase {
  final IFoodRepository _foodRepository;

  const GetFoodDetailUseCase(this._foodRepository);

  Future<Result<FoodDetail>> call(int id) async {
    if (id <= 0) {
      return const Err(
        ValidationFailure(message: 'ID makanan tidak valid.'),
      );
    }
    return _foodRepository.getFoodDetail(id);
  }
}

/// Pure-Dart Domain Use Case validating confirmed scanned items, portions, and
/// delegating resilient meal+photo persistence (with rollback) to [IMealRepository].
class SubmitScannedMealUseCase {
  final IMealRepository _mealRepository;

  const SubmitScannedMealUseCase(this._mealRepository);

  static const int maxItemsPerMeal = 30;
  static const double maxPortionGrams = 5000.0;

  ValidationFailure? validateItems(List<ConfirmedFoodItem> items) {
    if (items.isEmpty) {
      return const ValidationFailure(
        message: 'Pilih minimal 1 makanan sebelum menyimpan.',
      );
    }
    if (items.length > maxItemsPerMeal) {
      return const ValidationFailure(
        message: 'Maksimal 30 item makanan dalam satu catatan makan.',
      );
    }
    if (items.any((i) => i.foodId == null)) {
      return const ValidationFailure(
        message:
            'Harap pilih atau ganti makanan yang belum terdaftar di database sebelum menyimpan.',
      );
    }
    for (final item in items) {
      if (item.portionGrams == null ||
          item.portionGrams! <= 0 ||
          item.portionGrams! > maxPortionGrams) {
        return const ValidationFailure(
          message: 'Semua porsi makanan harus diisi antara 1 hingga 5000 gram.',
        );
      }
    }
    return null;
  }

  Future<Result<MealRecord>> call({
    required String mealType,
    required List<ConfirmedFoodItem> confirmedItems,
    DateTime? consumedAt,
    Uint8List? imageBytes,
  }) async {
    final validationError = validateItems(confirmedItems);
    if (validationError != null) {
      return Err(validationError);
    }

    final timestamp = consumedAt ?? DateTime.now();
    final mealId = timestamp.millisecondsSinceEpoch;
    final inputs = confirmedItems
        .map(
          (item) => CreateMealItemInput(
            foodId: item.foodId!,
            portionGrams: item.portionGrams!,
            source: item.source,
            detectionConfidence: item.source != 'manual'
                ? item.detectionConfidence
                : null,
          ),
        )
        .toList();

    return _mealRepository.createMeal(
      mealType: mealType,
      consumedAt: timestamp,
      items: inputs,
      imageBytes: imageBytes,
      customMealId: mealId,
    );
  }
}
