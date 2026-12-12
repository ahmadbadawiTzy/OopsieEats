/// Pure-Dart Domain Entity representing aggregated caloric and macronutrient totals.
class MealNutritionTotals {
  final double caloriesKcal;
  final double proteinG;
  final double carbsG;
  final double fatG;

  const MealNutritionTotals({
    required this.caloriesKcal,
    required this.proteinG,
    required this.carbsG,
    required this.fatG,
  });

  static const MealNutritionTotals zero = MealNutritionTotals(
    caloriesKcal: 0,
    proteinG: 0,
    carbsG: 0,
    fatG: 0,
  );

  MealNutritionTotals copyWith({
    double? caloriesKcal,
    double? proteinG,
    double? carbsG,
    double? fatG,
  }) {
    return MealNutritionTotals(
      caloriesKcal: caloriesKcal ?? this.caloriesKcal,
      proteinG: proteinG ?? this.proteinG,
      carbsG: carbsG ?? this.carbsG,
      fatG: fatG ?? this.fatG,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is MealNutritionTotals &&
          runtimeType == other.runtimeType &&
          caloriesKcal == other.caloriesKcal &&
          proteinG == other.proteinG &&
          carbsG == other.carbsG &&
          fatG == other.fatG;

  @override
  int get hashCode => Object.hash(caloriesKcal, proteinG, carbsG, fatG);
}
