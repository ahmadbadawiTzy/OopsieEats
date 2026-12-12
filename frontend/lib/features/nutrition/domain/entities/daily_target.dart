/// Pure-Dart Domain Entity representing daily caloric and macronutrient targets.
class DailyTarget {
  final int caloriesKcal;
  final double proteinG;
  final double carbsG;
  final double fatG;
  final double bmrKcal;
  final double tdeeKcal;

  const DailyTarget({
    required this.caloriesKcal,
    required this.proteinG,
    required this.carbsG,
    required this.fatG,
    required this.bmrKcal,
    required this.tdeeKcal,
  });

  DailyTarget copyWith({
    int? caloriesKcal,
    double? proteinG,
    double? carbsG,
    double? fatG,
    double? bmrKcal,
    double? tdeeKcal,
  }) {
    return DailyTarget(
      caloriesKcal: caloriesKcal ?? this.caloriesKcal,
      proteinG: proteinG ?? this.proteinG,
      carbsG: carbsG ?? this.carbsG,
      fatG: fatG ?? this.fatG,
      bmrKcal: bmrKcal ?? this.bmrKcal,
      tdeeKcal: tdeeKcal ?? this.tdeeKcal,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DailyTarget &&
          runtimeType == other.runtimeType &&
          caloriesKcal == other.caloriesKcal &&
          proteinG == other.proteinG &&
          carbsG == other.carbsG &&
          fatG == other.fatG &&
          bmrKcal == other.bmrKcal &&
          tdeeKcal == other.tdeeKcal;

  @override
  int get hashCode =>
      Object.hash(caloriesKcal, proteinG, carbsG, fatG, bmrKcal, tdeeKcal);
}
