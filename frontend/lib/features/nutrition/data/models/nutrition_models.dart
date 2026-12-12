import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/nutrition_totals.dart';

/// Data-layer DTO & JSON mapper for [DailyTarget].
class DailyTargetModel {
  final int caloriesKcal;
  final double proteinG;
  final double carbsG;
  final double fatG;
  final double bmrKcal;
  final double tdeeKcal;

  const DailyTargetModel({
    required this.caloriesKcal,
    required this.proteinG,
    required this.carbsG,
    required this.fatG,
    required this.bmrKcal,
    required this.tdeeKcal,
  });

  factory DailyTargetModel.fromJson(Map<String, dynamic> json) {
    final rawBasis = json['basis'];
    final basis = rawBasis is Map
        ? Map<String, dynamic>.from(rawBasis)
        : const <String, dynamic>{};
    return DailyTargetModel(
      caloriesKcal: (json['calories_kcal'] as num).toInt(),
      proteinG: (json['protein_g'] as num).toDouble(),
      carbsG: (json['carbs_g'] as num).toDouble(),
      fatG: (json['fat_g'] as num).toDouble(),
      bmrKcal: (basis['bmr_kcal'] as num?)?.toDouble() ?? 0.0,
      tdeeKcal: (basis['tdee_kcal'] as num?)?.toDouble() ?? 0.0,
    );
  }

  factory DailyTargetModel.fromEntity(DailyTarget entity) => DailyTargetModel(
    caloriesKcal: entity.caloriesKcal,
    proteinG: entity.proteinG,
    carbsG: entity.carbsG,
    fatG: entity.fatG,
    bmrKcal: entity.bmrKcal,
    tdeeKcal: entity.tdeeKcal,
  );

  DailyTarget toEntity() => DailyTarget(
    caloriesKcal: caloriesKcal,
    proteinG: proteinG,
    carbsG: carbsG,
    fatG: fatG,
    bmrKcal: bmrKcal,
    tdeeKcal: tdeeKcal,
  );

  Map<String, dynamic> toJson() => {
    'calories_kcal': caloriesKcal,
    'protein_g': proteinG,
    'carbs_g': carbsG,
    'fat_g': fatG,
    'basis': {
      'bmr_kcal': bmrKcal,
      'tdee_kcal': tdeeKcal,
    },
  };
}

/// Data-layer DTO & JSON mapper for [MealNutritionTotals].
class MealNutritionTotalsModel {
  final double caloriesKcal;
  final double proteinG;
  final double carbsG;
  final double fatG;

  const MealNutritionTotalsModel({
    required this.caloriesKcal,
    required this.proteinG,
    required this.carbsG,
    required this.fatG,
  });

  factory MealNutritionTotalsModel.fromJson(Map<String, dynamic> json) {
    return MealNutritionTotalsModel(
      caloriesKcal: (json['calories_kcal'] as num).toDouble(),
      proteinG: (json['protein_g'] as num).toDouble(),
      carbsG: (json['carbs_g'] as num).toDouble(),
      fatG: (json['fat_g'] as num).toDouble(),
    );
  }

  factory MealNutritionTotalsModel.fromEntity(MealNutritionTotals entity) =>
      MealNutritionTotalsModel(
        caloriesKcal: entity.caloriesKcal,
        proteinG: entity.proteinG,
        carbsG: entity.carbsG,
        fatG: entity.fatG,
      );

  MealNutritionTotals toEntity() => MealNutritionTotals(
    caloriesKcal: caloriesKcal,
    proteinG: proteinG,
    carbsG: carbsG,
    fatG: fatG,
  );

  Map<String, dynamic> toJson() => {
    'calories_kcal': caloriesKcal,
    'protein_g': proteinG,
    'carbs_g': carbsG,
    'fat_g': fatG,
  };
}
