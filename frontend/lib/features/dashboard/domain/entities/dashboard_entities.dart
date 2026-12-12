import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/nutrition_totals.dart';
import 'package:oopsieeats/features/nutrition/domain/services/nutrition_calculator_service.dart';

/// Pure-Dart Domain Entities for Daily Dashboard summary & nutrient progress.
class NutrientProgress {
  final double consumed;
  final double target;
  final double percentage;

  const NutrientProgress({
    required this.consumed,
    required this.target,
    required this.percentage,
  });

  static const NutrientProgress zero = NutrientProgress(
    consumed: 0,
    target: 0,
    percentage: 0,
  );

  factory NutrientProgress.compute({
    required double consumed,
    required double target,
  }) {
    final pct = target <= 0
        ? 0.0
        : NutritionCalculator.roundHalfUp((consumed / target) * 100.0, 2);
    return NutrientProgress(
      consumed: consumed,
      target: target,
      percentage: pct,
    );
  }
}

class DashboardProgress {
  final NutrientProgress calories;
  final NutrientProgress protein;
  final NutrientProgress carbs;
  final NutrientProgress fat;

  const DashboardProgress({
    required this.calories,
    required this.protein,
    required this.carbs,
    required this.fat,
  });

  factory DashboardProgress.fromTotals({
    required MealNutritionTotals consumed,
    required MealNutritionTotals target,
  }) {
    return DashboardProgress(
      calories: NutrientProgress.compute(
        consumed: consumed.caloriesKcal,
        target: target.caloriesKcal,
      ),
      protein: NutrientProgress.compute(
        consumed: consumed.proteinG,
        target: target.proteinG,
      ),
      carbs: NutrientProgress.compute(
        consumed: consumed.carbsG,
        target: target.carbsG,
      ),
      fat: NutrientProgress.compute(
        consumed: consumed.fatG,
        target: target.fatG,
      ),
    );
  }
}

class DailyDashboard {
  final String date;
  final int mealCount;
  final MealNutritionTotals target;
  final MealNutritionTotals consumed;
  final DashboardProgress progress;

  const DailyDashboard({
    required this.date,
    required this.mealCount,
    required this.target,
    required this.consumed,
    required this.progress,
  });

  /// Canonical domain factory computing rounded totals & progress percentages.
  factory DailyDashboard.compute({
    required String date,
    required int mealCount,
    required MealNutritionTotals rawTarget,
    required MealNutritionTotals rawConsumed,
  }) {
    final targetTotals = MealNutritionTotals(
      caloriesKcal: NutritionCalculator.roundHalfUp(rawTarget.caloriesKcal, 1),
      proteinG: NutritionCalculator.roundHalfUp(rawTarget.proteinG, 1),
      carbsG: NutritionCalculator.roundHalfUp(rawTarget.carbsG, 1),
      fatG: NutritionCalculator.roundHalfUp(rawTarget.fatG, 1),
    );
    final consumedTotals = MealNutritionTotals(
      caloriesKcal: NutritionCalculator.roundHalfUp(rawConsumed.caloriesKcal, 1),
      proteinG: NutritionCalculator.roundHalfUp(rawConsumed.proteinG, 1),
      carbsG: NutritionCalculator.roundHalfUp(rawConsumed.carbsG, 1),
      fatG: NutritionCalculator.roundHalfUp(rawConsumed.fatG, 1),
    );
    return DailyDashboard(
      date: date,
      mealCount: mealCount,
      target: targetTotals,
      consumed: consumedTotals,
      progress: DashboardProgress.fromTotals(
        consumed: consumedTotals,
        target: targetTotals,
      ),
    );
  }

  DailyDashboard withUpdatedTarget(DailyTarget newTarget) {
    final targetTotals = MealNutritionTotals(
      caloriesKcal: NutritionCalculator.roundHalfUp(
        newTarget.caloriesKcal.toDouble(),
        1,
      ),
      proteinG: NutritionCalculator.roundHalfUp(newTarget.proteinG, 1),
      carbsG: NutritionCalculator.roundHalfUp(newTarget.carbsG, 1),
      fatG: NutritionCalculator.roundHalfUp(newTarget.fatG, 1),
    );

    return DailyDashboard(
      date: date,
      mealCount: mealCount,
      target: targetTotals,
      consumed: consumed,
      progress: DashboardProgress.fromTotals(
        consumed: consumed,
        target: targetTotals,
      ),
    );
  }
}
