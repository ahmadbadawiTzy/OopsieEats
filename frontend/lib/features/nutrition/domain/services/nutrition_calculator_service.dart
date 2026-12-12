import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/nutrition_totals.dart';

/// Pure-Dart Domain Service implementing Mifflin-St Jeor BMR/TDEE calculations,
/// portion nutrition scaling, and Atwater energy consistency validation.
class NutritionCalculator {
  static const Map<String, double> activityFactors = {
    'sedentary': 1.2,
    'light': 1.375,
    'moderate': 1.55,
    'active': 1.725,
    'very_active': 1.9,
  };

  static const Map<String, double> proteinPerKg = {
    'lose_weight': 1.6,
    'maintain_weight': 1.2,
    'gain_weight': 1.6,
  };

  static const Map<String, double> goalCalorieDelta = {
    'lose_weight': -500.0,
    'maintain_weight': 0.0,
    'gain_weight': 300.0,
  };

  static const Map<String, double> minCalories = {
    'male': 1500.0,
    'female': 1200.0,
  };

  static double roundHalfUp(double value, int places) {
    final factor = places == 0 ? 1.0 : (places == 1 ? 10.0 : 100.0);
    return ((value * factor) + 0.00000001).round() / factor;
  }

  static DailyTarget calculateDailyTarget({
    required int age,
    required String sex,
    required double weightKg,
    required double heightCm,
    required String activityLevel,
    required String goal,
  }) {
    final double bmr;
    if (sex.toLowerCase() == 'male') {
      bmr = (10.0 * weightKg) + (6.25 * heightCm) - (5.0 * age) + 5.0;
    } else {
      bmr = (10.0 * weightKg) + (6.25 * heightCm) - (5.0 * age) - 161.0;
    }

    final factor = activityFactors[activityLevel.toLowerCase()] ?? 1.2;
    final tdee = bmr * factor;

    final delta = goalCalorieDelta[goal.toLowerCase()] ?? 0.0;
    double calorieTarget = tdee + delta;
    final minCal = minCalories[sex.toLowerCase()] ?? 1200.0;
    if (calorieTarget < minCal) {
      calorieTarget = minCal;
    }

    final proteinRate = proteinPerKg[goal.toLowerCase()] ?? 1.2;
    final protein = proteinRate * weightKg;
    final fat = (0.25 * calorieTarget) / 9.0;
    double carbs = (calorieTarget - (protein * 4.0) - (fat * 9.0)) / 4.0;
    if (carbs < 0.0) {
      carbs = 0.0;
    }

    return DailyTarget(
      caloriesKcal: roundHalfUp(calorieTarget, 0).toInt(),
      proteinG: roundHalfUp(protein, 1),
      carbsG: roundHalfUp(carbs, 1),
      fatG: roundHalfUp(fat, 1),
      bmrKcal: roundHalfUp(bmr, 1),
      tdeeKcal: roundHalfUp(tdee, 1),
    );
  }

  static MealNutritionTotals calculatePortionTotals({
    required double caloriesPer100g,
    required double proteinPer100g,
    required double carbsPer100g,
    required double fatPer100g,
    required double portionGrams,
  }) {
    final factor = portionGrams / 100.0;
    return MealNutritionTotals(
      caloriesKcal: roundHalfUp(caloriesPer100g * factor, 2),
      proteinG: roundHalfUp(proteinPer100g * factor, 2),
      carbsG: roundHalfUp(carbsPer100g * factor, 2),
      fatG: roundHalfUp(fatPer100g * factor, 2),
    );
  }

  static Map<String, double> calculatePortionNutrition({
    required double caloriesPer100g,
    required double proteinPer100g,
    required double carbsPer100g,
    required double fatPer100g,
    required double portionGrams,
  }) {
    final totals = calculatePortionTotals(
      caloriesPer100g: caloriesPer100g,
      proteinPer100g: proteinPer100g,
      carbsPer100g: carbsPer100g,
      fatPer100g: fatPer100g,
      portionGrams: portionGrams,
    );
    return {
      'calories_kcal': totals.caloriesKcal,
      'protein_g': totals.proteinG,
      'carbs_g': totals.carbsG,
      'fat_g': totals.fatG,
    };
  }

  static void validateAtwater({
    required double calories,
    required double protein,
    required double carbs,
    required double fat,
  }) {
    if (calories < 0 || protein < 0 || carbs < 0 || fat < 0) {
      throw ArgumentError(
        'Nilai kalori dan makronutrien tidak boleh negatif.',
      );
    }

    final totalMacros = protein + carbs + fat;
    if (totalMacros > 100.0) {
      throw ArgumentError(
        'Total makronutrien (${totalMacros.toStringAsFixed(1)}g) tidak boleh melebihi 100 gram.',
      );
    }

    final theoreticalCals = (4.0 * protein) + (4.0 * carbs) + (9.0 * fat);
    if (calories > 0) {
      final diff = (calories - theoreticalCals).abs();
      final ratio = diff / (calories > 1.0 ? calories : 1.0);
      if (ratio > 0.30) {
        throw ArgumentError(
          'Inkonsistensi energi Atwater: Kalori input (${calories.toStringAsFixed(1)} kkal) '
          'berbeda lebih dari 30% dibanding estimasi makronutrien (${theoreticalCals.toStringAsFixed(1)} kkal).',
        );
      }
    }
  }
}
