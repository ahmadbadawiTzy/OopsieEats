import 'package:oopsieeats/features/nutrition/domain/entities/nutrition_totals.dart';

export 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';
export 'package:oopsieeats/features/nutrition/domain/entities/nutrition_totals.dart';

/// Pure-Dart Domain Entities for Meal History & Nutrition Records.
class MealItem {
  final int id;
  final int foodId;
  final String foodName;
  final double portionGrams;
  final double caloriesKcal;
  final double proteinG;
  final double carbsG;
  final double fatG;
  final String source;
  final double? detectionConfidence;

  const MealItem({
    required this.id,
    required this.foodId,
    required this.foodName,
    required this.portionGrams,
    required this.caloriesKcal,
    required this.proteinG,
    required this.carbsG,
    required this.fatG,
    required this.source,
    this.detectionConfidence,
  });
}

class MealImageMetadata {
  final String provider;
  final String bucket;
  final String path;
  final String? mimeType;
  final int? sizeBytes;
  final int? width;
  final int? height;

  const MealImageMetadata({
    this.provider = 'supabase',
    this.bucket = 'food-history-images',
    required this.path,
    this.mimeType,
    this.sizeBytes,
    this.width,
    this.height,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is MealImageMetadata &&
          runtimeType == other.runtimeType &&
          provider == other.provider &&
          bucket == other.bucket &&
          path == other.path &&
          mimeType == other.mimeType &&
          sizeBytes == other.sizeBytes &&
          width == other.width &&
          height == other.height;

  @override
  int get hashCode =>
      Object.hash(provider, bucket, path, mimeType, sizeBytes, width, height);
}

class MealRecord {
  final int id;
  final String mealType;
  final String consumedAt;
  final String consumedDate;
  final List<MealItem> items;
  final MealNutritionTotals totals;
  final String createdAt;
  final MealImageMetadata? image;

  const MealRecord({
    required this.id,
    required this.mealType,
    required this.consumedAt,
    required this.consumedDate,
    required this.items,
    required this.totals,
    required this.createdAt,
    this.image,
  });

  String get mealTypeLabel {
    switch (mealType) {
      case 'breakfast':
        return 'Sarapan';
      case 'lunch':
        return 'Makan Siang';
      case 'dinner':
        return 'Makan Malam';
      case 'snack':
        return 'Camilan';
      default:
        return mealType;
    }
  }
}

/// Pure-Dart input value object for creating a meal record.
class CreateMealItemInput {
  final int foodId;
  final double portionGrams;
  final String source;
  final double? detectionConfidence;

  const CreateMealItemInput({
    required this.foodId,
    required this.portionGrams,
    required this.source,
    this.detectionConfidence,
  });

  Map<String, dynamic> toMap() => {
    'food_id': foodId,
    'portion_grams': portionGrams,
    'source': source,
    if (source != 'manual' && detectionConfidence != null)
      'detection_confidence': detectionConfidence,
  };
}
