import 'package:oopsieeats/features/dashboard/domain/entities/dashboard_entities.dart';
import 'package:oopsieeats/features/nutrition/data/models/nutrition_models.dart';

/// Data-layer DTO & JSON mapper for [DailyDashboard].
class NutrientProgressModel {
  final double consumed;
  final double target;
  final double percentage;

  const NutrientProgressModel({
    required this.consumed,
    required this.target,
    required this.percentage,
  });

  factory NutrientProgressModel.fromJson(Map<String, dynamic> json) {
    return NutrientProgressModel(
      consumed: (json['consumed'] as num).toDouble(),
      target: (json['target'] as num).toDouble(),
      percentage: (json['percentage'] as num).toDouble(),
    );
  }

  NutrientProgress toEntity() => NutrientProgress(
    consumed: consumed,
    target: target,
    percentage: percentage,
  );
}

class DashboardProgressModel {
  final NutrientProgressModel calories;
  final NutrientProgressModel protein;
  final NutrientProgressModel carbs;
  final NutrientProgressModel fat;

  const DashboardProgressModel({
    required this.calories,
    required this.protein,
    required this.carbs,
    required this.fat,
  });

  factory DashboardProgressModel.fromJson(Map<String, dynamic> json) {
    return DashboardProgressModel(
      calories: NutrientProgressModel.fromJson(
        Map<String, dynamic>.from(json['calories_kcal'] as Map),
      ),
      protein: NutrientProgressModel.fromJson(
        Map<String, dynamic>.from(json['protein_g'] as Map),
      ),
      carbs: NutrientProgressModel.fromJson(
        Map<String, dynamic>.from(json['carbs_g'] as Map),
      ),
      fat: NutrientProgressModel.fromJson(
        Map<String, dynamic>.from(json['fat_g'] as Map),
      ),
    );
  }

  DashboardProgress toEntity() => DashboardProgress(
    calories: calories.toEntity(),
    protein: protein.toEntity(),
    carbs: carbs.toEntity(),
    fat: fat.toEntity(),
  );
}

class DailyDashboardModel {
  final String date;
  final int mealCount;
  final MealNutritionTotalsModel target;
  final MealNutritionTotalsModel consumed;
  final DashboardProgressModel progress;

  const DailyDashboardModel({
    required this.date,
    required this.mealCount,
    required this.target,
    required this.consumed,
    required this.progress,
  });

  factory DailyDashboardModel.fromJson(Map<String, dynamic> json) {
    return DailyDashboardModel(
      date: json['date'] as String,
      mealCount: (json['meal_count'] as num).toInt(),
      target: MealNutritionTotalsModel.fromJson(
        Map<String, dynamic>.from(json['target'] as Map),
      ),
      consumed: MealNutritionTotalsModel.fromJson(
        Map<String, dynamic>.from(json['consumed'] as Map),
      ),
      progress: DashboardProgressModel.fromJson(
        Map<String, dynamic>.from(json['progress'] as Map),
      ),
    );
  }

  DailyDashboard toEntity() => DailyDashboard(
    date: date,
    mealCount: mealCount,
    target: target.toEntity(),
    consumed: consumed.toEntity(),
    progress: progress.toEntity(),
  );
}
