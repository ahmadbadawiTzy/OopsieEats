import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/nutrition_totals.dart';
import 'package:oopsieeats/features/nutrition/domain/services/nutrition_calculator_service.dart';

class CalculateDailyTargetUseCase {
  const CalculateDailyTargetUseCase();

  Result<DailyTarget> call({
    required int age,
    required String sex,
    required double weightKg,
    required double heightCm,
    required String activityLevel,
    required String goal,
  }) {
    if (age <= 0 || age > 120) {
      return const Err(
        ValidationFailure(message: 'Usia harus berada antara 1 hingga 120 tahun.'),
      );
    }
    if (weightKg < 20 || weightKg > 300) {
      return const Err(
        ValidationFailure(message: 'Berat badan harus berada antara 20 hingga 300 kg.'),
      );
    }
    if (heightCm < 50 || heightCm > 250) {
      return const Err(
        ValidationFailure(message: 'Tinggi badan harus berada antara 50 hingga 250 cm.'),
      );
    }

    return Success(
      NutritionCalculator.calculateDailyTarget(
        age: age,
        sex: sex,
        weightKg: weightKg,
        heightCm: heightCm,
        activityLevel: activityLevel,
        goal: goal,
      ),
    );
  }
}

class CalculatePortionNutritionUseCase {
  const CalculatePortionNutritionUseCase();

  Result<MealNutritionTotals> call({
    required double caloriesPer100g,
    required double proteinPer100g,
    required double carbsPer100g,
    required double fatPer100g,
    required double portionGrams,
  }) {
    if (portionGrams <= 0 || portionGrams > 5000) {
      return const Err(
        ValidationFailure(
          message: 'Berat porsi harus berada antara 1 hingga 5000 gram.',
        ),
      );
    }
    if (caloriesPer100g < 0 ||
        proteinPer100g < 0 ||
        carbsPer100g < 0 ||
        fatPer100g < 0) {
      return const Err(
        ValidationFailure(message: 'Nilai gizi tidak boleh negatif.'),
      );
    }

    return Success(
      NutritionCalculator.calculatePortionTotals(
        caloriesPer100g: caloriesPer100g,
        proteinPer100g: proteinPer100g,
        carbsPer100g: carbsPer100g,
        fatPer100g: fatPer100g,
        portionGrams: portionGrams,
      ),
    );
  }
}
