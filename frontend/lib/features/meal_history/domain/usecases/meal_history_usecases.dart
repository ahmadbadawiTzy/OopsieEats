import 'dart:typed_data';

import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/utils/date_utils.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';

class GetMealHistoryUseCase {
  final IMealRepository _repository;

  const GetMealHistoryUseCase(this._repository);

  Future<Result<List<MealRecord>>> call({
    DateTime? dateFrom,
    DateTime? dateTo,
    int page = 1,
    int pageSize = 20,
  }) {
    return _repository.getMeals(
      dateFrom: dateFrom != null ? normalizeLocalDate(dateFrom) : null,
      dateTo: dateTo != null ? normalizeLocalDate(dateTo) : null,
      page: page < 1 ? 1 : page,
      pageSize: pageSize.clamp(1, 100),
    );
  }
}

class GetMealDetailUseCase {
  final IMealRepository _repository;

  const GetMealDetailUseCase(this._repository);

  Future<Result<MealRecord>> call(int mealId) async {
    if (mealId <= 0) {
      return const Err(
        NotFoundFailure(
          code: 'MEAL_NOT_FOUND',
          message: 'Data makanan tidak ditemukan.',
        ),
      );
    }
    return _repository.getMealDetail(mealId);
  }
}

class CreateMealRecordUseCase {
  final IMealRepository _repository;

  const CreateMealRecordUseCase(this._repository);

  Future<Result<MealRecord>> call({
    required String mealType,
    required DateTime consumedAt,
    required List<CreateMealItemInput> items,
    MealImageMetadata? imageMetadata,
    Uint8List? imageBytes,
    int? customMealId,
  }) async {
    if (items.isEmpty) {
      return const Err(
        ValidationFailure(message: 'Pilih minimal 1 makanan sebelum menyimpan.'),
      );
    }
    return _repository.createMeal(
      mealType: mealType,
      consumedAt: consumedAt,
      items: items,
      imageMetadata: imageMetadata,
      imageBytes: imageBytes,
      customMealId: customMealId,
    );
  }
}

class DeleteMealRecordUseCase {
  final IMealRepository _repository;

  const DeleteMealRecordUseCase(this._repository);

  Future<Result<void>> call(int mealId) async {
    if (mealId <= 0) {
      return const Err(
        ValidationFailure(message: 'ID catatan makan tidak valid.'),
      );
    }
    return _repository.deleteMeal(mealId);
  }
}
