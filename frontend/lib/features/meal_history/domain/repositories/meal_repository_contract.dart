import 'dart:typed_data';

import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';

/// Pure-Dart Domain Repository Contract for Meal History & Record Persistence.
abstract interface class IMealRepository {
  Future<Result<MealRecord>> createMeal({
    required String mealType,
    required DateTime consumedAt,
    required List<CreateMealItemInput> items,
    MealImageMetadata? imageMetadata,
    Uint8List? imageBytes,
    int? customMealId,
  });

  Future<Result<void>> deleteMeal(int mealId);

  Future<Result<List<MealRecord>>> getMeals({
    DateTime? dateFrom,
    DateTime? dateTo,
    int page = 1,
    int pageSize = 20,
  });

  Future<Result<MealRecord>> getMealDetail(int id);
}
