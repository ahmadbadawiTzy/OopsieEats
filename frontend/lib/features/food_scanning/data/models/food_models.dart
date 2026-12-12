import 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart';

/// Data-layer DTOs & JSON mappers for Food catalog and YOLO detections.
class FoodItemModel {
  final int id;
  final String name;
  final double caloriesPer100g;
  final double proteinPer100g;
  final double carbsPer100g;
  final double fatPer100g;

  const FoodItemModel({
    required this.id,
    required this.name,
    required this.caloriesPer100g,
    required this.proteinPer100g,
    required this.carbsPer100g,
    required this.fatPer100g,
  });

  factory FoodItemModel.fromJson(Map<String, dynamic> json) {
    return FoodItemModel(
      id: (json['id'] as num?)?.toInt() ?? 0,
      name: json['name'] as String? ?? '',
      caloriesPer100g:
          (json['calories_kcal_per_100g'] as num?)?.toDouble() ?? 0.0,
      proteinPer100g: (json['protein_g_per_100g'] as num?)?.toDouble() ?? 0.0,
      carbsPer100g: (json['carbs_g_per_100g'] as num?)?.toDouble() ?? 0.0,
      fatPer100g: (json['fat_g_per_100g'] as num?)?.toDouble() ?? 0.0,
    );
  }

  FoodItem toEntity() => FoodItem(
    id: id,
    name: name,
    caloriesPer100g: caloriesPer100g,
    proteinPer100g: proteinPer100g,
    carbsPer100g: carbsPer100g,
    fatPer100g: fatPer100g,
  );
}

class FoodDetailModel extends FoodItemModel {
  final String source;

  const FoodDetailModel({
    required super.id,
    required super.name,
    required super.caloriesPer100g,
    required super.proteinPer100g,
    required super.carbsPer100g,
    required super.fatPer100g,
    required this.source,
  });

  factory FoodDetailModel.fromJson(Map<String, dynamic> json) {
    return FoodDetailModel(
      id: (json['id'] as num?)?.toInt() ?? 0,
      name: json['name'] as String? ?? '',
      caloriesPer100g:
          (json['calories_kcal_per_100g'] as num?)?.toDouble() ?? 0.0,
      proteinPer100g: (json['protein_g_per_100g'] as num?)?.toDouble() ?? 0.0,
      carbsPer100g: (json['carbs_g_per_100g'] as num?)?.toDouble() ?? 0.0,
      fatPer100g: (json['fat_g_per_100g'] as num?)?.toDouble() ?? 0.0,
      source: json['source'] as String? ?? 'TKPI',
    );
  }

  @override
  FoodDetail toEntity() => FoodDetail(
    id: id,
    name: name,
    caloriesPer100g: caloriesPer100g,
    proteinPer100g: proteinPer100g,
    carbsPer100g: carbsPer100g,
    fatPer100g: fatPer100g,
    source: source,
  );
}

class BoundingBoxModel {
  final int x1;
  final int y1;
  final int x2;
  final int y2;

  const BoundingBoxModel({
    required this.x1,
    required this.y1,
    required this.x2,
    required this.y2,
  });

  factory BoundingBoxModel.fromJson(Map<String, dynamic> json) {
    return BoundingBoxModel(
      x1: (json['x1'] as num?)?.toInt() ?? 0,
      y1: (json['y1'] as num?)?.toInt() ?? 0,
      x2: (json['x2'] as num?)?.toInt() ?? 0,
      y2: (json['y2'] as num?)?.toInt() ?? 0,
    );
  }

  factory BoundingBoxModel.fromEntity(BoundingBox entity) => BoundingBoxModel(
    x1: entity.x1,
    y1: entity.y1,
    x2: entity.x2,
    y2: entity.y2,
  );

  BoundingBox toEntity() => BoundingBox(x1: x1, y1: y1, x2: x2, y2: y2);

  Map<String, dynamic> toJson() => {'x1': x1, 'y1': y1, 'x2': x2, 'y2': y2};
}

class DetectionItemModel {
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

  const DetectionItemModel({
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

  factory DetectionItemModel.fromJson(Map<String, dynamic> json) {
    final bboxJson = json['bounding_box'] ?? json['bbox'];
    return DetectionItemModel(
      foodId: json['food_id'] as int?,
      foodName: json['food_name'] as String?,
      yoloClass: (json['yolo_class'] ?? json['class_name'] ?? '') as String,
      confidence: (json['confidence'] as num?)?.toDouble() ?? 0.0,
      lowConfidence: json['low_confidence'] as bool? ?? false,
      classId: json['class_id'] as int?,
      className: json['class_name'] as String?,
      boundingBox: bboxJson != null
          ? BoundingBoxModel.fromJson(
              Map<String, dynamic>.from(bboxJson as Map),
            ).toEntity()
          : null,
      status: json['status'] as String? ?? 'mapped',
      error: json['error'] as String?,
      caloriesPer100g: (json['calories_kcal_per_100g'] as num?)?.toDouble(),
      proteinPer100g: (json['protein_g_per_100g'] as num?)?.toDouble(),
      carbsPer100g: (json['carbs_g_per_100g'] as num?)?.toDouble(),
      fatPer100g: (json['fat_g_per_100g'] as num?)?.toDouble(),
      hasNutritionData: json['has_nutrition_data'] as bool? ?? false,
    );
  }

  DetectionItem toEntity() => DetectionItem(
    foodId: foodId,
    foodName: foodName,
    yoloClass: yoloClass,
    confidence: confidence,
    lowConfidence: lowConfidence,
    classId: classId,
    className: className,
    boundingBox: boundingBox,
    status: status,
    error: error,
    caloriesPer100g: caloriesPer100g,
    proteinPer100g: proteinPer100g,
    carbsPer100g: carbsPer100g,
    fatPer100g: fatPer100g,
    hasNutritionData: hasNutritionData,
  );
}
