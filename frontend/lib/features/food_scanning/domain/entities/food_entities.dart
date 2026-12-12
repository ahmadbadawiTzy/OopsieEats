/// Pure-Dart Domain Entities for Food Catalog, Bounding Boxes, and Scan Detections.
class FoodItem {
  final int id;
  final String name;
  final double caloriesPer100g;
  final double proteinPer100g;
  final double carbsPer100g;
  final double fatPer100g;

  const FoodItem({
    required this.id,
    required this.name,
    required this.caloriesPer100g,
    required this.proteinPer100g,
    required this.carbsPer100g,
    required this.fatPer100g,
  });

  double get caloriesKcalPer100g => caloriesPer100g;
  double get proteinGPer100g => proteinPer100g;
  double get carbsGPer100g => carbsPer100g;
  double get fatGPer100g => fatPer100g;
  bool get hasNutritionData =>
      caloriesPer100g > 0 ||
      proteinPer100g > 0 ||
      carbsPer100g > 0 ||
      fatPer100g > 0;
}

class FoodDetail extends FoodItem {
  final String source;

  const FoodDetail({
    required super.id,
    required super.name,
    required super.caloriesPer100g,
    required super.proteinPer100g,
    required super.carbsPer100g,
    required super.fatPer100g,
    required this.source,
  });
}

class BoundingBox {
  final int x1;
  final int y1;
  final int x2;
  final int y2;

  const BoundingBox({
    required this.x1,
    required this.y1,
    required this.x2,
    required this.y2,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BoundingBox &&
          runtimeType == other.runtimeType &&
          x1 == other.x1 &&
          y1 == other.y1 &&
          x2 == other.x2 &&
          y2 == other.y2;

  @override
  int get hashCode => Object.hash(x1, y1, x2, y2);
}

class DetectionItem {
  final int? foodId;
  final String? foodName;
  final String yoloClass;
  final double confidence;
  final bool lowConfidence;
  final int? classId;
  final String? className;
  final BoundingBox? boundingBox;
  final String status;
  final String? error;
  final double? caloriesPer100g;
  final double? proteinPer100g;
  final double? carbsPer100g;
  final double? fatPer100g;
  final bool hasNutritionData;

  const DetectionItem({
    this.foodId,
    this.foodName,
    required this.yoloClass,
    required this.confidence,
    this.lowConfidence = false,
    this.classId,
    this.className,
    this.boundingBox,
    this.status = 'mapped',
    this.error,
    this.caloriesPer100g,
    this.proteinPer100g,
    this.carbsPer100g,
    this.fatPer100g,
    this.hasNutritionData = false,
  });

  String get displayName => foodName ?? className ?? yoloClass;
}

/// Domain entity representing a user-confirmed food item during the scan-to-meal flow.
class ConfirmedFoodItem {
  int? foodId;
  String foodName;
  double? portionGrams;
  String source; // 'detected', 'corrected', 'manual'
  double? detectionConfidence;
  bool lowConfidence;
  BoundingBox? boundingBox;
  String status; // 'mapped', 'unmapped', 'food_unavailable', 'nutrition_unavailable'
  String? error;

  double? caloriesPer100g;
  double? proteinPer100g;
  double? carbsPer100g;
  double? fatPer100g;
  bool hasNutritionData;

  ConfirmedFoodItem({
    this.foodId,
    required this.foodName,
    this.portionGrams,
    required this.source,
    this.detectionConfidence,
    this.lowConfidence = false,
    this.boundingBox,
    this.status = 'mapped',
    this.error,
    this.caloriesPer100g,
    this.proteinPer100g,
    this.carbsPer100g,
    this.fatPer100g,
    this.hasNutritionData = true,
  });

  bool get isUnmapped => foodId == null || status == 'unmapped';

  double get estimatedCalories {
    final grams = portionGrams ?? 0.0;
    return ((caloriesPer100g ?? 0.0) * grams) / 100.0;
  }

  double get estimatedProtein {
    final grams = portionGrams ?? 0.0;
    return ((proteinPer100g ?? 0.0) * grams) / 100.0;
  }

  double get estimatedCarbs {
    final grams = portionGrams ?? 0.0;
    return ((carbsPer100g ?? 0.0) * grams) / 100.0;
  }

  double get estimatedFat {
    final grams = portionGrams ?? 0.0;
    return ((fatPer100g ?? 0.0) * grams) / 100.0;
  }
}
